"""RAP-F-033: one follow-up reminder per unanswered application, after the member's chosen days."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domains.applications.models import JobApplication
from app.domains.applications.reminders import send_follow_up_reminders
from app.domains.auth.models import User
from app.domains.jobs.models import JobPost
from app.domains.notifications.models import Notification, NotificationPreference


async def _apply(db: AsyncSession, user: User, days_ago: int, status: str = "SUBMITTED", title="Role"):
    job = JobPost(
        slug=f"r-{uuid.uuid4().hex[:8]}", title=title, company_name="Acme", description="x", source="DIRECT"
    )
    db.add(job)
    await db.flush()
    application = JobApplication(
        user_id=user.id, job_id=job.id, status=status, created_at=datetime.now(UTC) - timedelta(days=days_ago)
    )
    db.add(application)
    await db.commit()
    return application


async def _reminders(db: AsyncSession, user: User) -> list[Notification]:
    rows = await db.scalars(
        select(Notification).where(Notification.user_id == user.id, Notification.kind == "application_follow_up")
    )
    return list(rows.all())


@pytest.mark.asyncio
async def test_reminds_once_after_the_default_seven_days(db: AsyncSession, test_user: User):
    due = await _apply(db, test_user, 8, title="Backend Engineer")
    await _apply(db, test_user, 4, title="Too recent")
    await _apply(db, test_user, 20, status="REVIEWING", title="Answered")
    await _apply(db, test_user, 20, status="WITHDRAWN", title="Withdrawn")

    assert (await send_follow_up_reminders(db))["sent"] == 1
    [reminder] = await _reminders(db, test_user)
    assert reminder.title == "No reply yet about Backend Engineer"
    assert "You applied to Acme 8 days ago" in reminder.body
    await db.refresh(due)
    assert due.reminded_at is not None

    assert (await send_follow_up_reminders(db, now=datetime.now(UTC) + timedelta(days=2)))["sent"] == 0
    assert len(await _reminders(db, test_user)) == 1


@pytest.mark.asyncio
async def test_member_chooses_the_days_or_never(db: AsyncSession, test_user: User):
    db.add(NotificationPreference(user_id=test_user.id, categories={}, follow_up_days=3))
    await _apply(db, test_user, 4)
    assert (await send_follow_up_reminders(db))["sent"] == 1

    pref = await db.get(NotificationPreference, test_user.id)
    pref.follow_up_days = 0
    await db.commit()
    await _apply(db, test_user, 30)
    assert (await send_follow_up_reminders(db))["sent"] == 0


@pytest.mark.asyncio
async def test_in_app_off_for_applications_means_no_in_app_reminder(db: AsyncSession, test_user: User):
    db.add(NotificationPreference(user_id=test_user.id, categories={"application": {"in_app": False, "email": "off"}}))
    application = await _apply(db, test_user, 10)
    await send_follow_up_reminders(db)
    assert await _reminders(db, test_user) == []
    await db.refresh(application)
    assert application.reminded_at is not None  # still once: preferences decide delivery


@pytest.mark.asyncio
async def test_follow_up_days_setting(client: AsyncClient, test_user: User, auth_headers):
    url = "/api/v1/notifications/preferences"
    assert (await client.get(url, headers=auth_headers)).json()["follow_up_days"] == 7
    saved = await client.put(url, headers=auth_headers, json={"follow_up_days": 14})
    assert saved.json()["follow_up_days"] == 14
    # A client that does not send it (the older settings screen) leaves it unchanged.
    await client.put(url, headers=auth_headers, json={"digest_minutes": 30})
    assert (await client.get(url, headers=auth_headers)).json()["follow_up_days"] == 14
    assert (await client.put(url, headers=auth_headers, json={"follow_up_days": 2})).status_code == 422
