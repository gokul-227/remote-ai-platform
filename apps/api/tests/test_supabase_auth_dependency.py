"""Tests for the Supabase Auth path through get_current_user.
Uses a real generated EC keypair
in place of a real Supabase project's JWKS -- no network dependency.
"""

import asyncio
import time
import uuid
from types import SimpleNamespace
from unittest.mock import patch

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from httpx import AsyncClient

from app.core.config import settings
from app.domains.auth import supabase_auth

_PRIVATE_KEY = ec.generate_private_key(ec.SECP256R1())
_PUBLIC_KEY = _PRIVATE_KEY.public_key()


def _make_token(sub: str, email: str) -> str:
    now = int(time.time())
    claims = {
        "sub": sub,
        "email": email,
        "aud": "authenticated",
        "role": "authenticated",
        "iss": "https://test-project.supabase.co/auth/v1",
        "iat": now,
        "exp": now + 3600,
    }
    return jwt.encode(claims, _PRIVATE_KEY, algorithm="ES256")


@pytest.fixture(autouse=True)
def _supabase_auth_mode(monkeypatch):
    monkeypatch.setattr(settings, "SUPABASE_URL", "https://test-project.supabase.co")
    fake_client = SimpleNamespace(
        get_signing_key_from_jwt=lambda token: SimpleNamespace(key=_PUBLIC_KEY)
    )
    with patch.object(supabase_auth, "_jwks_client", fake_client):
        yield


@pytest.mark.asyncio
async def test_new_supabase_identity_auto_provisions_local_user(client: AsyncClient):
    sub = str(uuid.uuid4())
    token = _make_token(sub, "new-supabase-user@example.com")

    resp = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 200
    body = resp.json()
    assert body["email"] == "new-supabase-user@example.com"
    assert body["role"] == "ENGINEER"  # default, not decided by the IdP


@pytest.mark.asyncio
async def test_same_supabase_identity_resolves_to_same_local_user_on_repeat_requests(
    client: AsyncClient,
):
    sub = str(uuid.uuid4())
    token = _make_token(sub, "repeat-supabase-user@example.com")

    first = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    second = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert first.json()["id"] == second.json()["id"]


@pytest.mark.asyncio
async def test_invalid_supabase_token_rejected(client: AsyncClient):
    resp = await client.get(
        "/api/v1/auth/me", headers={"Authorization": "Bearer not-a-real-token"}
    )
    assert resp.status_code == 401


@pytest.mark.asyncio
async def test_logout_all_revokes_already_issued_supabase_tokens(client: AsyncClient):
    """Supabase tokens carry no version claim, so /auth/logout-all used to
    leave every already-issued access token valid until it expired."""
    sub = str(uuid.uuid4())
    email = "logout-all-supabase@example.com"
    now = int(time.time())

    def token_issued_at(iat: int) -> str:
        claims = {
            "sub": sub,
            "email": email,
            "aud": "authenticated",
            "role": "authenticated",
            "iss": "https://test-project.supabase.co/auth/v1",
            "iat": iat,
            "exp": iat + 3600,
        }
        return jwt.encode(claims, _PRIVATE_KEY, algorithm="ES256")

    old = {"Authorization": f"Bearer {token_issued_at(now - 60)}"}
    other_device = {"Authorization": f"Bearer {token_issued_at(now - 30)}"}
    assert (await client.get("/api/v1/auth/me", headers=old)).status_code == 200

    assert (await client.post("/api/v1/auth/logout-all", headers=old)).status_code == 200

    assert (await client.get("/api/v1/auth/me", headers=old)).status_code == 401
    assert (await client.get("/api/v1/auth/me", headers=other_device)).status_code == 401
    # Signing in again afterwards works (iat has whole-second precision).
    await asyncio.sleep(1.1)
    fresh = {"Authorization": f"Bearer {token_issued_at(int(time.time()))}"}
    assert (await client.get("/api/v1/auth/me", headers=fresh)).status_code == 200


@pytest.mark.asyncio
async def test_second_identity_with_same_email_cannot_take_over_account(client: AsyncClient):
    """API-01: a different Supabase identity (e.g. an OAuth account whose
    provider did not verify the email) must not be relinked onto an existing
    user just because the email matches."""
    from conftest import TestingSessionLocal
    from sqlalchemy import func, select

    from app.domains.auth.models import User

    email = f"victim-{uuid.uuid4().hex[:8]}@example.com"
    owner_sub, attacker_sub = str(uuid.uuid4()), str(uuid.uuid4())
    first = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {_make_token(owner_sub, email)}"})
    assert first.status_code == 200

    other = await client.get(
        "/api/v1/auth/me", headers={"Authorization": f"Bearer {_make_token(attacker_sub, email.upper())}"}
    )
    assert other.status_code == 409
    assert "support" in other.json()["detail"].lower()

    async with TestingSessionLocal() as db:
        rows = (await db.scalars(select(User).where(func.lower(User.email) == email))).all()
        assert len(rows) == 1
        assert rows[0].auth_subject == owner_sub
    again = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {_make_token(owner_sub, email)}"})
    assert again.status_code == 200


@pytest.mark.asyncio
async def test_row_without_identity_is_linked_on_first_sign_in(client: AsyncClient):
    """Rows created before the account's first Supabase sign-in (no subject yet) still link by email."""
    from conftest import TestingSessionLocal

    from app.domains.auth.models import User, UserRole

    email = f"prelinked-{uuid.uuid4().hex[:8]}@example.com"
    async with TestingSessionLocal() as db:
        db.add(User(email=email, full_name="Pre", role=UserRole.ENGINEER, is_active=True, auth_subject=None))
        await db.commit()
    sub = str(uuid.uuid4())
    resp = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {_make_token(sub, email)}"})
    assert resp.status_code == 200
    assert resp.json()["email"] == email


def _token_with(**overrides) -> str:
    now = int(time.time())
    claims = {
        "sub": str(uuid.uuid4()),
        "email": "claims@example.com",
        "aud": "authenticated",
        "iss": "https://test-project.supabase.co/auth/v1",
        "iat": now,
        "exp": now + 3600,
    }
    for key, value in overrides.items():
        if value is None:
            claims.pop(key, None)
        else:
            claims[key] = value
    return jwt.encode(claims, _PRIVATE_KEY, algorithm="ES256")


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "overrides",
    [
        {"exp": None},  # would never expire
        {"iat": None},
        {"sub": None},
        {"aud": None},
        {"iss": None},
        {"aud": "anon"},
        {"iss": "https://other-project.supabase.co/auth/v1"},
        {"exp": int(time.time()) - 10},
    ],
    ids=["no-exp", "no-iat", "no-sub", "no-aud", "no-iss", "wrong-aud", "wrong-iss", "expired"],
)
async def test_tokens_missing_or_mismatching_required_claims_are_rejected(client: AsyncClient, overrides):
    """SEC-04A: required claims are enforced, not only validated when present."""
    resp = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {_token_with(**overrides)}"})
    assert resp.status_code == 401


@pytest.mark.asyncio
async def test_unsigned_alg_none_token_is_rejected(client: AsyncClient):
    token = jwt.encode({"sub": str(uuid.uuid4()), "aud": "authenticated"}, key=None, algorithm="none")
    resp = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 401


@pytest.mark.asyncio
async def test_new_account_takes_the_provider_name_not_the_member_placeholder(client: AsyncClient):
    """UI shows real names: a first sign-in uses Supabase user_metadata.full_name."""
    email = f"named-{uuid.uuid4().hex[:8]}@example.com"
    token = _token_with(email=email, user_metadata={"full_name": "  Grace   Hopper "})
    resp = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 200
    assert resp.json()["full_name"] == "Grace Hopper"


@pytest.mark.asyncio
async def test_placeholder_name_is_replaced_once_the_provider_has_one(client: AsyncClient):
    sub, email = str(uuid.uuid4()), f"later-{uuid.uuid4().hex[:8]}@example.com"
    plain = _token_with(sub=sub, email=email)
    first = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {plain}"})
    assert first.json()["full_name"] == "Member"
    named = _token_with(sub=sub, email=email, user_metadata={"name": "Ada Lovelace"})
    second = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {named}"})
    assert second.json()["full_name"] == "Ada Lovelace"
    # A name the member already has is never overwritten by the provider's.
    other = _token_with(sub=sub, email=email, user_metadata={"name": "Someone Else"})
    third = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {other}"})
    assert third.json()["full_name"] == "Ada Lovelace"
