"""Customer Slack app (app/domains/slack_connect) with Slack fully mocked.

OAuth state (one-time, bound to member and organisation, expiry), least-privilege
scopes, encrypted token storage, request signatures with a replay window, event
dedup, uninstall handling, disconnect, tenant isolation, admin view, audit log and
the three kinds of messages (run completion, approvals, team activity)."""

import json
import time
import uuid
from datetime import UTC, datetime, timedelta
from urllib.parse import parse_qs, urlparse

import httpx
import pytest
from auth_support import token_for
from conftest import TestingSessionLocal
from httpx import AsyncClient
from sqlalchemy import select

from app.core.audit import record_audit_event
from app.core.config import settings
from app.domains.admin.models import AuditEvent
from app.domains.auth.models import User, UserRole
from app.domains.companies.models import CompanyProfile, OrganisationMember
from app.domains.slack_connect import crypto, service
from app.domains.slack_connect.models import SlackConnection, SlackEventReceipt, SlackOAuthState

HOOK = "https://hooks.slack.com/services/T1/B1/secretpart"
TOKEN = "xoxb-connect-secret"


@pytest.fixture(autouse=True)
def env(monkeypatch):
    monkeypatch.setattr(settings, "SLACK_CONNECT_ENABLED", True)
    monkeypatch.setattr(settings, "SLACK_CONNECT_CLIENT_ID", "111.222")
    monkeypatch.setattr(settings, "SLACK_CONNECT_CLIENT_SECRET", "client-secret")
    monkeypatch.setattr(settings, "SLACK_CONNECT_SIGNING_SECRET", "connect-signing")
    monkeypatch.setattr(settings, "SLACK_CONNECT_ENCRYPTION_KEY", "k" * 40)
    monkeypatch.setattr(settings, "APP_URL", "https://app.example.test")
    monkeypatch.setattr(service, "session_factory", lambda: TestingSessionLocal)


@pytest.fixture
def slack_api(monkeypatch):
    """Fake Slack: oauth.v2.access, auth.revoke and the webhook. Records every call."""
    calls: list[tuple[str, httpx.Request]] = []
    state = {"access": None, "hook_status": 200, "hook_body": "ok"}

    def handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        calls.append((url, request))
        if url == service.ACCESS_URL:
            return httpx.Response(200, json=state["access"] or access_ok())
        if url == service.REVOKE_URL:
            return httpx.Response(200, json={"ok": True, "revoked": True})
        if url.startswith(service.WEBHOOK_PREFIX):
            return httpx.Response(state["hook_status"], text=state["hook_body"])
        return httpx.Response(404)

    monkeypatch.setattr(service, "_transport", httpx.MockTransport(handler))
    monkeypatch.setattr(service.asyncio, "sleep", _no_sleep)
    return calls, state


async def _no_sleep(_: float) -> None:
    return None


def access_ok(**over) -> dict:
    data = {
        "ok": True,
        "access_token": TOKEN,
        "scope": "incoming-webhook",
        "team": {"id": "T1", "name": "Acme"},
        "incoming_webhook": {"channel": "#hiring", "channel_id": "C9", "url": HOOK},
    }
    data.update(over)
    return data


async def user(role=UserRole.COMPANY) -> User:
    async with TestingSessionLocal() as db:
        u = User(
            email=f"{uuid.uuid4().hex[:8]}@example.com",
            full_name="Member",
            role=role,
            is_active=True,
            auth_subject=str(uuid.uuid4()),
        )
        db.add(u)
        await db.commit()
        await db.refresh(u)
        return u


async def company(owner: User, name: str = "Acme Ltd") -> CompanyProfile:
    async with TestingSessionLocal() as db:
        c = CompanyProfile(user_id=owner.id, name=name)
        db.add(c)
        await db.commit()
        await db.refresh(c)
        return c


async def member(c: CompanyProfile, u: User, role: str) -> None:
    async with TestingSessionLocal() as db:
        db.add(OrganisationMember(company_id=c.id, user_id=u.id, role=role, status="active"))
        await db.commit()


def h(u: User) -> dict[str, str]:
    return {"Authorization": f"Bearer {token_for(u)}"}


async def connect(client: AsyncClient, owner: User, c: CompanyProfile) -> dict:
    res = await client.post(f"/api/v1/slack-connect/organisations/{c.id}/install", headers=h(owner))
    assert res.status_code == 200, res.text
    q = parse_qs(urlparse(res.json()["authorize_url"]).query)
    res = await client.post(
        "/api/v1/slack-connect/complete",
        json={"code": "c0de", "state": q["state"][0]},
        headers=h(owner),
    )
    return res.json()


def signed(body: bytes, ts: int | None = None) -> dict[str, str]:
    stamp = str(ts or int(time.time()))
    return {
        "X-Slack-Request-Timestamp": stamp,
        "X-Slack-Signature": service.sign(stamp, body),
        "Content-Type": "application/json",
    }


async def conn_of(c: CompanyProfile) -> SlackConnection | None:
    async with TestingSessionLocal() as db:
        return await db.scalar(select(SlackConnection).where(SlackConnection.company_id == c.id))


# ── OAuth ──────────────────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_install_requests_only_incoming_webhook_and_stores_hashed_state(client, slack_api):
    owner = await user()
    c = await company(owner)
    res = await client.post(f"/api/v1/slack-connect/organisations/{c.id}/install", headers=h(owner))
    url = urlparse(res.json()["authorize_url"])
    q = parse_qs(url.query)
    assert f"{url.scheme}://{url.netloc}{url.path}" == service.AUTHORIZE_URL
    assert q["scope"] == ["incoming-webhook"]
    assert "user_scope" not in q or q["user_scope"] == [""]
    assert q["redirect_uri"] == ["http://testserver/api/v1/slack-connect/callback"]
    async with TestingSessionLocal() as db:
        rows = (await db.execute(select(SlackOAuthState))).scalars().all()
    assert len(rows) == 1
    assert rows[0].state_hash != q["state"][0]
    assert len(rows[0].state_hash) == 64


@pytest.mark.asyncio
async def test_full_connect_encrypts_secrets_and_audits(client, slack_api):
    calls, _ = slack_api
    owner = await user()
    c = await company(owner)
    assert (await connect(client, owner, c)) == {"result": "connected", "company_id": str(c.id)}
    exchange = [r for u, r in calls if u == service.ACCESS_URL][0]
    assert exchange.headers["authorization"].startswith("Basic ")  # client secret not in the body
    assert b"client_secret" not in exchange.content
    conn = await conn_of(c)
    assert conn.status == "active"
    assert TOKEN not in (conn.token_encrypted or "")
    assert HOOK not in (conn.webhook_encrypted or "")
    assert crypto.decrypt(conn.token_encrypted) == TOKEN
    assert crypto.decrypt(conn.webhook_encrypted) == HOOK
    status = (
        await client.get(f"/api/v1/slack-connect/organisations/{c.id}", headers=h(owner))
    ).json()
    assert status["connected"] is True
    assert status["channel_name"] == "#hiring"
    assert status["scopes"] == ["incoming-webhook"]
    assert TOKEN not in json.dumps(status)
    assert HOOK not in json.dumps(status)
    async with TestingSessionLocal() as db:
        audit = (
            await db.execute(
                select(AuditEvent).where(AuditEvent.action == "slack_connect.connected")
            )
        ).scalar_one()
    assert audit.resource_id == str(c.id)
    assert TOKEN not in json.dumps(audit.payload)


@pytest.mark.asyncio
async def test_state_is_single_use_bound_to_member_and_expires(client, slack_api):
    owner = await user()
    other = await user()
    c = await company(owner)
    res = await client.post(f"/api/v1/slack-connect/organisations/{c.id}/install", headers=h(owner))
    state = parse_qs(urlparse(res.json()["authorize_url"]).query)["state"][0]
    # Another member cannot redeem it (login CSRF / account mix-up) and does not burn it.
    res = await client.post(
        "/api/v1/slack-connect/complete", json={"code": "x", "state": state}, headers=h(other)
    )
    assert res.json()["result"] == "expired"
    res = await client.post(
        "/api/v1/slack-connect/complete", json={"code": "x", "state": state}, headers=h(owner)
    )
    assert res.json()["result"] == "connected"
    res = await client.post(
        "/api/v1/slack-connect/complete", json={"code": "x", "state": state}, headers=h(owner)
    )
    assert res.json()["result"] == "expired"  # used up
    # Expired state.
    res = await client.post(f"/api/v1/slack-connect/organisations/{c.id}/install", headers=h(owner))
    state = parse_qs(urlparse(res.json()["authorize_url"]).query)["state"][0]
    async with TestingSessionLocal() as db:
        row = (await db.execute(select(SlackOAuthState))).scalar_one()
        row.expires_at = datetime.now(UTC) - timedelta(seconds=1)
        await db.commit()
    res = await client.post(
        "/api/v1/slack-connect/complete", json={"code": "x", "state": state}, headers=h(owner)
    )
    assert res.json()["result"] == "expired"


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "bad",
    [
        {"ok": False, "error": "invalid_code"},
        access_ok(scope="incoming-webhook,channels:history"),
        access_ok(
            incoming_webhook={"channel": "#x", "channel_id": "C1", "url": "https://evil.test/hook"}
        ),
        access_ok(access_token=""),
    ],
)
async def test_unexpected_exchange_connects_nothing(client, slack_api, bad):
    _, state = slack_api
    state["access"] = bad
    owner = await user()
    c = await company(owner)
    assert (await connect(client, owner, c))["result"] == "failed"
    left = await conn_of(c)  # PostgreSQL cascades the row; SQLite keeps it, without secrets
    assert left is None or (left.token_encrypted is None and left.webhook_encrypted is None)


@pytest.mark.asyncio
async def test_callback_keeps_code_out_of_query_and_connects_nothing(client, slack_api):
    res = await client.get(
        "/api/v1/slack-connect/callback?code=abc&state=def", follow_redirects=False
    )
    assert res.status_code == 307
    loc = res.headers["location"]
    assert loc.startswith("https://app.example.test/#organisation?slack=confirm&")
    assert "?code" not in loc.split("#")[0]
    res = await client.get(
        "/api/v1/slack-connect/callback?error=access_denied&state=x", follow_redirects=False
    )
    assert res.headers["location"].endswith("slack=cancelled")
    async with TestingSessionLocal() as db:
        assert (await db.execute(select(SlackConnection))).first() is None


@pytest.mark.asyncio
async def test_not_configured_answers_503(client, slack_api, monkeypatch):
    owner = await user()
    c = await company(owner)
    monkeypatch.setattr(settings, "SLACK_CONNECT_ENABLED", False)
    res = await client.post(f"/api/v1/slack-connect/organisations/{c.id}/install", headers=h(owner))
    assert res.status_code == 503
    res = await client.get(f"/api/v1/slack-connect/organisations/{c.id}", headers=h(owner))
    assert res.json() == {**res.json(), "configured": False, "connected": False}


# ── tenant isolation and roles ─────────────────────────────────────────────


@pytest.mark.asyncio
async def test_only_owner_or_admin_of_that_organisation(client, slack_api):
    owner = await user()
    c = await company(owner)
    other_owner = await user()
    other = await company(other_owner, "Other Org")
    admin = await user()
    recruiter = await user()
    await member(c, admin, "admin")
    await member(c, recruiter, "recruiter")
    assert (await connect(client, owner, c))["result"] == "connected"
    url = f"/api/v1/slack-connect/organisations/{c.id}"
    assert (await client.get(url, headers=h(admin))).status_code == 200
    assert (await client.get(url, headers=h(recruiter))).status_code == 403
    assert (await client.get(url, headers=h(other_owner))).status_code == 404
    assert (await client.delete(url, headers=h(other_owner))).status_code == 404
    assert (
        await client.patch(url, json={"approvals": False}, headers=h(other_owner))
    ).status_code == 404
    res = await client.post(f"{url}/install", headers=h(recruiter))
    assert res.status_code == 403
    # A state started for one organisation can only connect that organisation.
    res = await client.post(
        f"/api/v1/slack-connect/organisations/{other.id}/install", headers=h(other_owner)
    )
    state = parse_qs(urlparse(res.json()["authorize_url"]).query)["state"][0]
    await client.post(
        "/api/v1/slack-connect/complete", json={"code": "x", "state": state}, headers=h(other_owner)
    )
    a, b = await conn_of(c), await conn_of(other)
    assert a.id != b.id
    assert a.installed_by_id == owner.id
    assert b.installed_by_id == other_owner.id


@pytest.mark.asyncio
async def test_member_demoted_before_completing_connects_nothing(client, slack_api):
    owner = await user()
    c = await company(owner)
    admin = await user()
    await member(c, admin, "admin")
    res = await client.post(f"/api/v1/slack-connect/organisations/{c.id}/install", headers=h(admin))
    state = parse_qs(urlparse(res.json()["authorize_url"]).query)["state"][0]
    async with TestingSessionLocal() as db:
        row = await db.scalar(
            select(OrganisationMember).where(OrganisationMember.user_id == admin.id)
        )
        row.role = "member"
        await db.commit()
    res = await client.post(
        "/api/v1/slack-connect/complete", json={"code": "x", "state": state}, headers=h(admin)
    )
    assert res.json()["result"] == "expired"
    left = await conn_of(c)  # PostgreSQL cascades the row; SQLite keeps it, without secrets
    assert left is None or (left.token_encrypted is None and left.webhook_encrypted is None)


# ── delivery ───────────────────────────────────────────────────────────────


def hook_posts(calls) -> list[dict]:
    return [json.loads(r.content) for u, r in calls if u.startswith(service.WEBHOOK_PREFIX)]


@pytest.mark.asyncio
async def test_team_activity_and_toggles(client, slack_api):
    calls, _ = slack_api
    owner = await user()
    c = await company(owner)
    await connect(client, owner, c)
    async with TestingSessionLocal() as db:
        await record_audit_event(
            db,
            "team.accepted",
            "organisation_team",
            str(c.id),
            owner.id,
            "COMPANY",
            {"actor_name": "Jane Secret", "member_name": "John Private"},
        )
        await db.commit()
    await service.drain()
    posts = hook_posts(calls)
    assert len(posts) == 1
    assert "joined the team" in posts[0]["text"]
    assert "Jane" not in json.dumps(posts[0])
    assert "John" not in json.dumps(posts[0])
    assert posts[0]["blocks"][1]["elements"][0]["url"].startswith("https://app.example.test/#")
    # Switched off: nothing.
    res = await client.patch(
        f"/api/v1/slack-connect/organisations/{c.id}",
        json={"team_activity": False},
        headers=h(owner),
    )
    assert res.json()["kinds"] == {"run_completed": True, "approvals": True, "team_activity": False}
    async with TestingSessionLocal() as db:
        await record_audit_event(
            db, "team.left", "organisation_team", str(c.id), owner.id, "COMPANY", {}
        )
        await db.commit()
    await service.drain()
    assert len(hook_posts(calls)) == 1
    conn = await conn_of(c)
    assert conn.last_delivery_at is not None


@pytest.mark.asyncio
async def test_other_organisations_events_never_reach_this_channel(client, slack_api):
    calls, _ = slack_api
    owner = await user()
    c = await company(owner)
    await connect(client, owner, c)
    stranger = await company(await user(), "Stranger")
    async with TestingSessionLocal() as db:
        await record_audit_event(
            db, "team.accepted", "organisation_team", str(stranger.id), None, None, {}
        )
        await db.commit()
    service.on_bulk_import(stranger.id, 3, 0, True)
    await service.drain()
    assert hook_posts(calls) == []


@pytest.mark.asyncio
async def test_approvals_and_run_completion_from_projects_and_bulk_upload(client, slack_api):
    from app.domains.projects.models import Project
    from app.domains.projects.router import record_activity

    calls, _ = slack_api
    owner = await user()
    c = await company(owner)
    await connect(client, owner, c)
    async with TestingSessionLocal() as db:
        p = Project(company_id=c.id, title="Website rebuild", description="private brief text")
        db.add(p)
        await db.flush()
        await record_activity(db, p.id, owner.id, "WORK_SUBMITTED", {"summary": "secret summary"})
        await record_activity(db, p.id, owner.id, "TASK_CREATED", {})
        await record_activity(db, p.id, owner.id, "AI_PLAN_GENERATED", {})
        await db.commit()
    service.on_bulk_import(c.id, 4, 1, True)
    await service.drain()
    texts = [m["text"] for m in hook_posts(calls)]
    assert len(texts) == 3
    assert any("waiting for your approval" in t and "Website rebuild" in t for t in texts)
    assert any("AI project plan finished" in t for t in texts)
    assert any("4 published, 1 with errors" in t for t in texts)
    assert not any("secret" in t or "private brief" in t for t in texts)


@pytest.mark.asyncio
async def test_mentions_are_escaped(slack_api):
    msg = service.message("approvals", "<!channel> hi", "projects/1", "<@U1>")
    assert "<!channel>" not in msg["blocks"][0]["text"]["text"]
    assert "&lt;!channel&gt;" in msg["blocks"][0]["text"]["text"]


@pytest.mark.asyncio
async def test_delivery_retries_transient_and_revokes_dead_webhook(client, slack_api, monkeypatch):
    calls, state = slack_api
    owner = await user()
    c = await company(owner)
    await connect(client, owner, c)
    state["hook_status"], state["hook_body"] = 500, "server_error"
    assert not await service.deliver(c.id, "approvals", service.message("approvals", "x", "p", "y"))
    assert len(hook_posts(calls)) == 3
    assert (await conn_of(c)).last_error == "server_error"
    state["hook_status"], state["hook_body"] = 404, "channel_not_found"
    assert not await service.deliver(c.id, "approvals", service.message("approvals", "x", "p", "y"))
    conn = await conn_of(c)
    assert conn.status == "revoked"
    assert conn.webhook_encrypted is None
    assert conn.token_encrypted is None


@pytest.mark.asyncio
@pytest.mark.parametrize(("flag", "value"), [("SLACK_OPS_ENABLED", False), ("SLACK_DRY_RUN", True)])
async def test_kill_switch_and_dry_run(client, slack_api, monkeypatch, flag, value):
    calls, _ = slack_api
    owner = await user()
    c = await company(owner)
    await connect(client, owner, c)
    monkeypatch.setattr(settings, flag, value)
    assert not await service.deliver(c.id, "approvals", service.message("approvals", "x", "p", "y"))
    assert hook_posts(calls) == []


# ── disconnect and Slack events ────────────────────────────────────────────


@pytest.mark.asyncio
async def test_disconnect_revokes_token_and_forgets_secrets(client, slack_api):
    calls, _ = slack_api
    owner = await user()
    c = await company(owner)
    await connect(client, owner, c)
    res = await client.delete(f"/api/v1/slack-connect/organisations/{c.id}", headers=h(owner))
    assert res.status_code == 200
    assert res.json()["connected"] is False
    revoke = [r for u, r in calls if u == service.REVOKE_URL]
    assert len(revoke) == 1
    assert revoke[0].headers["authorization"] == f"Bearer {TOKEN}"
    conn = await conn_of(c)
    assert conn.token_encrypted is None
    assert conn.webhook_encrypted is None
    assert not await service.deliver(c.id, "approvals", service.message("approvals", "x", "p", "y"))
    async with TestingSessionLocal() as db:
        assert (
            await db.execute(
                select(AuditEvent).where(AuditEvent.action == "slack_connect.disconnected")
            )
        ).scalar_one()
    # Reconnecting works and is active again.
    assert (await connect(client, owner, c))["result"] == "connected"
    assert (await conn_of(c)).status == "active"


@pytest.mark.asyncio
async def test_events_signature_replay_window_and_challenge(client, slack_api):
    body = json.dumps({"type": "url_verification", "challenge": "abc"}).encode()
    res = await client.post("/api/v1/slack-connect/events", content=body, headers=signed(body))
    assert res.json() == {"challenge": "abc"}
    old = signed(body, int(time.time()) - settings.SLACK_CONNECT_REPLAY_SECONDS - 5)
    assert (
        await client.post("/api/v1/slack-connect/events", content=body, headers=old)
    ).status_code == 401
    bad = {**signed(body), "X-Slack-Signature": "v0=" + "0" * 64}
    assert (
        await client.post("/api/v1/slack-connect/events", content=body, headers=bad)
    ).status_code == 401
    tampered = signed(body)
    res = await client.post("/api/v1/slack-connect/events", content=body + b" ", headers=tampered)
    assert res.status_code == 401
    # The staff app's signing secret does not open the customer endpoint.
    assert not service.verify(body, str(int(time.time())), "v0=" + "1" * 64)


@pytest.mark.asyncio
async def test_uninstall_event_revokes_that_team_once(client, slack_api):
    owner = await user()
    c = await company(owner)
    await connect(client, owner, c)
    owner2 = await user()
    c2 = await company(owner2, "Second")
    _, state = slack_api
    state["access"] = access_ok(team={"id": "T2", "name": "Other"})
    await connect(client, owner2, c2)
    event = {
        "type": "event_callback",
        "team_id": "T1",
        "api_app_id": "A1",
        "event_id": "Ev123",
        "event": {"type": "app_uninstalled"},
    }
    body = json.dumps(event).encode()
    res = await client.post("/api/v1/slack-connect/events", content=body, headers=signed(body))
    assert res.json()["result"] == "revoked:1"
    res = await client.post("/api/v1/slack-connect/events", content=body, headers=signed(body))
    assert res.json()["result"] == "duplicate"
    assert (await conn_of(c)).status == "revoked"
    assert (await conn_of(c2)).status == "active"  # another workspace is untouched
    async with TestingSessionLocal() as db:
        assert await db.get(SlackEventReceipt, "Ev123") is not None


# ── staff view ─────────────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_admin_sees_connections_without_secrets(client, slack_api, auth_headers):
    owner = await user()
    c = await company(owner)
    await connect(client, owner, c)
    staff = await user(UserRole.ADMIN)
    res = await client.get("/api/v1/admin/slack-connections", headers=h(staff))
    assert res.status_code == 200
    rows = res.json()
    assert rows[0]["company_name"] == "Acme Ltd"
    assert rows[0]["status"] == "active"
    assert TOKEN not in res.text
    assert HOOK not in res.text
    assert (
        await client.get("/api/v1/admin/slack-connections", headers=h(owner))
    ).status_code == 403


@pytest.mark.asyncio
async def test_deleting_the_owner_account_revokes_the_slack_token(client, slack_api):
    """RAP-SL-04: the organisation profile cascades with its owner's account; the token is revoked at Slack first."""
    calls, _ = slack_api
    owner = await user()
    c = await company(owner)
    await connect(client, owner, c)
    res = await client.request(
        "DELETE", "/api/v1/auth/me", json={"confirm": "DELETE"}, headers=h(owner)
    )
    assert res.status_code in (200, 204), res.text
    revoke = [r for u, r in calls if u == service.REVOKE_URL]
    assert len(revoke) == 1
    assert revoke[0].headers["authorization"] == f"Bearer {TOKEN}"
    left = await conn_of(c)  # PostgreSQL cascades the row; SQLite keeps it, without secrets
    assert left is None or (left.token_encrypted is None and left.webhook_encrypted is None)
