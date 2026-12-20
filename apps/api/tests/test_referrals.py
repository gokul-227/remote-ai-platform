import uuid

import pytest
from auth_support import mint_token
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_personal_referrals_only_at_signup(client: AsyncClient, auth_headers):
    url = "/api/v1/auth/me/referrals"
    assert (await client.get(url)).status_code == 401
    first = (await client.get(url, headers=auth_headers)).json()
    assert first["total"] == 0
    code = first["code"]
    assert len(code) == 24
    token = mint_token(str(uuid.uuid4()), "invitee@example.org")
    headers = {"Authorization": f"Bearer {token}", "X-RAP-Referral": code}
    for _ in range(2):
        assert (await client.get("/api/v1/auth/me", headers=headers)).status_code == 200
    own = (await client.get(url, headers=headers)).json()
    assert own["total"] == 0
    assert own["code"] != code
    for bad in ("invalid", "x" * 24):
        token = mint_token(str(uuid.uuid4()), f"{bad}@example.org")
        other = {"Authorization": f"Bearer {token}", "X-RAP-Referral": bad}
        assert (await client.get("/api/v1/auth/me", headers=other)).status_code == 200
        other["X-RAP-Referral"] = code
        assert (await client.get("/api/v1/auth/me", headers=other)).status_code == 200
    result = (await client.get(url, headers=auth_headers)).json()
    assert result == {"code": code, "total": 1, "names": ["Member"]}
    assert (await client.get(url + "?skip=1", headers=auth_headers)).json()["names"] == []
    assert (await client.get(url + "?skip=-1", headers=auth_headers)).status_code == 422


@pytest.mark.asyncio
async def test_invite_list_respects_directory_and_blocks(client, auth_headers, test_user):
    from conftest import TestingSessionLocal

    from app.domains.auth.models import User
    from app.domains.network.models import UserBlock

    url = "/api/v1/auth/me/referrals"
    response = await client.get(url, headers=auth_headers)
    assert response.headers["cache-control"] == "private, no-store"
    headers = {
        "Authorization": f"Bearer {mint_token(str(uuid.uuid4()), 'colleague@example.org')}",
        "X-RAP-Referral": response.json()["code"],
    }
    joined = (await client.get("/api/v1/auth/me", headers=headers)).json()
    async with TestingSessionLocal() as db:
        user = await db.get(User, uuid.UUID(joined["id"]))
        user.full_name = "Unlisted Colleague"
        user.listed_in_directory = False
        await db.commit()
        assert (await client.get(url, headers=auth_headers)).json()["names"] == ["Member"]
        user.listed_in_directory = True
        await db.commit()
        assert (await client.get(url, headers=auth_headers)).json()["names"] == ["Unlisted Colleague"]
        db.add(UserBlock(blocker_id=user.id, blocked_id=test_user.id))
        await db.commit()
    assert (await client.get(url, headers=auth_headers)).json()["total"] == 0
