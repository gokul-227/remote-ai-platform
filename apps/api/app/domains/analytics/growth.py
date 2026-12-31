"""Founder Growth screen (GET /admin/growth): business figures from the product's OWN database.

Every number is a query on real rows; nothing is estimated or filled in. Where the data
cannot answer yet (no events recorded, a cohort too young to measure) the value is null
and the console says so. Staff accounts (role ADMIN) are left out of every figure.

Definitions (also in docs/analytics/EVENTS.md):
- Sign-up: a `users` row created in the period.
- Activation: within 7 days of signing up the member applied to a job, saved a job,
  or their organisation posted a job or created a project (domain tables, so history
  before event tracking counts too). Only sign-ups whose 7 days have passed are measured.
- Returning: a `returning_session` event (first authenticated request of a later UTC day).
- Retention D1/D7/D30: share of a weekly sign-up cohort with a returning session on day 1,
  days 7-13, days 30-59 after sign-up. A cohort is measured only once that window has ended.
- Visitors: `landing_viewed` events (one per visit, no visitor id): visits, not people.
"""

import uuid
from collections import Counter, defaultdict
from datetime import UTC, date, datetime, time, timedelta
from typing import Any

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.domains.analytics.models import AnalyticsEvent
from app.domains.auth.dependencies import require_role
from app.domains.auth.models import User, UserRole

router = APIRouter(prefix="/admin", tags=["Admin Growth"])

ACTIVATION_DAYS = 7
RETENTION_WINDOWS: dict[str, tuple[int, int]] = {"d1": (1, 2), "d7": (7, 14), "d30": (30, 60)}
COHORT_WEEKS = 12


class DayCount(BaseModel):
    day: str
    count: int


class Cohort(BaseModel):
    week_start: str
    size: int
    d1: float | None
    d7: float | None
    d30: float | None


class NamedCount(BaseModel):
    name: str
    count: int


class FunnelStep(BaseModel):
    step: str
    count: int | None


class GrowthOut(BaseModel):
    days: int
    since: str
    events_recorded_since: str | None
    signups_total: int
    signups_daily: list[DayCount]
    signups_weekly: list[DayCount]
    activation_eligible: int
    activated: int
    activation_rate: float | None
    returning_members: int
    funnel: list[FunnelStep]
    cohorts: list[Cohort]
    top_features: list[NamedCount]
    key_actions: list[NamedCount]
    signup_sources: list[NamedCount]
    referred_signups: int
    visit_sources: list[NamedCount]
    support_weekly: list[DayCount]
    support_by_category: list[NamedCount]


def _day(value: datetime) -> date:
    return (value if value.tzinfo else value.replace(tzinfo=UTC)).astimezone(UTC).date()


def _week(d: date) -> date:
    return d - timedelta(days=d.weekday())


async def _first_value_at(db: AsyncSession, user_ids: list[uuid.UUID]) -> dict[uuid.UUID, datetime]:
    """Earliest activating action per member, from the domain tables."""
    from app.domains.applications.models import JobApplication
    from app.domains.companies.models import CompanyProfile
    from app.domains.jobs.models import JobPost
    from app.domains.projects.models import Project
    from app.domains.saved_jobs.models import SavedJob

    first: dict[uuid.UUID, datetime] = {}
    if not user_ids:
        return first
    queries = [
        select(JobApplication.user_id, func.min(JobApplication.created_at))
        .where(JobApplication.user_id.in_(user_ids))
        .group_by(JobApplication.user_id),
        select(SavedJob.user_id, func.min(SavedJob.created_at))
        .where(SavedJob.user_id.in_(user_ids))
        .group_by(SavedJob.user_id),
        select(CompanyProfile.user_id, func.min(JobPost.created_at))
        .join(JobPost, JobPost.company_id == CompanyProfile.id)
        .where(CompanyProfile.user_id.in_(user_ids))
        .group_by(CompanyProfile.user_id),
        select(CompanyProfile.user_id, func.min(Project.created_at))
        .join(Project, Project.company_id == CompanyProfile.id)
        .where(CompanyProfile.user_id.in_(user_ids))
        .group_by(CompanyProfile.user_id),
    ]
    for q in queries:
        for uid, at in (await db.execute(q)).all():
            if at is None:
                continue
            at = at if at.tzinfo else at.replace(tzinfo=UTC)
            if uid not in first or at < first[uid]:
                first[uid] = at
    return first


def _chunks(ids: list[uuid.UUID], size: int = 500) -> list[list[uuid.UUID]]:
    return [ids[i : i + size] for i in range(0, len(ids), size)]


async def compute_growth(db: AsyncSession, days: int, now: datetime | None = None) -> GrowthOut:
    now = now or datetime.now(UTC)
    today = now.date()
    since_day = today - timedelta(days=days - 1)
    since = datetime.combine(since_day, time.min, tzinfo=UTC)
    cohort_start_day = _week(today) - timedelta(weeks=COHORT_WEEKS - 1)
    earliest_day = min(since_day, cohort_start_day)
    earliest = datetime.combine(earliest_day, time.min, tzinfo=UTC)

    staff_ids = select(User.id).where(User.role == UserRole.ADMIN)
    not_staff = or_(AnalyticsEvent.user_id.is_(None), AnalyticsEvent.user_id.not_in(staff_ids))

    # Members who signed up since the earliest day any panel needs (staff excluded).
    members = (
        await db.execute(
            select(User.id, User.created_at).where(User.role != UserRole.ADMIN, User.created_at >= earliest)
        )
    ).all()
    signed_up: dict[uuid.UUID, date] = {uid: _day(at) for uid, at in members}
    signed_up_at: dict[uuid.UUID, datetime] = {
        uid: (at if at.tzinfo else at.replace(tzinfo=UTC)) for uid, at in members
    }
    in_range = [uid for uid, d in signed_up.items() if d >= since_day]

    daily = Counter(signed_up[uid] for uid in in_range)
    signups_daily = [
        DayCount(day=(since_day + timedelta(days=i)).isoformat(), count=daily.get(since_day + timedelta(days=i), 0))
        for i in range(days)
    ]
    weekly = Counter(_week(signed_up[uid]) for uid in in_range)
    signups_weekly = [DayCount(day=w.isoformat(), count=c) for w, c in sorted(weekly.items())]

    # Activation (7 days after sign-up, only for sign-ups whose window has ended).
    eligible = [uid for uid in in_range if signed_up_at[uid] + timedelta(days=ACTIVATION_DAYS) <= now]
    first_value: dict[uuid.UUID, datetime] = {}
    for chunk in _chunks(eligible):
        first_value.update(await _first_value_at(db, chunk))
    activated = sum(
        1 for uid in eligible if uid in first_value and first_value[uid] <= signed_up_at[uid] + timedelta(days=ACTIVATION_DAYS)
    )

    # Returning sessions (per member, per day offset since sign-up).
    returning_days: dict[uuid.UUID, set[int]] = defaultdict(set)
    rows = (
        await db.execute(
            select(AnalyticsEvent.user_id, AnalyticsEvent.created_at).where(
                AnalyticsEvent.event_name == "returning_session",
                AnalyticsEvent.user_id.is_not(None),
                AnalyticsEvent.user_id.not_in(staff_ids),
                AnalyticsEvent.created_at >= earliest,
            )
        )
    ).all()
    returning_in_range: set[uuid.UUID] = set()
    for uid, at in rows:
        if uid is None:
            continue
        if _day(at) >= since_day:
            returning_in_range.add(uid)
        if uid in signed_up:
            returning_days[uid].add((_day(at) - signed_up[uid]).days)

    events_since = await db.scalar(
        select(func.min(AnalyticsEvent.created_at)).where(AnalyticsEvent.event_name == "returning_session")
    )

    cohorts: list[Cohort] = []
    by_week: dict[date, list[uuid.UUID]] = defaultdict(list)
    for uid, d in signed_up.items():
        if d >= cohort_start_day:
            by_week[_week(d)].append(uid)
    for week in sorted(by_week):
        ids = by_week[week]
        rates: dict[str, float | None] = {}
        for key, (lo, hi) in RETENTION_WINDOWS.items():
            # Measured only once every member of the cohort has passed the window's end.
            if week + timedelta(days=6 + hi) > today:
                rates[key] = None
                continue
            kept = sum(1 for uid in ids if any(lo <= o < hi for o in returning_days.get(uid, ())))
            rates[key] = round(kept / len(ids), 4)
        cohorts.append(Cohort(week_start=week.isoformat(), size=len(ids), **rates))

    async def grouped(event: str, prop: str, limit: int = 10) -> list[NamedCount]:
        key = AnalyticsEvent.properties[prop].as_string()
        q = (
            select(key, func.count(AnalyticsEvent.id))
            .where(AnalyticsEvent.event_name == event, AnalyticsEvent.created_at >= since, not_staff)
            .group_by(key)
            .order_by(func.count(AnalyticsEvent.id).desc())
            .limit(limit)
        )
        rows: list[tuple[str | None, int]] = [(r[0], r[1]) for r in (await db.execute(q)).all()]
        return [NamedCount(name=name or "unknown", count=n) for name, n in rows]

    async def count(event: str) -> int:
        return int(
            await db.scalar(
                select(func.count(AnalyticsEvent.id)).where(
                    AnalyticsEvent.event_name == event, AnalyticsEvent.created_at >= since, not_staff
                )
            )
            or 0
        )

    visitors = await count("landing_viewed")
    key_actions = []
    for name in ("search_performed", "application_submitted", "message_sent", "project_created", "integration_used"):
        key_actions.append(NamedCount(name=name, count=await count(name)))

    sources = await grouped("signup_completed", "utm_source")
    referred = int(
        await db.scalar(
            select(func.count(AnalyticsEvent.id)).where(
                AnalyticsEvent.event_name == "referral_attributed", AnalyticsEvent.created_at >= since
            )
        )
        or 0
    )

    from app.domains.support.models import SupportTicket

    tickets = (
        await db.execute(
            select(SupportTicket.created_at, SupportTicket.category).where(SupportTicket.created_at >= since)
        )
    ).all()
    support_weekly = Counter(_week(_day(at)) for at, _ in tickets)
    support_cat = Counter(str(cat) for _, cat in tickets)

    returning_of_signups = sum(1 for uid in in_range if uid in returning_in_range)
    return GrowthOut(
        days=days,
        since=since_day.isoformat(),
        events_recorded_since=_day(events_since).isoformat() if events_since else None,
        signups_total=len(in_range),
        signups_daily=signups_daily,
        signups_weekly=signups_weekly,
        activation_eligible=len(eligible),
        activated=activated,
        activation_rate=round(activated / len(eligible), 4) if eligible else None,
        returning_members=len(returning_in_range),
        funnel=[
            FunnelStep(step="visits", count=visitors),
            FunnelStep(step="signups", count=len(in_range)),
            FunnelStep(step="activated", count=activated),
            FunnelStep(step="returning", count=returning_of_signups),
        ],
        cohorts=cohorts,
        top_features=await grouped("feature_used", "feature"),
        key_actions=key_actions,
        signup_sources=sources,
        referred_signups=referred,
        visit_sources=await grouped("landing_viewed", "referrer_type"),
        support_weekly=[DayCount(day=w.isoformat(), count=c) for w, c in sorted(support_weekly.items())],
        support_by_category=[NamedCount(name=k, count=v) for k, v in support_cat.most_common()],
    )


@router.get("/growth", response_model=GrowthOut)
async def growth(
    days: int = Query(90, ge=7, le=365),
    _: User = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """Sign-ups, activation, retention cohorts, funnel, features, sources and support (staff)."""
    return await compute_growth(db, days)
