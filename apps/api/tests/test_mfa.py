"""Optional two-step sign-in (G7): enrol, enforce per session, backup codes, replay, lockout, disable."""

import time

import jwt
import pytest
from auth_support import mint_token
from conftest import TestingSessionLocal
from httpx import AsyncClient
from sqlalchemy import select

from app.core.config import settings
from app.domains.auth import mfa
from app.domains.auth.models import UserMfa


def _code(secret: str, offset: int = 0) -> str:
    return mfa._totp(secret, int(time.time() // mfa.STEP) + offset)


@pytest.fixture(autouse=True)
def _key(monkeypatch):
    monkeypatch.setattr(settings, "MFA_ENCRYPTION_KEY", "test-mfa-key")


@pytest.mark.asyncio
async def test_two_step_sign_in_lifecycle(client: AsyncClient):
    reg = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "mfa@example.com",
            "password": "x",
            "full_name": "Mfa User",
            "role": "ENGINEER",
        },
    )
    h = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    sub = jwt.decode(reg.json()["access_token"], options={"verify_signature": False})["sub"]

    status = (await client.get("/api/v1/auth/mfa/status", headers=h)).json()
    assert status == {"enabled": False, "session_verified": False, "available": True}

    setup = (await client.post("/api/v1/auth/mfa/setup", headers=h)).json()
    assert setup["otpauth_uri"].startswith("otpauth://totp/")
    assert "secret=" in setup["otpauth_uri"]
    secret = setup["secret"]
    assert (
        await client.post("/api/v1/auth/mfa/enable", headers=h, json={"code": "000000"})
    ).status_code == 400
    enabled = await client.post("/api/v1/auth/mfa/enable", headers=h, json={"code": _code(secret)})
    assert enabled.status_code == 200, enabled.text
    backups = enabled.json()["backup_codes"]
    assert len(backups) == 10

    # The session that enabled it stays usable.
    assert (await client.get("/api/v1/engineers/search", headers=h)).status_code == 200
    assert (await client.get("/api/v1/saved-jobs", headers=h)).status_code == 200

    # A new sign-in session must pass the check first.
    fresh = {
        "Authorization": f"Bearer {mint_token(sub, 'mfa@example.com', issued_at=int(time.time()) - 5)}"
    }
    blocked = await client.get("/api/v1/saved-jobs", headers=fresh)
    assert blocked.status_code == 401
    assert blocked.json()["detail"] == "mfa_required"
    assert blocked.headers.get("X-MFA-Required") == "1"
    # GET /me is needed to show the code prompt. Its write methods must still
    # require the second factor, including account deletion at the same path.
    before = (await client.get("/api/v1/auth/me", headers=fresh)).json()
    edited = await client.patch("/api/v1/auth/me", headers=fresh, json={"full_name": "Bypassed"})
    assert edited.status_code == 401
    assert edited.json()["detail"] == "mfa_required"
    erased = await client.request(
        "DELETE", "/api/v1/auth/me", headers=fresh, json={"confirm": "DELETE"}
    )
    assert erased.status_code == 401
    assert erased.json()["detail"] == "mfa_required"
    assert (await client.get("/api/v1/auth/me", headers=fresh)).json()["full_name"] == before[
        "full_name"
    ]
    assert (await client.get("/api/v1/auth/mfa/status", headers=fresh)).json()[
        "session_verified"
    ] is False

    # A backup code works once.
    assert (
        await client.post("/api/v1/auth/mfa/verify", headers=fresh, json={"code": backups[0]})
    ).status_code == 204
    assert (await client.get("/api/v1/saved-jobs", headers=fresh)).status_code == 200
    other = {
        "Authorization": f"Bearer {mint_token(sub, 'mfa@example.com', issued_at=int(time.time()) - 9)}"
    }
    assert (
        await client.post("/api/v1/auth/mfa/verify", headers=other, json={"code": backups[0]})
    ).status_code == 400

    # Five wrong codes lock checking.
    for _ in range(4):
        assert (
            await client.post("/api/v1/auth/mfa/verify", headers=other, json={"code": "111111"})
        ).status_code == 400
    assert (
        await client.post("/api/v1/auth/mfa/verify", headers=other, json={"code": backups[1]})
    ).status_code == 429
    # F086: failed second steps are security events (grouped per minute), the code never stored.
    from app.domains.admin.models import AuditEvent

    async with TestingSessionLocal() as db:
        events = (
            await db.scalars(select(AuditEvent).where(AuditEvent.action == "auth.sign_in_failed"))
        ).all()
    reasons = {e.payload["reason"] for e in events}
    assert reasons == {"wrong_code", "locked"}
    assert all(e.payload["method"] == "two_step" for e in events)
    assert "111111" not in str([e.payload for e in events])

    # The lock also covers turning it off; let 15 minutes pass.
    assert (
        await client.post("/api/v1/auth/mfa/disable", headers=h, json={"code": backups[2]})
    ).status_code == 429
    async with TestingSessionLocal() as db:
        row = (await db.scalars(select(UserMfa))).one()
        row.locked_until = None
        await db.commit()
    # Turning it off needs a valid code; afterwards new sessions are not challenged.
    assert (
        await client.post("/api/v1/auth/mfa/disable", headers=h, json={"code": backups[2]})
    ).status_code == 204
    assert (await client.get("/api/v1/saved-jobs", headers=other)).status_code == 200


def test_totp_matches_rfc6238_vector():
    # RFC 6238 appendix B, SHA-1 secret "12345678901234567890", T = 59 s -> 94287082 (8 digits) -> 287082.
    import base64

    secret = base64.b32encode(b"12345678901234567890").decode()
    assert mfa._totp(secret, 59 // 30) == "287082"


def test_a_used_step_is_never_accepted_again():
    import base64

    secret = base64.b32encode(b"12345678901234567890").decode()
    now = 1_000_000.0
    step = mfa._matching_step(secret, mfa._totp(secret, int(now // 30)), now, last_step=0)
    assert step == int(now // 30)
    assert mfa._matching_step(secret, mfa._totp(secret, step), now, last_step=step) is None


def test_legacy_tokens_never_share_mfa_sessions():
    import uuid

    user_id = uuid.uuid4()
    assert mfa.session_key(user_id, None, "fingerprint-a") != mfa.session_key(
        user_id, None, "fingerprint-b"
    )
    assert mfa.session_key(user_id, "provider-session", "fingerprint-a") == mfa.session_key(
        user_id, "provider-session", "fingerprint-b"
    )
