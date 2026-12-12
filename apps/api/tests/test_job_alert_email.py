"""A saved-search alert queues exactly one email per user, search and hour (G3)."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from conftest import TestingSessionLocal
from httpx import AsyncClient
from sqlalchemy import func, select

from app.core.config import settings
from app.domains.jobs.models import JobPost, SavedJobSearch
from app.domains.jobs.saved_searches import send_job_alerts
from app.domains.notifications.models import EmailOutbox


@pytest.mark.asyncio
async def test_alert_queues_one_email_per_hour(client: AsyncClient, monkeypatch):
    monkeypatch.setattr(settings, "EMAIL_PROVIDER", "brevo")
    reg = await client.post(
        "/api/v1/auth/register",
        json={"email": "alert-mail@example.com", "password": "x", "full_name": "A", "role": "ENGINEER"},
    )
    me = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    saved = (
        await client.post(
            "/api/v1/jobs/saved-searches", headers=me, json={"name": "Go roles", "params": {"skills": ["Go"]}}
        )
    ).json()
    now = datetime.now(UTC)
    async with TestingSessionLocal() as db:
        row = await db.get(SavedJobSearch, uuid.UUID(saved["id"]))
        row.last_notified_at = now - timedelta(days=2)
        db.add(JobPost(slug="go-alert", title="Go Dev", company_name="Acme", description="x",
                       workplace_type="remote", skills=["Go"], posted_at=now - timedelta(hours=3)))  # fmt: skip
        await db.commit()
    async with TestingSessionLocal() as db:
        assert (await send_job_alerts(db, now=now))["sent"] == 1
        row = await db.get(SavedJobSearch, uuid.UUID(saved["id"]))
        row.last_notified_at = now - timedelta(days=2)  # force a second run in the same hour
        await db.commit()
        await send_job_alerts(db, now=now)
        emails = await db.scalar(
            select(func.count()).select_from(EmailOutbox).where(EmailOutbox.event_key.like("job_alert:%"))
        )
    assert emails == 1
