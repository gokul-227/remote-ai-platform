"""
Owner notifications in Slack (bot token + chat.postMessage).

    await post("critical", "Worker heartbeat stale", dedup_key="hb:worker")   # worker code
    notify("security", "Staff role changed ...")                                # request paths

Channels are logical names mapped to channel ids from settings (`CHANNELS`).
Nothing here ever raises: a missing token or channel, a Slack outage, a rate
limit or a duplicate inside the dedup window all just return False. `notify`
schedules the post on the running loop so a request never waits for Slack.

Rate limit and dedup are per process (in memory): several processes may each
post the same alert once, which is acceptable for owner notifications.
"""

import asyncio
import time
from collections import deque
from typing import Any

import httpx

from app.core.config import settings
from app.core.logging import get_logger
from app.services import slack_events

logger = get_logger(__name__)

POST_URL = "https://slack.com/api/chat.postMessage"

CHANNELS: dict[str, str] = {
    "support": "SLACK_CHANNEL_SUPPORT",
    "critical": "SLACK_CHANNEL_ALERTS_CRITICAL",
    "errors": "SLACK_CHANNEL_ALERTS_ERRORS",
    "deploys": "SLACK_CHANNEL_DEPLOYS",
    "backups": "SLACK_CHANNEL_BACKUPS",
    "job_imports": "SLACK_CHANNEL_JOB_IMPORTS",
    "signups": "SLACK_CHANNEL_SIGNUPS",
    "security": "SLACK_CHANNEL_SECURITY",
    "costs": "SLACK_CHANNEL_COSTS",
    "seo": "SLACK_CHANNEL_SEO",
    "payments": "SLACK_CHANNEL_PAYMENTS",
    "kpis": "SLACK_CHANNEL_KPIS",
}
# A logical channel whose own id is empty posts to this one instead.
FALLBACK: dict[str, str] = {"payments": "signups", "kpis": "signups"}

_seen: dict[str, float] = {}
_sent: dict[str, deque[float]] = {}
_pending: set[asyncio.Task[bool]] = set()
_transport: httpx.AsyncBaseTransport | None = None  # tests inject httpx.MockTransport


def enabled() -> bool:
    return settings.SLACK_OPS_ENABLED and bool(settings.SLACK_BOT_TOKEN or settings.SLACK_DRY_RUN)


def channel_id(channel: str) -> str:
    attr = CHANNELS.get(channel)
    value = str(getattr(settings, attr, "") or "") if attr else ""
    if not value and channel in FALLBACK:
        return channel_id(FALLBACK[channel])
    return value


def button(text: str, action_id: str, value: str, style: str | None = None) -> dict[str, Any]:
    """One Block Kit button (interactive alerts, /rap confirmations)."""
    out: dict[str, Any] = {
        "type": "button",
        "text": {"type": "plain_text", "text": text[:75]},
        "action_id": action_id,
        "value": value[:2000],
    }
    if style:
        out["style"] = style
    return out


def alert_buttons(*buttons: dict[str, Any]) -> list[dict[str, Any]]:
    """Alert actions handled by /slack/interactions; always offers Acknowledge."""
    items = [*buttons, button("Acknowledge", "rap_alert", "ack")][:5]
    # Slack rejects a block whose elements share an action_id (invalid_blocks),
    # so each button gets a unique suffix; the handler matches the prefix.
    for i, item in enumerate(items):
        if item.get("action_id") == "rap_alert":
            item["action_id"] = f"rap_alert:{i}"
    return [{"type": "actions", "elements": items}]


async def claim(key: str, ttl_seconds: int = 3600) -> bool:
    """True for the first caller of `key` inside `ttl_seconds`, across processes.

    Groups repeated alerts (e.g. one import-failure post per source per hour)
    using Redis SET NX in deployed environments; elsewhere, or when Redis is
    unreachable, falls back to this process's memory. Never raises."""
    if settings.APP_ENV in ("production", "staging"):
        try:
            from redis.asyncio import Redis

            client = Redis.from_url(settings.redis_url, socket_connect_timeout=1, socket_timeout=1)
            try:
                return bool(
                    await client.set(
                        settings.redis_key(f"slack:group:{key}"), "1", nx=True, ex=ttl_seconds
                    )
                )
            finally:
                await client.aclose()
        except Exception:  # noqa: S110 - fall back to the in-process window
            pass
    now = time.monotonic()
    mem = f"group:{key}"
    expires = _seen.get(mem)
    if expires is not None and expires > now:
        return False
    _seen[mem] = now + ttl_seconds
    return True


def reset() -> None:
    """Forget dedup/rate state and staff policies (tests)."""
    _seen.clear()
    _sent.clear()
    slack_events.reset()


def _admit(channel: str, dedup_key: str | None) -> bool:
    now = time.monotonic()
    if dedup_key:
        key = f"{channel}:{dedup_key}"
        expires = _seen.get(key)
        if expires is not None and expires > now:
            return False
        if len(_seen) > 5000:
            for k in [k for k, v in _seen.items() if v <= now]:
                _seen.pop(k, None)
        _seen[key] = now + settings.SLACK_DEDUP_SECONDS
    window = _sent.setdefault(channel, deque())
    while window and window[0] <= now - 60:
        window.popleft()
    if len(window) >= settings.SLACK_MAX_PER_MINUTE:
        return False
    window.append(now)
    return True


def _prefix(text: str) -> str:
    env = settings.APP_ENV
    return text if env == "production" else f"[{env}] {text}"


async def post(
    channel: str,
    text: str,
    *,
    event: str | None = None,
    dedup_key: str | None = None,
    fields: dict[str, Any] | None = None,
    actions: list[dict[str, Any]] | None = None,
) -> bool:
    """Post one message. Returns True when Slack accepted it. Never raises.

    `event` names the entry of `slack_events.EVENTS` (severity, staff on/off switch);
    `actions` are Block Kit blocks (see `alert_buttons`) shown under the text."""
    try:
        target = channel_id(channel)
        if not enabled() or not target:
            return False
        if event is not None:
            await slack_events.refresh_if_stale()
            if not slack_events.is_enabled(event):
                logger.info("Slack event switched off", slack_event=event)
                return False
        if not _admit(target, dedup_key):
            return False
        body = _prefix(text)[:3000]
        if fields:
            body += "\n" + "\n".join(f"• *{k}*: {v}" for k, v in fields.items() if v is not None)
        message: dict[str, Any] = {"channel": target, "text": body[:3900], "unfurl_links": False}
        severity = slack_events.severity(event, channel)
        message["blocks"] = [
            {
                "type": "section",
                "text": {"type": "mrkdwn", "text": f"*RAP · {severity}*\n{body[:2900]}"},
            },
            *(actions or []),
        ]
        if settings.SLACK_DRY_RUN:
            logger.info("Slack dry run", channel=channel, slack_event=event)
            return False
        async with httpx.AsyncClient(
            transport=_transport, timeout=settings.SLACK_TIMEOUT_SECONDS
        ) as client:
            for attempt in range(3):
                if not enabled() or settings.SLACK_DRY_RUN:
                    return False
                delay = 2**attempt
                try:
                    res = await client.post(
                        POST_URL,
                        json=message,
                        headers={"Authorization": f"Bearer {settings.SLACK_BOT_TOKEN}"},
                    )
                except httpx.TransportError:
                    if attempt == 2:
                        raise
                else:
                    if res.status_code == 200 and res.json().get("ok") is True:
                        logger.info(
                            "Slack delivered", channel=channel, slack_event=event, attempts=attempt + 1
                        )
                        return True
                    if res.status_code == 429:
                        delay = max(delay, int(res.headers.get("Retry-After", "1")))
                    elif res.status_code < 500:
                        break
                if attempt == 2 or delay > 30 or not enabled() or settings.SLACK_DRY_RUN:
                    break
                await asyncio.sleep(delay)
            logger.warning(
                "Slack delivery failed", channel=channel, slack_event=event, attempts=attempt + 1
            )
            return False
    except Exception as exc:  # never into the caller
        logger.warning("Slack post failed", channel=channel, error=type(exc).__name__)
        return False


async def respond(response_url: str, payload: dict[str, Any]) -> bool:
    """Answer a slash command or button click through its response_url. Never raises."""
    try:
        if not enabled() or settings.SLACK_DRY_RUN:
            return False
        if not response_url.startswith("https://hooks.slack.com/"):
            return False
        async with httpx.AsyncClient(
            transport=_transport, timeout=settings.SLACK_TIMEOUT_SECONDS
        ) as client:
            res = await client.post(response_url, json=payload)
        return res.status_code == 200
    except Exception as exc:
        logger.warning("Slack response failed", error=type(exc).__name__)
        return False


def notify(
    channel: str,
    text: str,
    *,
    event: str | None = None,
    dedup_key: str | None = None,
    fields: dict[str, Any] | None = None,
    actions: list[dict[str, Any]] | None = None,
) -> None:
    """Fire-and-forget `post` on the running loop (request paths). Never raises."""
    if not enabled() or not channel_id(channel):
        return
    if event is not None and not slack_events.is_enabled(event):
        return
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        return
    task = loop.create_task(
        post(channel, text, event=event, dedup_key=dedup_key, fields=fields, actions=actions)
    )
    _pending.add(task)
    task.add_done_callback(_pending.discard)


async def drain() -> None:
    """Wait for scheduled posts (tests, worker shutdown)."""
    if _pending:
        await asyncio.gather(*list(_pending), return_exceptions=True)


# ── audit-event routing ────────────────────────────────────────────────────

AUDIT_ROUTES: dict[str, tuple[str, str, str]] = {
    "admin.user.role": ("security", "Member role changed", "security.permission_change"),
    "staff.roles.update": ("security", "Staff roles changed", "security.permission_change"),
    "admin.bootstrap": ("security", "Staff account bootstrapped", "security.permission_change"),
    "admin.user.status": (
        "security",
        "Account status changed by staff",
        "security.permission_change",
    ),
    "admin.user.revoke_sessions": (
        "security",
        "Sessions revoked by staff",
        "security.permission_change",
    ),
    "feature_flag.update": ("security", "Feature flag changed", "security.permission_change"),
    # Never switchable itself, so turning alerts off is always announced.
    "slack_event.update": ("security", "Slack notification policy changed", ""),
    "background.dead_letter.retry": ("critical", "Dead letter retried by staff", "queue.dead_letter"),
}

_SAFE_KEYS = (
    "role",
    "roles",
    "key",
    "enabled",
    "status",
    "severity",
    "override",
)


def audit_hook(
    action: str,
    resource_type: str,
    resource_id: str | None,
    actor_id: Any,
    payload: dict[str, Any],
) -> None:
    """Called by record_audit_event for every audit row; routes the ones that matter."""
    try:
        if action == "support.ticket.update" and payload.get("severity") == "URGENT":
            notify(
                "support",
                "Urgent support ticket",
                event="support.critical",
                dedup_key=f"urgent:{resource_id}",
                fields={"ticket": resource_id},
            )
            return
        if action.startswith("admin.incident."):
            _incident(action, resource_id, payload)
            return
        route = AUDIT_ROUTES.get(action)
        if route is None:
            return
        channel, title, event = route
        fields: dict[str, Any] = {"action": action, f"{resource_type}": resource_id}
        fields["by"] = str(actor_id) if actor_id else "system"
        for k in _SAFE_KEYS:
            if k in payload:
                fields[k] = str(payload[k])[:300]
        if action == "slack_event.update":
            fields["after"] = str(payload.get("after"))[:300]
        notify(channel, f":closed_lock_with_key: {title}", event=event or None, fields=fields)
    except Exception:
        logger.warning("Slack audit hook failed", action=action)


def _incident(action: str, resource_id: str | None, payload: dict[str, Any]) -> None:
    after = payload.get("after") or {}
    link = f"{settings.ADMIN_URL.rstrip('/')}/#incidents" if settings.ADMIN_URL else None
    if action == "admin.incident.create":
        notify(
            "critical",
            f":rotating_light: Incident opened ({payload.get('severity', '?')})",
            event="incident.opened",
            fields={"id": resource_id, "console": link},
        )
    elif isinstance(after, dict) and after.get("status") in {"RESOLVED"}:
        notify(
            "critical",
            f":white_check_mark: Incident {str(after['status']).lower()}",
            event="incident.resolved",
            fields={"id": resource_id, "console": link},
        )
