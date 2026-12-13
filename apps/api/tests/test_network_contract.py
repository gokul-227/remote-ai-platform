"""A-15: connections, conversations and messages declare their response models.

The models carry exactly the fields these endpoints returned before typing, and another member's
details never include an email address.
"""

import uuid

import pytest
from auth_support import token_for
from httpx import AsyncClient
from sqlalchemy import select

MEMBER = {"id", "full_name", "display_name", "avatar_url", "role", "engineer_profile_id", "headline"}
CONNECTION = {"id", "sender_id", "receiver_id", "status", "created_at", "updated_at", "sender", "receiver"}
CONVERSATION = {
    "id", "participant_one_id", "participant_two_id", "created_at", "updated_at",
    "other_participant", "last_message", "unread_count",
}
MESSAGE = {"id", "conversation_id", "sender_id", "content", "is_read", "created_at", "attachments"}


async def _user(client: AsyncClient):
    from conftest import TestingSessionLocal

    from app.domains.auth.models import User

    email = f"n-{uuid.uuid4().hex[:8]}@example.com"
    await client.post(
        "/api/v1/auth/register", json={"email": email, "password": "p", "full_name": "Ada Example", "role": "ENGINEER"}
    )
    async with TestingSessionLocal() as db:
        return await db.scalar(select(User).where(User.email == email))


def _h(u) -> dict:
    return {"Authorization": f"Bearer {token_for(u)}"}


def _no_email(value) -> None:
    assert "@example.com" not in str(value)


@pytest.mark.asyncio
async def test_network_responses_follow_the_declared_contract(client: AsyncClient):
    alice, bob = await _user(client), await _user(client)
    assert (await client.post("/api/v1/connections", headers=_h(bob), json={"receiver_id": str(alice.id)})).status_code == 201

    connections = (await client.get("/api/v1/connections", headers=_h(alice))).json()
    assert len(connections) == 1
    assert set(connections[0]) == CONNECTION
    assert set(connections[0]["sender"]) == MEMBER
    assert connections[0]["sender"]["display_name"]
    _no_email(connections)

    conv = (await client.post("/api/v1/conversations", headers=_h(bob), json={"participant_id": str(alice.id)})).json()
    sent = await client.post(f"/api/v1/conversations/{conv['id']}/messages", headers=_h(bob), json={"content": "hello"})
    assert sent.status_code == 201
    assert set(sent.json()) == MESSAGE
    assert sent.json()["attachments"] == []

    assert (await client.get("/api/v1/conversations/unread-count", headers=_h(alice))).json() == {"count": 1}

    listed = (await client.get("/api/v1/conversations", headers=_h(alice))).json()
    assert len(listed) == 1
    assert set(listed[0]) == CONVERSATION
    assert set(listed[0]["other_participant"]) == MEMBER
    assert listed[0]["last_message"]["content"] == "hello"
    assert listed[0]["unread_count"] == 1
    _no_email(listed)

    history = (await client.get(f"/api/v1/conversations/{conv['id']}/messages", headers=_h(alice))).json()
    assert [set(m) for m in history] == [MESSAGE]
    assert (await client.get("/api/v1/conversations/unread-count", headers=_h(alice))).json() == {"count": 0}

    blocked = await client.post("/api/v1/blocks", headers=_h(alice), json={"user_id": str(bob.id)})
    assert blocked.status_code == 201
    assert blocked.json() == {"user_id": str(bob.id)}


def test_network_routes_are_typed_in_openapi():
    from app.main import app

    paths = app.openapi()["paths"]
    for path, method in (
        ("/api/v1/connections", "get"),
        ("/api/v1/conversations", "get"),
        ("/api/v1/conversations/unread-count", "get"),
        ("/api/v1/conversations/{conversation_id}/messages", "get"),
        ("/api/v1/conversations/{conversation_id}/messages", "post"),
        ("/api/v1/blocks", "post"),
        ("/api/v1/connections/suggestions", "get"),
        ("/api/v1/invites/resolve/{token}", "get"),
        ("/api/v1/applications/company", "get"),
    ):
        responses = paths[path][method]["responses"]
        schema = responses.get("200", responses.get("201"))["content"]["application/json"]["schema"]
        assert "$ref" in schema or "$ref" in schema.get("items", {}), (path, method)
