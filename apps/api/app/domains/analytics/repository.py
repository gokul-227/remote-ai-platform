"""
Analytics Domain Repository.
"""

import uuid
from datetime import UTC, date, datetime, timedelta
from typing import Any, cast

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domains.analytics.models import AnalyticsEvent


class AnalyticsRepository:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def record_event(
        self,
        event_name: str,
        user_id: uuid.UUID | None,
        properties: dict[str, Any] | None = None,
        visitor_key: str | None = None,
    ) -> AnalyticsEvent:
        entry = AnalyticsEvent(
            event_name=event_name,
            user_id=user_id,
            properties=properties or {},
            visitor_key=None if user_id else visitor_key,
        )
        self.db.add(entry)
        await self.db.flush()
        return entry

    async def signup_origins(self) -> list[dict[str, str | int]]:
        keys = ("landing", "referrer", "utm_source", "utm_medium", "utm_campaign")
        fields = [AnalyticsEvent.properties[k].as_string().label(k) for k in keys]
        count = func.count().label("count")
        stmt = (
            select(*fields, count)
            .where(
                AnalyticsEvent.event_name == "signup_completed",
                AnalyticsEvent.created_at >= datetime.now(UTC) - timedelta(days=30),
                AnalyticsEvent.properties["provider"].as_string().is_not(None),
            )
            .group_by(*fields)
            .order_by(count.desc())
            .limit(50)
        )
        return [{k: v or "—" for k, v in row.items()} for row in (await self.db.execute(stmt)).mappings()]

    async def people_last_30_days(self) -> dict[str, int]:
        """Distinct people per event over 30 days: members once, browsers without an account once
        per day (their key changes daily; nothing is stored on their device)."""
        people = func.count(func.distinct(AnalyticsEvent.user_id)) + func.count(
            func.distinct(AnalyticsEvent.visitor_key)
        )
        stmt = (
            select(AnalyticsEvent.event_name, people)
            .where(AnalyticsEvent.created_at >= datetime.now(UTC) - timedelta(days=30))
            .group_by(AnalyticsEvent.event_name)
        )
        return {name: int(n or 0) for name, n in (await self.db.execute(stmt)).all()}

    async def summary_by_event_and_day(self) -> list[tuple[str, date, int, int]]:
        """Per event_name and calendar day, most recent first: how many times it happened and how
        many people did it (distinct members plus distinct browsers without an account)."""
        day_col = func.date(AnalyticsEvent.created_at)
        people = func.count(func.distinct(AnalyticsEvent.user_id)) + func.count(
            func.distinct(AnalyticsEvent.visitor_key)
        )
        stmt = (
            select(day_col.label("day"), AnalyticsEvent.event_name, func.count(AnalyticsEvent.id), people)
            .group_by(day_col, AnalyticsEvent.event_name)
            .order_by(day_col.desc(), AnalyticsEvent.event_name.asc())
        )
        result = await self.db.execute(stmt)
        rows = cast(list[tuple[date, str, int, int]], result.all())
        return [(event_name, day, count, int(people or 0)) for day, event_name, count, people in rows]
