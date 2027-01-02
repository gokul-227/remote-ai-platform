"""A notification names who and what, and carries the address of the exact thing it is about."""
import pytest
from test_channels import _connect, _user

from app.domains.notifications.router import app_link


async def _inbox(client, headers):
    return (await client.get("/api/v1/notifications", headers=headers)).json()


@pytest.mark.asyncio
async def test_message_notification_opens_the_conversation_and_stays_one_per_chat(client, db):
    a, ah = await _user(client)
    b, bh = await _user(client)
    await _connect(db, a, b)
    conv = (await client.post("/api/v1/conversations", headers=ah, json={"participant_id": str(b)})).json()
    for text in ("Are you free   at three?", "Or at four?"):
        res = await client.post(f"/api/v1/conversations/{conv['id']}/messages", headers=ah, json={"content": text})
        assert res.status_code in (200, 201), res.text
    rows = [n for n in await _inbox(client, bh) if n["kind"] == "message"]
    assert len(rows) == 1
    assert rows[0]["link"] == f"messenger/{conv['id']}"
    assert rows[0]["body"].endswith(": Or at four?")
    # Once read, the next message is news again.
    assert (await client.patch("/api/v1/notifications/read-all", headers=bh)).status_code == 204
    await client.post(f"/api/v1/conversations/{conv['id']}/messages", headers=ah, json={"content": "Five works too"})
    rows = [n for n in await _inbox(client, bh) if n["kind"] == "message"]
    assert len(rows) == 2
    assert any(n["body"].endswith(": Five works too") and not n["is_read"] for n in rows)


@pytest.mark.asyncio
async def test_task_and_channel_notifications_open_the_exact_place(client, db):
    a, ah = await _user(client)
    b, bh = await _user(client)
    await _connect(db, a, b)
    project = (await client.post("/api/v1/projects", headers=ah, json={"title": "Launch", "description": "Site launch"})).json()
    await client.post(f"/api/v1/projects/{project['id']}/members", headers=ah, json={"user_id": str(b)})
    task = (
        await client.post(
            "/api/v1/projects/tasks", headers=ah, json={"project_id": project["id"], "title": "Pricing", "assigned_user_id": str(b)}
        )
    ).json()
    links = {n["title"]: n["link"] for n in await _inbox(client, bh)}
    assert links["Added to a project"] == f"projects/{project['id']}"
    assert links["You have a new task"] == f"projects/{project['id']}?item={task['id']}"
    ch = (await client.post("/api/v1/channels", headers=ah, json={"kind": "GROUP", "name": "launch", "member_ids": [str(b)]})).json()
    await client.post(f"/api/v1/channels/{ch['id']}/messages", headers=ah, json={"body": "@Chan look"})
    assert all(n["link"] == f"channels/{ch['id']}" for n in await _inbox(client, bh) if n["kind"] == "channel")


def test_only_app_addresses_are_kept():
    assert app_link("#applications") == "applications"
    assert app_link("files?file=1f0e") == "files?file=1f0e"
    assert app_link("https://example.com/x") is None
    assert app_link("javascript:alert(1)") is None
    assert app_link("//evil.example") is None
    assert app_link(None) is None
