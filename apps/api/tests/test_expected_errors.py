"""F097: expected errors keep their quiet handling; unexpected ones are logged with a traceback (so
they reach error tracking) while members see the same, or a clearer, answer."""

from unittest.mock import MagicMock

import httpx
import pytest
from httpx import AsyncClient
from sqlalchemy.exc import OperationalError

from app.domains.auth import dependencies, workos_client
from app.domains.auth import service as auth_service
from app.domains.auth.supabase_auth import SupabaseIdentity
from app.domains.jobs import board_discovery


async def _token(client: AsyncClient, email: str) -> str:
    reg = await client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "SecurePassword123!", "full_name": "E", "role": "engineer"},
    )
    return reg.json()["access_token"]


@pytest.mark.asyncio
async def test_a_database_fault_during_sign_in_is_503_not_a_sign_out(client: AsyncClient, monkeypatch):
    token = await _token(client, "db-fault@example.com")

    async def down(self, payload):
        raise OperationalError("SELECT 1", {}, Exception("connection refused"))

    log = MagicMock()
    monkeypatch.setattr(dependencies, "logger", log)
    monkeypatch.setattr(auth_service.AuthService, "get_or_create_user", down)
    res = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert res.status_code == 503
    assert "temporarily unavailable" in res.text
    assert "connection refused" not in res.text
    log.exception.assert_called_once()


@pytest.mark.asyncio
async def test_an_unexpected_sign_in_fault_is_logged_and_still_401(client: AsyncClient, monkeypatch):
    token = await _token(client, "bug@example.com")

    async def bug(self, payload):
        raise RuntimeError("secret detail")

    log = MagicMock()
    monkeypatch.setattr(dependencies, "logger", log)
    monkeypatch.setattr(auth_service.AuthService, "get_or_create_user", bug)
    res = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert res.status_code == 401
    assert "secret detail" not in res.text
    log.exception.assert_called_once()
    assert "secret detail" not in str(log.exception.call_args)  # no message text in the log fields


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("error", "tracked"),
    [(workos_client.WorkOSError(500), False), (httpx.ConnectError("x"), False), (RuntimeError("bug"), True)],
)
async def test_workos_lookup_failures_are_503_and_only_bugs_are_tracked(monkeypatch, error, tracked):
    from fastapi import HTTPException

    async def fail(_user_id):
        raise error

    log = MagicMock()
    monkeypatch.setattr(auth_service, "logger", log)
    monkeypatch.setattr(workos_client, "is_configured", lambda: True)
    monkeypatch.setattr(workos_client, "get_user", fail)
    identity = SupabaseIdentity(user_id="user_01ABC", email=None, email_verified=False, provider="workos")
    with pytest.raises(HTTPException) as caught:
        await auth_service._workos_verified_identity(identity)
    assert caught.value.status_code == 503
    assert log.exception.called is tracked
    assert log.warning.called is not tracked


@pytest.mark.asyncio
@pytest.mark.parametrize(("error", "tracked"), [(httpx.ReadTimeout("slow"), False), (RuntimeError("bug"), True)])
async def test_a_board_probe_failure_is_an_error_result_and_only_bugs_are_tracked(monkeypatch, error, tracked):
    async def allowed(_client, _url):
        return True

    class Client:
        async def get(self, _url):
            raise error

    log = MagicMock()
    monkeypatch.setattr(board_discovery, "logger", log)
    monkeypatch.setattr(board_discovery.robots, "allowed", allowed)
    monkeypatch.setattr(board_discovery, "_probe_url", lambda _s, _t: "https://boards.example.test/x")
    assert await board_discovery.probe(Client(), "greenhouse", "x") == ("error", None)
    assert log.exception.called is tracked
