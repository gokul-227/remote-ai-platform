"""Founder Growth screen (GET /admin/growth) on fixture data, plus empty-state and access checks.

The PostgreSQL variant at the bottom runs the same queries on a real database (JSONB
property grouping) when TEST_POSTGRES_URL points at a disposable, migrated database.
"""

import os
import uuid
from datetime import UTC, datetime

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.domains.analytics.growth import compute_growth
from app.domains.analytics.models import AnalyticsEvent
from app.domains.auth.models import User, UserRole

NOW = datetime(2026, 12, 31, 12, 0, tzinfo=UTC)


def at(day: int, month: int = 12, hour: int = 10) -> datetime:
    return datetime(2026, month, day, hour, 0, tzinfo=UTC)


async def seed(db: AsyncSession, tag: str = "") -> dict[str, uuid.UUID]:
    from app.domains.applications.models import JobApplication
    from app.domains.companies.models import CompanyProfile
    from app.domains.jobs.models import JobPost
    from app.domains.saved_jobs.models import SavedJob
    from app.domains.support.models import SupportTicket

    def member(name: str, created: datetime, role: UserRole = UserRole.ENGINEER) -> User:
        return User(
            email=f"{name}{tag}-{uuid.uuid4().hex[:6]}@example.com",
            full_name=name,
            role=role,
            is_active=True,
            created_at=created,
        )

    a, b, c = member("a", at(1)), member("b", at(1)), member("c", at(30))
    staff = member("staff", at(1), UserRole.ADMIN)
    org = member("org", at(1, 10), UserRole.COMPANY)  # outside the 60-day window
    db.add_all([a, b, c, staff, org])
    await db.flush()
    company = CompanyProfile(user_id=org.id, name=f"Org{tag}{uuid.uuid4().hex[:4]}")
    db.add(company)
    await db.flush()
    job = JobPost(
        company_id=company.id, title="Role", slug=f"r-{uuid.uuid4().hex[:8]}", description="x",
        company_name=company.name, is_remote=True, skills=[], source="DIRECT",
    )
    db.add(job)
    await db.flush()
    db.add(JobApplication(user_id=a.id, job_id=job.id, created_at=at(3)))  # activated (day 2)
    db.add(SavedJob(user_id=b.id, job_id=job.id, created_at=at(20)))  # too late to count
    db.add(SavedJob(user_id=staff.id, job_id=job.id, created_at=at(1, hour=11)))  # staff: excluded
    events = [
        AnalyticsEvent(event_name="returning_session", user_id=a.id, properties={}, created_at=at(2)),
        AnalyticsEvent(event_name="returning_session", user_id=a.id, properties={}, created_at=at(9)),
        AnalyticsEvent(event_name="signup_completed", user_id=a.id, properties={"utm_source": "launch"}, created_at=at(1)),
        AnalyticsEvent(event_name="signup_completed", user_id=b.id, properties={}, created_at=at(1)),
        AnalyticsEvent(event_name="referral_attributed", user_id=b.id, properties={"channel": "invite_link"}, created_at=at(1)),
        AnalyticsEvent(event_name="landing_viewed", user_id=None, properties={"referrer_type": "search"}, created_at=at(1)),
        AnalyticsEvent(event_name="landing_viewed", user_id=None, properties={"referrer_type": "search"}, created_at=at(5)),
        AnalyticsEvent(event_name="landing_viewed", user_id=None, properties={"referrer_type": "direct"}, created_at=at(6)),
        AnalyticsEvent(event_name="feature_used", user_id=a.id, properties={"feature": "documents"}, created_at=at(4)),
        AnalyticsEvent(event_name="feature_used", user_id=b.id, properties={"feature": "documents"}, created_at=at(4)),
        AnalyticsEvent(event_name="feature_used", user_id=b.id, properties={"feature": "meetings"}, created_at=at(4)),
        AnalyticsEvent(event_name="search_performed", user_id=None, properties={}, created_at=at(4)),
        # Staff activity never counts.
        AnalyticsEvent(event_name="returning_session", user_id=staff.id, properties={}, created_at=at(5)),
        AnalyticsEvent(event_name="feature_used", user_id=staff.id, properties={"feature": "documents"}, created_at=at(5)),
    ]
    db.add_all(events)
    db.add(SupportTicket(requester_id=a.id, subject="Help", category="BUG", severity="NORMAL", sla_due_at=at(2), created_at=at(1)))
    await db.commit()
    return {"a": a.id, "b": b.id, "c": c.id}


@pytest.mark.asyncio
async def test_growth_figures_on_fixture_data(db: AsyncSession):
    await seed(db)
    g = await compute_growth(db, 60, now=NOW)
    assert g.signups_total == 3  # a, b, c; staff and the older organisation are not counted
    assert sum(d.count for d in g.signups_daily) == 3
    assert len(g.signups_daily) == 60
    assert [(w.day, w.count) for w in g.signups_weekly] == [("2026-11-30", 2), ("2026-12-28", 1)]
    # Activation: a (applied on day 2) of the two whose 7 days have passed; c is too new.
    assert (g.activation_eligible, g.activated, g.activation_rate) == (2, 1, 0.5)
    assert g.returning_members == 1
    assert [(s.step, s.count) for s in g.funnel] == [("visits", 3), ("signups", 3), ("activated", 1), ("returning", 1)]
    cohorts = {c.week_start: c for c in g.cohorts}
    first = cohorts["2026-11-30"]
    assert (first.size, first.d1, first.d7, first.d30) == (2, 0.5, 0.5, None)  # D30 window not over yet
    last = cohorts["2026-12-28"]
    assert (last.size, last.d1, last.d7, last.d30) == (1, None, None, None)
    assert [(f.name, f.count) for f in g.top_features] == [("documents", 2), ("meetings", 1)]
    assert {s.name: s.count for s in g.signup_sources} == {"launch": 1, "unknown": 1}
    assert g.referred_signups == 1
    assert {s.name: s.count for s in g.visit_sources} == {"search": 2, "direct": 1}
    assert {k.name: k.count for k in g.key_actions}["search_performed"] == 1
    assert [(s.name, s.count) for s in g.support_by_category] == [("BUG", 1)]
    assert g.events_recorded_since == "2026-12-02"


@pytest.mark.asyncio
async def test_growth_empty_database_shows_no_numbers(db: AsyncSession):
    g = await compute_growth(db, 30, now=NOW)
    assert g.signups_total == 0
    assert g.activation_rate is None
    assert g.cohorts == []
    assert g.events_recorded_since is None
    assert all(s.count == 0 for s in g.funnel)
    assert g.top_features == []
    assert g.signup_sources == []
    assert g.support_weekly == []


@pytest.mark.asyncio
async def test_growth_endpoint_is_staff_only(client: AsyncClient, test_user: User, auth_headers, db: AsyncSession):
    assert (await client.get("/api/v1/admin/growth")).status_code == 401
    assert (await client.get("/api/v1/admin/growth", headers=auth_headers)).status_code == 403
    from auth_support import token_for

    test_user.role = UserRole.ADMIN
    db.add(test_user)
    await db.commit()
    resp = await client.get("/api/v1/admin/growth?days=30", headers={"Authorization": f"Bearer {token_for(test_user)}"})
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["days"] == 30
    assert len(body["signups_daily"]) == 30
    assert (await client.get("/api/v1/admin/growth?days=5000", headers={"Authorization": f"Bearer {token_for(test_user)}"})).status_code == 422


PG_URL = os.environ.get("TEST_POSTGRES_URL")


@pytest.mark.skipif(not PG_URL, reason="TEST_POSTGRES_URL not set")
@pytest.mark.asyncio
async def test_growth_queries_on_postgres():
    engine = create_async_engine(PG_URL or "")
    try:
        async with async_sessionmaker(engine, expire_on_commit=False)() as db:
            ids = await seed(db, tag="pg")
            g = await compute_growth(db, 60, now=NOW)
            # Other rows may exist in the shared database: check at least ours are counted.
            assert g.signups_total >= 3
            assert {f.name for f in g.top_features} >= {"documents", "meetings"}
            assert any(s.name == "launch" for s in g.signup_sources)
            assert any(c.week_start == "2026-11-30" and c.size >= 2 for c in g.cohorts)
            assert ids
    finally:
        await engine.dispose()
