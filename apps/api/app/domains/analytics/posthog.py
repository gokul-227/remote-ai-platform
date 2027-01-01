"""Server-side forwarding of allow-listed events to PostHog EU (docs/analytics/EVENTS.md).

- Off unless POSTHOG_KEY is set: no network calls, no errors, no warnings.
- Events are queued on the database session and sent only after it commits, so a
  rolled-back sign-up or application is never reported. Sending is fire-and-forget
  with a short timeout on the running event loop: analytics never delays a response.
- Signed-in members are identified only by an opaque HMAC of their user id
  (ANALYTICS_ID_SALT); without the salt, events are sent without a person.
- Signed-out visitors get a fresh random id per event and no person profile:
  PostHog sees aggregate counts only. No IP geolocation, no URL, no user agent.
- A request carrying DNT: 1 or Sec-GPC: 1 is never forwarded (context.opted_out()).
"""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import uuid
from datetime import UTC, datetime
from typing import Any

import httpx
import structlog
from sqlalchemy import event
from sqlalchemy.orm import Session

from app.core.config import settings

logger = structlog.get_logger(__name__)

PENDING_KEY = "posthog_pending"
_tasks: set[asyncio.Task[None]] = set()


def enabled() -> bool:
    return bool(settings.POSTHOG_KEY)


def distinct_id_for(user_id: uuid.UUID | None) -> str | None:
    """Opaque, stable per member; None for visitors or when no salt is configured."""
    if user_id is None or not settings.ANALYTICS_ID_SALT:
        return None
    digest = hmac.new(settings.ANALYTICS_ID_SALT.encode(), str(user_id).encode(), hashlib.sha256)
    return "m_" + digest.hexdigest()[:40]


def build_payload(event_name: str, user_id: uuid.UUID | None, properties: dict[str, Any]) -> dict[str, Any]:
    person = distinct_id_for(user_id)
    props: dict[str, Any] = {
        **properties,
        "$process_person_profile": person is not None,
        "$geoip_disable": True,
        "$lib": "rap-api",
    }
    return {
        "api_key": settings.POSTHOG_KEY,
        "event": event_name,
        "distinct_id": person or f"anon_{uuid.uuid4().hex}",
        "properties": props,
        "timestamp": datetime.now(UTC).isoformat(),
    }


def queue(session: Session, event_name: str, user_id: uuid.UUID | None, properties: dict[str, Any]) -> None:
    """Remember an event on the (sync) session; sent by the after_commit hook."""
    if not enabled():
        return
    session.info.setdefault(PENDING_KEY, []).append(build_payload(event_name, user_id, properties))


async def _send(batch: list[dict[str, Any]]) -> None:
    url = settings.POSTHOG_HOST.rstrip("/") + "/batch/"
    try:
        async with httpx.AsyncClient(timeout=settings.POSTHOG_TIMEOUT_SECONDS) as client:
            await client.post(url, json={"api_key": settings.POSTHOG_KEY, "batch": batch})
    except Exception as exc:  # noqa: BLE001 - analytics must never surface errors
        logger.info("PostHog forward failed", error=type(exc).__name__, events=len(batch))


def dispatch(batch: list[dict[str, Any]]) -> None:
    if not batch or not enabled():
        return
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        return  # no loop (sync script): drop rather than block
    task = loop.create_task(_send(batch))
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)


@event.listens_for(Session, "after_commit")
def _after_commit(session: Session) -> None:
    batch = session.info.pop(PENDING_KEY, None)
    if batch:
        dispatch(batch)


@event.listens_for(Session, "after_rollback")
def _after_rollback(session: Session) -> None:
    session.info.pop(PENDING_KEY, None)
