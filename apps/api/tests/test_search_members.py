"""Signed-in search finds the members People lists, under the same rules."""

import uuid

import pytest
from conftest import TestingSessionLocal
from httpx import AsyncClient

from app.domains.auth.models import User
from app.domains.network.models import UserBlock


async def _signup(client: AsyncClient, email: str, name: str) -> tuple[dict[str, str], uuid.UUID]:
    res = await client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "x", "full_name": name, "role": "ENGINEER"},
    )
    assert res.status_code == 200, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}, uuid.UUID(res.json()["user"]["id"])


@pytest.mark.asyncio
async def test_signed_in_search_finds_listed_members_without_a_profile(client: AsyncClient):
    me_h, me = await _signup(client, "sm-me@example.com", "Avery Zephyrine")
    _, listed = await _signup(client, "sm-listed@example.com", "Blake Zephyrine")
    _, unlisted = await _signup(client, "sm-unlisted@example.com", "Casey Zephyrine")
    _, blocker = await _signup(client, "sm-blocker@example.com", "Drew Zephyrine")
    async with TestingSessionLocal() as db:
        (await db.get(User, unlisted)).listed_in_directory = False  # type: ignore[union-attr]
        db.add(UserBlock(blocker_id=blocker, blocked_id=me))
        await db.commit()

    found = (await client.get("/api/v1/search", params={"q": "Zephyrine"}, headers=me_h)).json()
    # Listed members only; never yourself, someone who left the list, or someone who blocked you.
    assert [(m["title"], m["route"]) for m in found["members"]] == [("Blake Zephyrine", f"#member/{listed}")]
    assert found["total_members"] == 1

    # Guests never see the member list.
    guest = (await client.get("/api/v1/search", params={"q": "Zephyrine"})).json()
    assert guest["members"] == []
