"""F010: one job alert from the saved search to the email and back, with a fake mail provider.

Only jobs new on the site that match the search, newest first; nothing twice across runs; no email
when nothing is new; links that open signed out; a working unsubscribe link.
"""

import html
import re
import uuid
from datetime import UTC, datetime, timedelta
from unittest.mock import AsyncMock
from urllib.parse import urlparse

import pytest
from conftest import TestingSessionLocal
from httpx import AsyncClient
from sqlalchemy import select

from app.core.config import settings
from app.domains.jobs.models import JobPost, SavedJobSearch
from app.domains.jobs.saved_searches import send_job_alerts
from app.domains.notifications.models import EmailOutbox
from app.services.email import outbox
from app.services.email.service import EmailResult

SITE = "https://site.example.test"


@pytest.fixture
def mail(monkeypatch):
    """The fake provider: records every email instead of sending it."""
    monkeypatch.setattr(settings, "EMAIL_PROVIDER", "brevo")
    monkeypatch.setattr(settings, "BREVO_API_KEY", "xkeysib-test")
    monkeypatch.setattr(settings, "FRONTEND_URL", SITE)
    monkeypatch.setattr(settings, "API_URL", "https://api.example.test")
    provider = AsyncMock()
    provider.send_email = AsyncMock(return_value=EmailResult(sent=True, provider_message_id="m"))
    monkeypatch.setattr(outbox, "get_email_provider", lambda: provider)
    return provider


def _job(title: str, *, posted: datetime, added: datetime, skills=("Go",), **kw) -> JobPost:
    return JobPost(
        slug=f"j-{uuid.uuid4().hex[:8]}", title=title, company_name="Acme", description="x",
        workplace_type=kw.pop("workplace_type", "remote"), is_remote=kw.pop("is_remote", True),
        skills=list(skills), posted_at=posted, created_at=added, **kw,
    )


async def _deliver(mail) -> list[tuple[str, str]]:
    async with TestingSessionLocal() as db:
        await outbox.dispatch_due(db)
    sent = [(c.args[1], c.args[2]) for c in mail.send_email.call_args_list]
    mail.send_email.reset_mock()
    return sent


def _links(page: str) -> list[str]:
    return [html.unescape(h) for h in re.findall(r'href="([^"]+)"', page)]


@pytest.mark.asyncio
async def test_alert_from_search_to_email_and_back(client: AsyncClient, mail):
    reg = await client.post(
        "/api/v1/auth/register",
        json={"email": "journey@example.com", "password": "x", "full_name": "J", "role": "ENGINEER"},
    )
    me = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    saved = (
        await client.post(
            "/api/v1/jobs/saved-searches", headers=me,
            json={"name": "Go roles", "params": {"skills": ["Go"], "sort": "recent", "limit": 20}},
        )
    ).json()
    assert saved["params"] == {"skills": ["Go"], "is_remote": None}
    t0 = datetime.now(UTC) - timedelta(days=3)
    async with TestingSessionLocal() as db:
        row = await db.get(SavedJobSearch, uuid.UUID(saved["id"]))
        row.last_notified_at = t0
        db.add_all([
            _job("Old Go", posted=t0 - timedelta(days=2), added=t0 - timedelta(days=2)),
            _job("Go B", posted=t0 + timedelta(hours=2), added=t0 + timedelta(hours=2)),
            _job("Go C", posted=t0 + timedelta(hours=5), added=t0 + timedelta(hours=5)),
            # Imported after the last alert, but its board posted it before: still new here.
            _job("Go Imported", posted=t0 - timedelta(hours=1), added=t0 + timedelta(hours=3), source="remotive"),
            _job("Python only", posted=t0 + timedelta(hours=4), added=t0 + timedelta(hours=4), skills=("Python",)),
            _job("Go Closed", posted=t0 + timedelta(hours=4), added=t0 + timedelta(hours=4), is_active=False),
        ])  # fmt: skip
        await db.commit()
        ids = {j.title: j.id for j in (await db.scalars(select(JobPost))).all()}

    run1 = t0 + timedelta(days=1, minutes=1)
    async with TestingSessionLocal() as db:
        assert (await send_job_alerts(db, now=run1))["sent"] == 1
    [(subject, page)] = await _deliver(mail)
    assert subject == "3 new jobs for “Go roles”"
    order = list(re.findall(r">(Go [^<]+) at Acme</a>", page))
    assert order == ["Go C", "Go B", "Go Imported"]  # newest posting first, only new matches
    links = _links(page)
    job_links = [u for u in links if "/jobs/" in u]
    assert job_links == [f"{SITE}/jobs/{ids[t]}" for t in order]
    assert f"{SITE}/#jobs?skills=Go" in links
    # The links open signed out: the public job and the search's jobs.
    for url in job_links:
        assert (await client.get(f"/api/v1/jobs/{urlparse(url).path.rsplit('/', 1)[1]}")).status_code == 200
    assert (await client.get("/api/v1/jobs", params={"skills": "Go"})).status_code == 200

    # Nothing new: no email.
    async with TestingSessionLocal() as db:
        assert (await send_job_alerts(db, now=run1 + timedelta(days=1, minutes=1)))["sent"] == 0
    assert await _deliver(mail) == []

    # One more job: only that one, nothing from earlier runs.
    run3 = run1 + timedelta(days=2, minutes=2)
    async with TestingSessionLocal() as db:
        db.add(_job("Go D", posted=run3 - timedelta(hours=1), added=run3 - timedelta(hours=1)))
        await db.commit()
        assert (await send_job_alerts(db, now=run3))["sent"] == 1
    [(subject, page)] = await _deliver(mail)
    assert subject == "1 new job for “Go roles”"
    assert re.findall(r">(Go [^<]+) at Acme</a>", page) == ["Go D"]

    # Unsubscribe from the email, signed out: no more alert emails.
    unsub = next(u for u in _links(page) if "/notifications/unsubscribe" in u)
    path = urlparse(unsub)
    assert (await client.get(f"{path.path}?{path.query}")).status_code == 200
    assert (await client.post(f"{path.path}?{path.query}")).status_code == 200
    run4 = run3 + timedelta(days=1, minutes=1)
    async with TestingSessionLocal() as db:
        db.add(_job("Go E", posted=run4 - timedelta(hours=1), added=run4 - timedelta(hours=1)))
        await db.commit()
        await send_job_alerts(db, now=run4)
        queued = (await db.scalars(select(EmailOutbox).where(EmailOutbox.status == "PENDING"))).all()
    assert queued == []
    assert await _deliver(mail) == []


@pytest.mark.asyncio
async def test_a_search_for_hybrid_or_every_workplace_alerts_on_those_jobs(client: AsyncClient, mail):
    reg = await client.post(
        "/api/v1/auth/register",
        json={"email": "hybrid@example.com", "password": "x", "full_name": "H", "role": "ENGINEER"},
    )
    me = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    made = []
    for name, params in (("Hybrid Go", {"skills": ["Go"], "workplace": ["hybrid"]}),
                         ("All Go", {"skills": ["Go"], "sort": "all"})):  # fmt: skip
        made.append((await client.post("/api/v1/jobs/saved-searches", headers=me,
                                        json={"name": name, "params": params})).json())  # fmt: skip
    assert "is_remote" not in made[0]["params"]
    assert made[1]["params"] == {"skills": ["Go"], "sort": "all"}
    t0 = datetime.now(UTC) - timedelta(days=2)
    async with TestingSessionLocal() as db:
        for s in made:
            (await db.get(SavedJobSearch, uuid.UUID(s["id"]))).last_notified_at = t0
        db.add(_job("Go Hybrid", posted=t0 + timedelta(hours=1), added=t0 + timedelta(hours=1),
                    workplace_type="hybrid", is_remote=False))  # fmt: skip
        await db.commit()
        assert (await send_job_alerts(db, now=t0 + timedelta(days=1, minutes=1)))["sent"] == 2
    sent = await _deliver(mail)
    assert sorted(s for s, _ in sent) == ["1 new job for “All Go”", "1 new job for “Hybrid Go”"]
    links = [u for _, page in sent for u in _links(page) if "#jobs" in u]
    assert f"{SITE}/#jobs?skills=Go&workplace=hybrid" in links
    assert f"{SITE}/#jobs?skills=Go&sort=all" in links


@pytest.mark.asyncio
async def test_a_new_search_without_a_remote_filter_alerts_on_every_workplace(client: AsyncClient, mail):
    reg = await client.post(
        "/api/v1/auth/register",
        json={"email": "every@example.com", "password": "x", "full_name": "E", "role": "ENGINEER"},
    )
    me = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    made = []
    for name, params in (("Go anywhere", {"skills": ["Go"]}), ("Remote Go", {"skills": ["Go"], "is_remote": True})):
        made.append((await client.post("/api/v1/jobs/saved-searches", headers=me,
                                        json={"name": name, "params": params})).json())  # fmt: skip
    assert made[0]["params"] == {"skills": ["Go"], "is_remote": None}
    assert made[1]["params"] == {"skills": ["Go"], "is_remote": True}
    t0 = datetime.now(UTC) - timedelta(days=2)
    async with TestingSessionLocal() as db:
        for s in made:
            (await db.get(SavedJobSearch, uuid.UUID(s["id"]))).last_notified_at = t0
        db.add(_job("Go On-site", posted=t0 + timedelta(hours=1), added=t0 + timedelta(hours=1),
                    workplace_type="onsite", is_remote=False))  # fmt: skip
        await db.commit()
        assert (await send_job_alerts(db, now=t0 + timedelta(days=1, minutes=1)))["sent"] == 1
    sent = await _deliver(mail)
    assert [s for s, _ in sent] == ["1 new job for “Go anywhere”"]
