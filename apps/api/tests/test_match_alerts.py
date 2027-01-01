"""RAP-F-032: match alerts: new jobs above a match score, in a daily or weekly alert."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domains.applications.models import JobApplication
from app.domains.auth.models import User
from app.domains.engineers.models import EngineerProfile
from app.domains.jobs.models import JobPost, SavedJobSearch
from app.domains.jobs.saved_searches import send_job_alerts
from app.domains.notifications.models import Notification

URL = "/api/v1/jobs/saved-searches"


@pytest.mark.asyncio
async def test_one_match_alert_per_member_kept_apart_from_saved_searches(
    client: AsyncClient, test_user: User, auth_headers
):
    empty = await client.get(f"{URL}/match-alert", headers=auth_headers)
    assert empty.status_code == 200
    assert empty.json() is None
    on = await client.put(f"{URL}/match-alert", headers=auth_headers, json={"min_score": 80})
    assert on.status_code == 200, on.text
    body = on.json()
    assert (body["alerts"], body["frequency"], body["min_score"]) == (True, "daily", 80)
    off = await client.put(
        f"{URL}/match-alert", headers=auth_headers, json={"alerts": False, "frequency": "weekly", "min_score": 60}
    )
    assert off.json()["id"] == body["id"]
    assert (off.json()["alerts"], off.json()["frequency"]) == (False, "weekly")
    assert (await client.get(f"{URL}/match-alert", headers=auth_headers)).json()["min_score"] == 60
    # The match alert is not a saved search: not listed, not editable or deletable through them.
    assert (await client.get(URL, headers=auth_headers)).json() == []
    assert (await client.patch(f"{URL}/{body['id']}", headers=auth_headers, json={"alerts": True})).status_code == 404
    assert (await client.delete(f"{URL}/{body['id']}", headers=auth_headers)).status_code == 404
    bad = await client.put(f"{URL}/match-alert", headers=auth_headers, json={"min_score": 20})
    assert bad.status_code == 422


def _job(title: str, skills: list[str], posted: datetime) -> JobPost:
    return JobPost(
        slug=f"j-{uuid.uuid4().hex[:8]}",
        title=title,
        company_name="Acme",
        description=f"{title}. We use {', '.join(skills)}.",
        workplace_type="remote",
        skills=skills,
        posted_at=posted,
        created_at=posted,  # a job is new to alerts from when it was first stored
    )


async def _member(db: AsyncSession, user: User, now: datetime, **alert) -> SavedJobSearch:
    db.add(
        EngineerProfile(
            user_id=user.id,
            headline="Backend Engineer",
            primary_role="Backend Engineer",
            skills=["Python", "FastAPI", "PostgreSQL"],
            years_of_experience=6,
        )
    )
    row = SavedJobSearch(
        user_id=user.id,
        name="Jobs that match my profile",
        params={},
        kind="matches",
        min_score=alert.get("min_score", 60),
        alerts=alert.get("alerts", True),
        last_notified_at=now - timedelta(days=2),
    )
    db.add(row)
    await db.commit()
    return row


async def _alerts(db: AsyncSession, user: User) -> list[Notification]:
    return list(
        (await db.scalars(select(Notification).where(Notification.user_id == user.id, Notification.kind == "job_alert"))).all()
    )


@pytest.mark.asyncio
async def test_alerts_only_on_new_jobs_above_the_score_once(db: AsyncSession, test_user: User):
    now = datetime.now(UTC)
    await _member(db, test_user, now)
    good = _job("Backend Engineer", ["Python", "FastAPI", "PostgreSQL"], now - timedelta(hours=3))
    applied = _job("Senior Backend Engineer", ["Python", "FastAPI", "PostgreSQL"], now - timedelta(hours=2))
    poor = _job("Sales Manager", ["Salesforce"], now - timedelta(hours=1))
    old = _job("Backend Engineer II", ["Python", "FastAPI"], now - timedelta(days=5))
    db.add_all([good, applied, poor, old])
    await db.flush()
    db.add(JobApplication(user_id=test_user.id, job_id=applied.id, status="SUBMITTED"))
    await db.commit()

    assert (await send_job_alerts(db, now=now))["sent"] == 1
    [alert] = await _alerts(db, test_user)
    assert alert.title == "1 new job matches your profile at 60% or more"
    assert "Backend Engineer at Acme" in alert.body
    assert "Sales Manager" not in alert.body
    assert "Senior Backend Engineer" not in alert.body  # already applied

    # The next day: nothing new, so no second alert about the same job.
    assert (await send_job_alerts(db, now=now + timedelta(days=1, minutes=1)))["sent"] == 0
    assert len(await _alerts(db, test_user)) == 1


@pytest.mark.asyncio
async def test_no_alert_when_off_or_below_the_score(db: AsyncSession, test_user: User):
    now = datetime.now(UTC)
    row = await _member(db, test_user, now, min_score=100)
    db.add(_job("Backend Engineer", ["Python", "Go", "Rust", "Kubernetes"], now - timedelta(hours=3)))
    await db.commit()
    assert (await send_job_alerts(db, now=now))["sent"] == 0
    row.min_score, row.alerts, row.last_notified_at = 50, False, now - timedelta(days=2)
    await db.commit()
    assert (await send_job_alerts(db, now=now))["sent"] == 0
    assert await _alerts(db, test_user) == []
