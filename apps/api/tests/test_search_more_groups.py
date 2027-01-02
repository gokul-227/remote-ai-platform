"""Global search: posts, communities, events and files respect visibility; spreadsheet hits route correctly."""

import uuid
from datetime import UTC, datetime

import pytest
from conftest import TestingSessionLocal
from httpx import AsyncClient

from app.domains.documents.models import Document
from app.domains.events.models import Event
from app.domains.files.models import FileNode
from app.domains.groups.models import Group, GroupMembership
from app.domains.social.models import Post


async def _signup(client: AsyncClient, email: str) -> tuple[dict[str, str], uuid.UUID]:
    res = await client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "x", "full_name": "Q", "role": "ENGINEER"},
    )
    assert res.status_code == 200, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}, uuid.UUID(res.json()["user"]["id"])


@pytest.mark.asyncio
async def test_more_groups_respect_visibility(client: AsyncClient):
    me_h, me = await _signup(client, "q-me@example.com")
    other_h, other = await _signup(client, "q-other@example.com")
    async with TestingSessionLocal() as db:
        db.add_all(
            [
                Post(author_id=other, content="Quokka public update", visibility="PUBLIC"),
                Post(author_id=other, content="Quokka secret update", visibility="PRIVATE"),
            ]
        )
        public = Group(name="Quokka guild", slug="quokka-guild", is_private=False, owner_id=other)
        hidden = Group(name="Quokka inner circle", slug="quokka-inner", is_private=True, owner_id=other)
        joined = Group(name="Quokka members club", slug="quokka-members", is_private=True, owner_id=other)
        db.add_all([public, hidden, joined])
        await db.flush()
        db.add(GroupMembership(group_id=joined.id, user_id=me, role="MEMBER"))
        now = datetime(2027, 1, 5, tzinfo=UTC)
        db.add_all(
            [
                Event(organizer_id=other, title="Quokka meetup", starts_at=now),
                Event(organizer_id=other, title="Quokka private dinner", starts_at=now, group_id=hidden.id),
                Event(organizer_id=other, title="Quokka cancelled", starts_at=now, is_cancelled=True),
            ]
        )
        db.add_all(
            [
                FileNode(owner_id=me, kind="file", name="quokka-notes.txt"),
                FileNode(owner_id=other, kind="file", name="quokka-theirs.txt"),
                FileNode(owner_id=me, kind="file", name="quokka-trashed.txt", trashed_at=now),
            ]
        )
        db.add(Document(owner_id=me, kind="SHEET", title="Quokka budget", content={}))
        await db.commit()

    body = (await client.get("/api/v1/search", params={"q": "quokka"}, headers=me_h)).json()
    assert [p["title"] for p in body["posts"]] == ["Quokka public update"]
    assert body["posts"][0]["route"].startswith("/posts/")
    assert {g["title"] for g in body["groups"]} == {"Quokka guild", "Quokka members club"}
    assert [e["title"] for e in body["events"]] == ["Quokka meetup"]
    assert [f["title"] for f in body["files"]] == ["quokka-notes.txt"]
    sheet = body["documents"][0]
    assert sheet["route"].startswith("#sheets/")
    assert sheet["subtitle"] == "Spreadsheet"

    anon = (await client.get("/api/v1/search", params={"q": "quokka"})).json()
    assert anon["files"] == []
    assert anon["documents"] == []
    assert {g["title"] for g in anon["groups"]} == {"Quokka guild"}


@pytest.mark.asyncio
async def test_tasks_are_found_on_boards_you_can_open_only(client: AsyncClient):
    me_h, _me = await _signup(client, "t-me@example.com")
    other_h, _other = await _signup(client, "t-other@example.com")
    mine = (await client.post("/api/v1/projects", json={"title": "Launch", "description": "d"}, headers=me_h)).json()
    theirs = (await client.post("/api/v1/projects", json={"title": "Secret", "description": "d"}, headers=other_h)).json()
    for h, p, title in ((me_h, mine, "Wombat pricing page"), (other_h, theirs, "Wombat hidden plan")):
        made = await client.post("/api/v1/projects/tasks", json={"project_id": p["id"], "title": title}, headers=h)
        assert made.status_code == 201, made.text
    gone = (await client.post("/api/v1/projects/tasks", json={"project_id": mine["id"], "title": "Wombat deleted"}, headers=me_h)).json()
    assert (await client.delete(f"/api/v1/projects/tasks/{gone['id']}", headers=me_h)).status_code in (200, 204)

    body = (await client.get("/api/v1/search", params={"q": "wombat"}, headers=me_h)).json()
    assert [t["title"] for t in body["tasks"]] == ["Wombat pricing page"]
    hit = body["tasks"][0]
    assert hit["subtitle"] == "Launch"
    assert hit["route"].startswith(f"#projects/{mine['id']}?item=")
    assert body["total_tasks"] == 1
    signed_out = (await client.get("/api/v1/search", params={"q": "wombat"})).json()
    assert signed_out["tasks"] == []
    # Your own board is found too, also without an organisation; someone else's is not.
    boards = (await client.get("/api/v1/search", params={"q": "launch"}, headers=me_h)).json()["projects"]
    assert [p["title"] for p in boards] == ["Launch"]
    assert (await client.get("/api/v1/search", params={"q": "secret"}, headers=me_h)).json()["projects"] == []
