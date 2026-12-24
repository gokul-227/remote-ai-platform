"""Connection requests and messages to people who have not replied are capped
per member per 24 hours; replies and ongoing conversations are never capped."""

import uuid

import pytest
from auth_support import token_for
from httpx import AsyncClient
from sqlalchemy import select

from app.core.config import settings


async def _user(client: AsyncClient):
    from conftest import TestingSessionLocal

    from app.domains.auth.models import User

    email = f"cap-{uuid.uuid4().hex[:8]}@example.com"
    await client.post("/api/v1/auth/register", json={"email": email, "password": "p", "full_name": "C", "role": "ENGINEER"})
    async with TestingSessionLocal() as db:
        return await db.scalar(select(User).where(User.email == email))


def _h(u) -> dict:
    return {"Authorization": f"Bearer {token_for(u)}"}


@pytest.mark.asyncio
async def test_connection_requests_are_capped_per_day(client: AsyncClient, monkeypatch):
    monkeypatch.setattr(settings, "CONNECTION_REQUESTS_PER_DAY", 2)
    me = await _user(client)
    others = [await _user(client) for _ in range(3)]
    for other in others[:2]:
        r = await client.post("/api/v1/connections", headers=_h(me), json={"receiver_id": str(other.id)})
        assert r.status_code == 201
    r = await client.post("/api/v1/connections", headers=_h(me), json={"receiver_id": str(others[2].id)})
    assert r.status_code == 429
    # Someone else is unaffected.
    r = await client.post("/api/v1/connections", headers=_h(others[2]), json={"receiver_id": str(others[0].id)})
    assert r.status_code == 201


@pytest.mark.asyncio
async def test_messages_to_people_who_never_replied_are_capped(client: AsyncClient, monkeypatch):
    monkeypatch.setattr(settings, "COLD_CONVERSATIONS_PER_DAY", 2)
    me = await _user(client)
    a, b, c = await _user(client), await _user(client), await _user(client)

    async def send(sender, conv_id):
        return await client.post(
            f"/api/v1/conversations/{conv_id}/messages", headers=_h(sender), json={"content": "hello"}
        )

    convs = {}
    for other in (a, b, c):
        r = await client.post("/api/v1/conversations", headers=_h(me), json={"participant_id": str(other.id)})
        convs[other.id] = r.json()["id"]

    assert (await send(me, convs[a.id])).status_code == 201
    assert (await send(me, convs[b.id])).status_code == 201
    # Follow-ups in a conversation already counted are fine.
    assert (await send(me, convs[a.id])).status_code == 201
    # A third person who never replied is over the cap.
    assert (await send(me, convs[c.id])).status_code == 429
    # c can still write first, and then I may reply.
    assert (await send(c, convs[c.id])).status_code == 201
    assert (await send(me, convs[c.id])).status_code == 201
    # Once a replies, that conversation no longer counts toward the cap.
    assert (await send(a, convs[a.id])).status_code == 201
