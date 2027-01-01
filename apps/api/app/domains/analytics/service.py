"""
Analytics Domain Service.
"""

import re
import uuid
from datetime import UTC, date, datetime
from typing import Any

import structlog
from fastapi import status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import PlatformException
from app.domains.analytics import context, posthog
from app.domains.analytics.models import AnalyticsEvent
from app.domains.analytics.repository import AnalyticsRepository
from app.domains.analytics.schemas import (
    EVENT_NAMES,
    EVENT_PROPERTIES,
    MAX_PROPERTIES_KEYS,
    MAX_PROPERTY_VALUE_LENGTH,
    TOKEN_RE,
    AnalyticsSummaryResponse,
    FunnelSummaryRow,
)

logger = structlog.get_logger(__name__)
_TOKEN = re.compile(TOKEN_RE)


def _sanitize_properties(event_name: str, properties: dict[str, Any]) -> dict[str, Any]:
    """Keep only the event's allow-listed properties, as short tokens, numbers or booleans.

    Unknown keys, nested values and strings that are not short tokens (free text,
    emails, URLs, sentences) are dropped, never trimmed into storage.
    """
    allowed = EVENT_PROPERTIES.get(event_name, frozenset())
    clean: dict[str, Any] = {}
    for key, value in properties.items():
        if key not in allowed or len(clean) >= MAX_PROPERTIES_KEYS:
            continue
        if isinstance(value, bool) or value is None:
            clean[key] = value
        elif isinstance(value, int | float):
            clean[key] = value
        elif isinstance(value, str) and key == "landing" and event_name == "signup_completed":
            import json

            from app.domains.analytics.attribution import first_touch

            validated = first_touch(json.dumps({"landing": value})).get("landing")
            if validated:
                clean[key] = validated
        elif isinstance(value, str) and len(value) <= MAX_PROPERTY_VALUE_LENGTH and _TOKEN.fullmatch(value):
            clean[key] = value
    return clean


class AnalyticsService:
    def __init__(self, repository: AnalyticsRepository):
        self.repository = repository

    async def record_event(
        self,
        event_name: str,
        user_id: uuid.UUID | None,
        properties: dict[str, Any] | None = None,
        visitor_key: str | None = None,
        forward: bool = True,
    ) -> AnalyticsEvent:
        if event_name not in EVENT_NAMES:
            raise PlatformException(
                f"Unknown event_name '{event_name}'. Must be one of: {sorted(EVENT_NAMES)}",
                status.HTTP_422_UNPROCESSABLE_CONTENT,
                "INVALID_EVENT_NAME",
            )
        clean_properties = _sanitize_properties(event_name, properties or {})
        entry = await self.repository.record_event(event_name, user_id, clean_properties, visitor_key)
        if forward and not context.opted_out():
            posthog.queue(self.repository.db.sync_session, event_name, user_id, clean_properties)
        return entry

    async def get_funnel_summary(self) -> AnalyticsSummaryResponse:
        rows = await self.repository.summary_by_event_and_day()
        return AnalyticsSummaryResponse(
            origins=await self.repository.signup_origins(),
            people_30_days=await self.repository.people_last_30_days(),
            rows=[
                FunnelSummaryRow(event_name=event_name, day=str(day), count=count, people=people)
                for event_name, day, count, people in rows
            ]
        )


async def emit_analytics_event(
    db: AsyncSession,
    event_name: str,
    user_id: uuid.UUID | None,
    properties: dict[str, Any] | None = None,
) -> None:
    """Fire-and-forget helper for server-side (backend-automatic) funnel
    events — e.g. signup_completed, application_submitted, project_created,
    message_sent — emitted directly from the domain code that already knows
    the event happened, rather than relying on the frontend to report it.

    Deliberately swallows unknown event names / persistence errors so a
    typo or a transient issue in analytics can never break the caller's
    actual action (registering a user, submitting an application, etc.).
    """
    if event_name not in EVENT_NAMES:
        return
    if event_name == "signup_completed":
        merged: dict[str, Any] = {}
        for k in ("provider", "referred"):
            if properties and k in properties:
                merged[k] = properties[k]
        merged.update(context.signup_attribution())
        merged.update(properties or {})
        properties = merged
    try:
        # Isolated in a SAVEPOINT: if recording the event fails for any
        # reason, only this nested transaction rolls back — the caller's
        # own (already in-flight) transaction and its eventual commit are
        # unaffected, so analytics can never break the user's real action.
        async with db.begin_nested():
            service = AnalyticsService(AnalyticsRepository(db))
            entry = await service.record_event(event_name, user_id, properties, forward=False)
    except Exception as exc:
        logger.warning("Failed to record analytics event", event_name=event_name, error=str(exc))
        return
    # Queued outside the savepoint, so only the caller's own commit sends it.
    if not context.opted_out():
        posthog.queue(db.sync_session, event_name, user_id, entry.properties)


async def emit_first_value(db: AsyncSession, user_id: uuid.UUID, action: str, signed_up: datetime | None) -> None:
    """Activation: `first_value_reached` once per member (first application, saved job,
    posted job or created project). Never raises."""
    try:
        seen = await db.scalar(
            select(AnalyticsEvent.id)
            .where(AnalyticsEvent.user_id == user_id, AnalyticsEvent.event_name == "first_value_reached")
            .limit(1)
        )
    except Exception as exc:  # noqa: BLE001
        logger.warning("first_value_reached check failed", error=str(exc))
        return
    if seen is not None:
        return
    props: dict[str, Any] = {"action": action}
    if signed_up is not None:
        created = signed_up if signed_up.tzinfo else signed_up.replace(tzinfo=UTC)
        props["days_since_signup"] = max(0, (datetime.now(UTC) - created).days)
    await emit_analytics_event(db, "first_value_reached", user_id, props)


# (user id -> last day a returning_session was recorded by this process). Bounded: reset daily.
_returning_seen: dict[uuid.UUID, date] = {}
_returning_day: list[date] = []


async def note_returning_session(db: AsyncSession, user_id: uuid.UUID, signed_up: datetime | None) -> None:
    """`returning_session`: the first authenticated request of a calendar day (UTC) after the
    sign-up day. One cheap lookup per member per day per process; never raises."""
    today = datetime.now(UTC).date()
    if _returning_day != [today]:
        _returning_seen.clear()
        _returning_day[:] = [today]
    if _returning_seen.get(user_id) == today:
        return
    _returning_seen[user_id] = today
    if signed_up is None:
        return
    created = signed_up if signed_up.tzinfo else signed_up.replace(tzinfo=UTC)
    if created.date() >= today:
        return
    start = datetime(today.year, today.month, today.day, tzinfo=UTC)
    try:
        seen = await db.scalar(
            select(AnalyticsEvent.id)
            .where(
                AnalyticsEvent.user_id == user_id,
                AnalyticsEvent.event_name == "returning_session",
                AnalyticsEvent.created_at >= start,
            )
            .limit(1)
        )
    except Exception as exc:  # noqa: BLE001
        logger.warning("returning_session check failed", error=str(exc))
        return
    if seen is None:
        await emit_analytics_event(
            db, "returning_session", user_id, {"days_since_signup": (today - created.date()).days}
        )
