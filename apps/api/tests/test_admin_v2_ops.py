"""Import resilience, grouped Slack alerts and deploy status."""

import uuid

import httpx
import pytest
from auth_support import token_for
from conftest import TestingSessionLocal

from app.core.config import settings
from app.domains.auth.models import User, UserRole
from app.domains.jobs.aggregators.base import fetch_reason, get_with_retry
from app.domains.jobs.aggregators.government import JobTechAggregator
from app.domains.jobs.aggregators.public_boards import HimalayasAggregator
from app.domains.slack import commands
from app.services import slack


@pytest.fixture(autouse=True)
def _reset():
    slack.reset()
    yield
    slack.reset()


def test_fetch_reason_names_status_and_field():
    from pydantic import ValidationError

    from app.domains.jobs.schemas import JobPostCreate

    req = httpx.Request("GET", "https://example.com/x?key=secret")
    err = httpx.HTTPStatusError("boom", request=req, response=httpx.Response(429, request=req))
    assert fetch_reason(err) == "HTTPStatusError 429"
    with pytest.raises(ValidationError) as info:
        JobPostCreate(title="x", description="d")
    assert fetch_reason(info.value).startswith("ValidationError (title:")
    assert fetch_reason(httpx.RemoteProtocolError("x")) == "RemoteProtocolError"


@pytest.mark.asyncio
async def test_get_with_retry_recovers_from_429_and_dropped_connection():
    calls = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        calls["n"] += 1
        if calls["n"] == 1:
            return httpx.Response(429, headers={"retry-after": "0"})
        if calls["n"] == 2:
            raise httpx.RemoteProtocolError("server disconnected")
        return httpx.Response(200, json={"ok": True})

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as c:
        r = await get_with_retry(c, "https://example.com/", base_delay=0)
    assert r.json() == {"ok": True}
    assert calls["n"] == 3


@pytest.mark.asyncio
async def test_get_with_retry_gives_up_with_status():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(503)

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as c:
        with pytest.raises(httpx.HTTPStatusError):
            await get_with_retry(c, "https://example.com/", base_delay=0)


def test_one_invalid_posting_is_skipped_not_fatal():
    agg = HimalayasAggregator()
    bad = agg._job(ext_id="1", title="A", company="c", url=None, description="", location="")
    assert bad is None
    assert agg.invalid == 1
    ok = agg._job(ext_id="2", title="Engineer", company="c", url=None, description="", location="")
    assert ok is not None


@pytest.mark.asyncio
async def test_jobtech_keeps_partial_sweep_on_dropped_connection(monkeypatch):
    calls = {"n": 0}
    hit = {"id": "1", "headline": "Backend developer", "employer": {"name": "Acme"}}

    def handler(request: httpx.Request) -> httpx.Response:
        calls["n"] += 1
        if calls["n"] == 1:
            return httpx.Response(200, json={"hits": [hit], "total": {"value": 1}})
        raise httpx.RemoteProtocolError("server disconnected")

    real = httpx.AsyncClient

    def client(**kw):
        kw.pop("transport", None)
        return real(transport=httpx.MockTransport(handler), **kw)

    async def no_sleep(_):
        return None

    monkeypatch.setattr("app.domains.jobs.aggregators.government.httpx.AsyncClient", client)
    monkeypatch.setattr("asyncio.sleep", no_sleep)
    agg = JobTechAggregator()
    jobs = await agg.fetch_jobs(limit=500)
    assert len(jobs) == 1
    assert agg.partial_error == "RemoteProtocolError"
    assert agg.next_cursor
    assert agg.next_cursor.get("windows")


@pytest.mark.asyncio
async def test_claim_groups_per_key():
    assert await slack.claim("import-fail:JOBTECH:2026112307") is True
    assert await slack.claim("import-fail:JOBTECH:2026112307") is False
    assert await slack.claim("import-fail:HIMALAYAS:2026112307") is True


@pytest.mark.asyncio
async def test_import_failure_alert_posts_once_per_hour_with_reason(monkeypatch):
    from app.worker import tasks

    sent: list[dict] = []

    async def fake_post(channel, text, **kw):
        sent.append({"channel": channel, "text": text, **kw})
        return True

    monkeypatch.setattr(slack, "post", fake_post)

    class Run:
        id = uuid.uuid4()
        status = "RETRYING"
        attempts = 1
        max_attempts = 5
        error = "SourceFetchError: HTTPStatusError 429"

    class Db:
        async def scalar(self, _stmt):
            return 3

    for _ in range(4):
        await tasks._import_failure_alert(Db(), "HIMALAYAS", Run())
    assert len(sent) == 1
    assert sent[0]["channel"] == "job_imports"
    assert "HTTPStatusError 429" in sent[0]["text"]
    assert sent[0]["fields"]["failures (last hour)"] == 3
    ids = [e["action_id"] for e in sent[0]["actions"][0]["elements"]]
    assert len(ids) == len(set(ids))


async def _user(role: UserRole) -> User:
    async with TestingSessionLocal() as db:
        user = User(
            id=uuid.uuid4(),
            auth_subject=str(uuid.uuid4()),
            email=f"{uuid.uuid4().hex[:8]}@example.com",
            full_name="Staff Test",
            role=role,
            is_active=True,
        )
        db.add(user)
        await db.commit()
        return user


@pytest.mark.asyncio
async def test_deploy_status_endpoint(client, monkeypatch):
    from app.domains.admin import router as admin_router

    monkeypatch.setattr(admin_router, "DEPLOY_PROBES", ())
    admin = await _user(UserRole.ADMIN)
    res = await client.get(
        "/api/v1/admin/deploy/status", headers={"Authorization": f"Bearer {token_for(admin)}"}
    )
    assert res.status_code == 200
    body = res.json()
    names = {c["name"] for c in body["containers"]}
    assert {"api", "postgres", "redis", "worker", "scheduler"} <= names
    assert body["containers"][0]["git_sha"] == settings.GIT_SHA


@pytest.mark.asyncio
async def test_deploy_status_needs_staff(client):
    member = await _user(UserRole.ENGINEER)
    res = await client.get(
        "/api/v1/admin/deploy/status", headers={"Authorization": f"Bearer {token_for(member)}"}
    )
    assert res.status_code == 403


def test_deploy_status_is_read_only():
    cmd, _ = commands.parse("deploy status")
    assert cmd is not None
    assert not cmd.confirm


@pytest.mark.asyncio
async def test_dashboard_kpis(client):
    admin = await _user(UserRole.ADMIN)
    res = await client.get(
        "/api/v1/admin/kpis", headers={"Authorization": f"Bearer {token_for(admin)}"}
    )
    assert res.status_code == 200
    body = res.json()
    for key in (
        "users",
        "signups_24h",
        "jobs_live",
        "imports_ok_24h",
        "imports_failed_24h",
        "revenue_30d_cents",
        "subscriptions_active",
        "posts",
        "ai_tokens_24h",
    ):
        assert key in body
    assert body["users"] >= 1
