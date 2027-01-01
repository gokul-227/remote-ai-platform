"""F086: failed sign-ins, staff sign-ins and denied staff access are security events."""

import uuid

import pytest
from conftest import TestingSessionLocal
from httpx import AsyncClient
from sqlalchemy import select
from test_staff_roles import _admin
from test_workos_auth import workos  # noqa: F401

from app.domains.admin.models import AuditEvent
from app.domains.auth import workos_client

pytestmark = pytest.mark.asyncio


async def _events(action: str) -> list[AuditEvent]:
    async with TestingSessionLocal() as db:
        return list((await db.scalars(select(AuditEvent).where(AuditEvent.action == action))).all())


async def _member() -> dict[str, str]:
    from auth_support import token_for

    from app.domains.auth.models import User, UserRole

    async with TestingSessionLocal() as db:
        user = User(email=f"m-{uuid.uuid4().hex[:6]}@example.com", full_name="M", role=UserRole.ENGINEER)
        db.add(user)
        await db.commit()
        return {"Authorization": f"Bearer {token_for(user)}"}


async def test_wrong_email_code_is_recorded_without_the_address(client: AsyncClient, workos, monkeypatch):  # noqa: F811
    async def refuse(email: str, code: str):
        raise workos_client.WorkOSError(400, "invalid_grant")

    monkeypatch.setattr(workos_client, "verify_magic_auth_code", refuse)
    res = await client.post(
        "/api/v1/auth/workos/magic-auth/verify", json={"email": "victim@example.com", "code": "111111"}
    )
    assert res.status_code == 400
    (event,) = await _events("auth.sign_in_failed")
    assert event.payload == {"method": "email_code", "reason": "wrong_or_expired_code"}
    assert "victim" not in str(event.payload)
    # Repeats from the same client within a minute are grouped.
    await client.post("/api/v1/auth/workos/magic-auth/verify", json={"email": "victim@example.com", "code": "222222"})
    assert len(await _events("auth.sign_in_failed")) == 1


async def test_incomplete_oauth_sign_in_is_recorded(client: AsyncClient, workos, monkeypatch):  # noqa: F811
    async def refuse(code: str, verifier: str | None = None):
        raise workos_client.WorkOSError(400, "invalid_grant")

    monkeypatch.setattr(workos_client, "exchange_code", refuse)
    assert (await client.post("/api/v1/auth/workos/callback", json={"code": "badcode123"})).status_code == 400
    (event,) = await _events("auth.sign_in_failed")
    assert event.payload["method"] == "oauth"


async def test_provider_outage_is_not_a_failed_sign_in(client: AsyncClient, workos, monkeypatch):  # noqa: F811
    async def down(email: str, code: str):
        raise workos_client.WorkOSError(503, "unavailable")

    monkeypatch.setattr(workos_client, "verify_magic_auth_code", down)
    res = await client.post("/api/v1/auth/workos/magic-auth/verify", json={"email": "a@example.com", "code": "123456"})
    assert res.status_code == 503
    assert await _events("auth.sign_in_failed") == []


async def test_member_on_a_staff_endpoint_is_recorded(client: AsyncClient):
    member = await _member()
    assert (await client.get("/api/v1/admin/stats", headers=member)).status_code == 403
    (event,) = await _events("auth.staff_access_denied")
    assert event.payload["reason"] == "not_staff"
    assert event.payload["path"] == "/api/v1/admin/stats"
    assert event.actor_id is not None


async def test_staff_outside_their_role_is_recorded(client: AsyncClient):
    moderator, moderator_id = await _admin(["moderator"])
    assert (await client.get("/api/v1/admin/users", headers=moderator)).status_code == 403
    denied = await _events("auth.staff_access_denied")
    assert [e.actor_id for e in denied] == [moderator_id]
    assert denied[0].payload["reason"] == "role_does_not_cover_area"


async def test_staff_sign_in_is_recorded_once_per_session(client: AsyncClient):
    staff, staff_id = await _admin()
    for _ in range(3):
        assert (await client.get("/api/v1/admin/stats", headers=staff)).status_code == 200
    signins = [e for e in await _events("auth.staff_sign_in") if e.actor_id == staff_id]
    assert len(signins) == 1
    assert signins[0].actor_role == "ADMIN"
    # Members' sign-ins are not staff sign-ins.
    member = await _member()
    await client.get("/api/v1/auth/me", headers=member)
    assert all(e.actor_id == staff_id for e in await _events("auth.staff_sign_in"))


async def test_security_screen_lists_them(client: AsyncClient):
    member = await _member()
    await client.get("/api/v1/admin/stats", headers=member)
    staff, _ = await _admin()
    # The console's Security events screen: action_prefix=auth.,admin.user.,admin.bootstrap
    res = await client.get(
        "/api/v1/admin/audit-events",
        headers=staff,
        params={"limit": 50, "action_prefix": "auth.,admin.user.,admin.bootstrap"},
    )
    assert res.status_code == 200, res.text
    rows = res.json()
    items = rows["items"] if isinstance(rows, dict) else rows
    actions = {r["action"] for r in items}
    assert {"auth.staff_access_denied", "auth.staff_sign_in"} <= actions
