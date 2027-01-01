"""
Customer Slack app: OAuth install, delivery to the organisation's channel, Slack events.

Least privilege: the only scope requested is `incoming-webhook`. Slack lets the installing
user pick one channel and returns a webhook URL for it plus a token that can do nothing
but that (kept to revoke the install on disconnect). No message history, user list or
channel list is ever readable.

Delivery is best effort and never blocks or fails the request that caused it: producers
call `queue_*`, which schedules `deliver` on the running loop with its own session.
Each delivery records `last_delivery_at` or a short `last_error` on the connection.
Messages carry a project or organisation name, a kind and a link back to RAP: never
message bodies, submission summaries, review notes or email addresses.
"""

import asyncio
import hashlib
import hmac
import secrets
import time
import uuid
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Any
from urllib.parse import urlencode

import httpx
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.logging import get_logger
from app.domains.slack_connect import crypto
from app.domains.slack_connect.models import (
    KINDS,
    SlackConnection,
    SlackEventReceipt,
    SlackOAuthState,
)

logger = get_logger(__name__)

AUTHORIZE_URL = "https://slack.com/oauth/v2/authorize"
ACCESS_URL = "https://slack.com/api/oauth.v2.access"
REVOKE_URL = "https://slack.com/api/auth.revoke"
WEBHOOK_PREFIX = "https://hooks.slack.com/services/"
SCOPES = ("incoming-webhook",)

_transport: httpx.AsyncBaseTransport | None = None  # tests inject httpx.MockTransport
_pending: set[asyncio.Task[bool]] = set()


def _default_factory() -> Any:
    from app.core.database import AsyncSessionFactory

    return AsyncSessionFactory


session_factory: Callable[[], Any] = _default_factory  # tests point this at their database


def configured() -> bool:
    return bool(
        settings.SLACK_CONNECT_ENABLED
        and settings.SLACK_CONNECT_CLIENT_ID
        and settings.SLACK_CONNECT_CLIENT_SECRET
        and settings.SLACK_CONNECT_SIGNING_SECRET
        and settings.SLACK_CONNECT_ENCRYPTION_KEY
    )


def _now() -> datetime:
    return datetime.now(UTC)


def _aware(ts: datetime) -> datetime:
    return ts if ts.tzinfo else ts.replace(tzinfo=UTC)


def _hash(state: str) -> str:
    return hashlib.sha256(state.encode()).hexdigest()


def _client() -> httpx.AsyncClient:
    return httpx.AsyncClient(
        transport=_transport, timeout=settings.SLACK_TIMEOUT_SECONDS, follow_redirects=False
    )


# ── signatures ─────────────────────────────────────────────────────────────


def verify(
    body: bytes, timestamp: str | None, signature: str | None, now: float | None = None
) -> bool:
    """Slack request signature (v0, HMAC-SHA256) inside the replay window."""
    secret = settings.SLACK_CONNECT_SIGNING_SECRET
    if not secret or not timestamp or not signature:
        return False
    try:
        ts = int(timestamp)
    except ValueError:
        return False
    if abs((now if now is not None else time.time()) - ts) > settings.SLACK_CONNECT_REPLAY_SECONDS:
        return False
    base = b"v0:" + timestamp.encode() + b":" + body
    expected = "v0=" + hmac.new(secret.encode(), base, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature)


def sign(timestamp: str, body: bytes) -> str:
    """Tests and tools: the X-Slack-Signature Slack would send."""
    base = b"v0:" + timestamp.encode() + b":" + body
    secret = settings.SLACK_CONNECT_SIGNING_SECRET.encode()
    return "v0=" + hmac.new(secret, base, hashlib.sha256).hexdigest()


# ── OAuth ──────────────────────────────────────────────────────────────────


async def start(
    db: AsyncSession, company_id: uuid.UUID, user_id: uuid.UUID, redirect_uri: str
) -> str:
    """A one-time state bound to this member and organisation; returns the authorise URL."""
    await db.execute(delete(SlackOAuthState).where(SlackOAuthState.user_id == user_id))
    await db.execute(delete(SlackOAuthState).where(SlackOAuthState.expires_at < _now()))
    state = secrets.token_urlsafe(32)
    db.add(
        SlackOAuthState(
            state_hash=_hash(state),
            company_id=company_id,
            user_id=user_id,
            expires_at=_now() + timedelta(minutes=settings.SLACK_CONNECT_STATE_MINUTES),
        )
    )
    await db.flush()
    params = {
        "client_id": settings.SLACK_CONNECT_CLIENT_ID,
        "scope": ",".join(SCOPES),
        "user_scope": "",
        "redirect_uri": redirect_uri,
        "state": state,
    }
    return f"{AUTHORIZE_URL}?{urlencode(params)}"


async def take_state(db: AsyncSession, state: str, user_id: uuid.UUID) -> uuid.UUID | None:
    """The organisation of a valid state owned by `user_id`; the state is used up either way
    when it belongs to them. Another member's state is left alone and refused."""
    row = await db.get(SlackOAuthState, _hash(state))
    if row is None or row.user_id != user_id:
        return None
    await db.delete(row)
    await db.flush()
    if _aware(row.expires_at) < _now():
        return None
    return row.company_id


async def exchange(code: str, redirect_uri: str) -> dict[str, Any] | None:
    """oauth.v2.access; None unless Slack returned exactly what we asked for."""
    try:
        async with _client() as client:
            res = await client.post(
                ACCESS_URL,
                data={"code": code, "redirect_uri": redirect_uri},
                auth=(settings.SLACK_CONNECT_CLIENT_ID, settings.SLACK_CONNECT_CLIENT_SECRET),
            )
        data = res.json() if res.status_code == 200 else {}
    except (httpx.HTTPError, ValueError) as exc:
        logger.warning("Slack connect exchange failed", error=type(exc).__name__)
        return None
    if not data.get("ok"):
        logger.info("Slack connect exchange refused", error=str(data.get("error", "?"))[:60])
        return None
    hook = data.get("incoming_webhook") or {}
    granted = set(str(data.get("scope", "")).split(",")) - {""}
    url = str(hook.get("url", ""))
    if (
        not granted
        or not granted <= set(SCOPES)
        or not url.startswith(WEBHOOK_PREFIX)
        or not data.get("access_token")
        or not (data.get("team") or {}).get("id")
    ):
        logger.warning("Slack connect exchange returned unexpected scopes or webhook")
        return None
    return data


async def save(
    db: AsyncSession, company_id: uuid.UUID, user_id: uuid.UUID, data: dict[str, Any]
) -> SlackConnection:
    hook = data["incoming_webhook"]
    team = data["team"]
    conn = await db.scalar(select(SlackConnection).where(SlackConnection.company_id == company_id))
    old_token = crypto.decrypt(conn.token_encrypted) if conn is not None else None
    if conn is None:
        conn = SlackConnection(company_id=company_id, kinds=dict.fromkeys(KINDS, True))
        db.add(conn)
    conn.team_id = str(team["id"])[:32]
    conn.team_name = str(team.get("name") or "")[:120]
    conn.channel_id = str(hook.get("channel_id") or "")[:32]
    conn.channel_name = str(hook.get("channel") or "")[:120]
    conn.scopes = str(data.get("scope", ""))[:300]
    conn.token_encrypted = crypto.encrypt(str(data["access_token"]))
    conn.webhook_encrypted = crypto.encrypt(str(hook["url"]))
    conn.status = "active"
    conn.revoked_at = None
    conn.last_error = None
    conn.installed_by_id = user_id
    if not conn.kinds:
        conn.kinds = dict.fromkeys(KINDS, True)
    await db.flush()
    if old_token and old_token != data["access_token"]:
        await _revoke_token(old_token)  # reconnecting replaces the old install's token
    return conn


async def _revoke_token(token: str) -> bool:
    try:
        async with _client() as client:
            res = await client.post(REVOKE_URL, headers={"Authorization": f"Bearer {token}"})
        return res.status_code == 200 and bool(res.json().get("ok"))
    except (httpx.HTTPError, ValueError) as exc:
        logger.warning("Slack connect revoke failed", error=type(exc).__name__)
        return False


async def disconnect(db: AsyncSession, conn: SlackConnection) -> bool:
    """Revoke the token at Slack (best effort) and forget every secret."""
    token = crypto.decrypt(conn.token_encrypted)
    revoked = await _revoke_token(token) if token else False
    mark_revoked(conn, "disconnected")
    await db.flush()
    return revoked


def mark_revoked(conn: SlackConnection, reason: str) -> None:
    conn.status = "revoked"
    conn.revoked_at = _now()
    conn.token_encrypted = None
    conn.webhook_encrypted = None
    conn.last_error = reason[:120]


# ── Slack events (uninstall / token revocation) ───────────────────────────


async def handle_event(db: AsyncSession, payload: dict[str, Any]) -> str:
    """Returns what happened, for the log and tests: duplicate | revoked:<n> | ignored."""
    event_id = str(payload.get("event_id") or "")[:64]
    team_id = str(payload.get("team_id") or "")[:32]
    if event_id:
        if await db.get(SlackEventReceipt, event_id) is not None:
            return "duplicate"
        db.add(SlackEventReceipt(event_id=event_id, team_id=team_id))
        await db.execute(
            delete(SlackEventReceipt).where(
                SlackEventReceipt.received_at < _now() - timedelta(days=1)
            )
        )
        await db.flush()
    kind = str((payload.get("event") or {}).get("type") or "")
    if kind not in {"app_uninstalled", "tokens_revoked"} or not team_id:
        return "ignored"
    rows = (
        (
            await db.execute(
                select(SlackConnection).where(
                    SlackConnection.team_id == team_id, SlackConnection.status == "active"
                )
            )
        )
        .scalars()
        .all()
    )
    for conn in rows:
        mark_revoked(conn, kind)
    await db.flush()
    return f"revoked:{len(rows)}"


# ── delivery ───────────────────────────────────────────────────────────────


def _link(path: str) -> str:
    return f"{settings.APP_URL.rstrip('/')}/#{path.lstrip('#/')}"


def message(kind: str, title: str, link_path: str, context: str) -> dict[str, Any]:
    label = {"run_completed": "Run finished", "approvals": "Approval", "team_activity": "Team"}[
        kind
    ]
    text = f"{title} · {context}"[:300]
    return {
        "text": text,
        "unfurl_links": False,
        "blocks": [
            {"type": "section", "text": {"type": "mrkdwn", "text": f"*{label}* · {_escape(text)}"}},
            {
                "type": "actions",
                "elements": [
                    {
                        "type": "button",
                        "text": {"type": "plain_text", "text": "Open in Remote AI Platform"},
                        "url": _link(link_path),
                        "action_id": "rap_open",
                    }
                ],
            },
        ],
    }


def _escape(text: str) -> str:
    # Slack mrkdwn control characters; also stops <!channel> and <@user> mentions.
    return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


async def deliver(company_id: uuid.UUID, kind: str, payload: dict[str, Any]) -> bool:
    """Post to the organisation's channel if it is connected and wants `kind`. Never raises."""
    try:
        if not configured() or not settings.SLACK_OPS_ENABLED:
            return False
        async with session_factory()() as db:
            conn = await db.scalar(
                select(SlackConnection).where(
                    SlackConnection.company_id == company_id, SlackConnection.status == "active"
                )
            )
            if conn is None or not (conn.kinds or {}).get(kind, False):
                return False
            url = crypto.decrypt(conn.webhook_encrypted)
            if not url or not url.startswith(WEBHOOK_PREFIX):
                conn.last_error = "webhook unreadable; reconnect"
                await db.commit()
                return False
            if settings.SLACK_DRY_RUN:
                logger.info("Slack connect dry run", kind=kind)
                return False
            ok, error = await _post(url, payload)
            if ok:
                conn.last_delivery_at = _now()
                conn.last_error = None
            elif error in {
                "channel_not_found",
                "channel_is_archived",
                "no_service",
                "invalid_token",
            }:
                mark_revoked(conn, error)  # the webhook is gone for good
            else:
                conn.last_error = error[:120]
            await db.commit()
            return ok
    except Exception as exc:
        logger.warning("Slack connect delivery failed", error=type(exc).__name__)
        return False


async def _post(url: str, payload: dict[str, Any]) -> tuple[bool, str]:
    async with _client() as client:
        for attempt in range(3):
            try:
                res = await client.post(url, json=payload)
            except httpx.TransportError as exc:
                error = type(exc).__name__
            else:
                if res.status_code == 200:
                    return True, ""
                error = (res.text or str(res.status_code)).strip()[:60]
                if res.status_code == 429:
                    delay = int(res.headers.get("Retry-After", "1") or 1)
                    if delay > 30:
                        return False, "rate_limited"
                    await asyncio.sleep(delay)
                    continue
                if res.status_code < 500:
                    return False, error
            if attempt < 2:
                await asyncio.sleep(2**attempt)
    return False, error


def queue(company_id: uuid.UUID | None, kind: str, payload: dict[str, Any]) -> None:
    """Fire and forget from a request path. Never raises."""
    if company_id is None or not configured():
        return
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        return
    task = loop.create_task(deliver(company_id, kind, payload))
    _pending.add(task)
    task.add_done_callback(_pending.discard)


async def drain() -> None:
    if _pending:
        await asyncio.gather(*list(_pending), return_exceptions=True)


# ── producers ──────────────────────────────────────────────────────────────

TEAM_TEXT = {
    "team.invited": "A member was invited",
    "team.accepted": "A member joined the team",
    "team.declined": "An invitation was declined",
    "team.role_changed": "A member's role changed",
    "team.removed": "A member was removed",
    "team.left": "A member left the team",
    "team.company_updated": "The company page was updated",
    "team.job_posted": "A job was posted",
    "team.job_closed": "A job was closed",
    "team.contract_offered": "A contract offer was sent",
}

PROJECT_TEXT = {
    "WORK_SUBMITTED": ("approvals", "Work is waiting for your approval"),
    "WORK_APPROVED": ("approvals", "Work was approved"),
    "WORK_CHANGES_REQUESTED": ("approvals", "Changes were requested on submitted work"),
    "PROJECT_PLAN_APPROVED": ("approvals", "The project plan was approved"),
    "AI_PLAN_GENERATED": ("run_completed", "An AI project plan finished and is ready to review"),
}


def on_team_audit(action: str, company_id: str | None) -> None:
    """From record_audit_event for resource_type organisation_team (names are not sent)."""
    text = TEAM_TEXT.get(action)
    if text is None or not company_id:
        return
    try:
        cid = uuid.UUID(company_id)
    except ValueError:
        return
    queue(cid, "team_activity", message("team_activity", text, "organisation", "team activity"))


async def on_project_activity(db: AsyncSession, project_id: uuid.UUID, action: str) -> None:
    spec = PROJECT_TEXT.get(action)
    if spec is None or not configured():
        return
    from app.domains.projects.models import Project

    project = await db.get(Project, project_id)
    if project is None or project.company_id is None:
        return
    kind, text = spec
    queue(
        project.company_id, kind, message(kind, text, f"projects/{project.id}", project.title[:120])
    )


def on_bulk_import(company_id: uuid.UUID, published: int, failed: int, publish: bool) -> None:
    verb = "published" if publish else "checked"
    queue(
        company_id,
        "run_completed",
        message(
            "run_completed",
            f"Bulk job upload finished: {published} {verb}, {failed} with errors",
            "jobs",
            "bulk upload",
        ),
    )
