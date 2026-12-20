"""Built-in Docs/Sheets/Slides: access levels, conflict-safe saves, versions, shares, comments, links."""

import uuid

import pytest
from httpx import AsyncClient


async def _user(client: AsyncClient, role: str = "ENGINEER"):
    res = await client.post(
        "/api/v1/auth/register",
        json={"email": f"doc_{uuid.uuid4().hex[:8]}@test.com", "password": "Password123!", "full_name": "Doc U", "role": role},
    )
    b = res.json()
    return b["user"]["id"], {"Authorization": f"Bearer {b['access_token']}"}


@pytest.mark.asyncio
async def test_create_save_conflict_versions_restore(client: AsyncClient):
    _, h = await _user(client)
    d = (await client.post("/api/v1/documents", json={"kind": "SHEET", "title": "Budget"}, headers=h)).json()
    assert d["content"] == {"cells": {}, "cols": 26, "rows": 100}
    assert d["my_role"] == "OWNER"
    saved = (await client.put(f"/api/v1/documents/{d['id']}", json={"expected_version": 1, "content": {"cells": {"A1": "5"}}}, headers=h)).json()
    assert saved["version"] == 2
    stale = await client.put(f"/api/v1/documents/{d['id']}", json={"expected_version": 1, "content": {"cells": {}}}, headers=h)
    assert stale.status_code == 409
    versions = (await client.get(f"/api/v1/documents/{d['id']}/versions", headers=h)).json()
    assert [v["version"] for v in versions] == [2, 1]
    restored = (await client.post(f"/api/v1/documents/{d['id']}/versions/1/restore", headers=h)).json()
    assert restored["content"]["cells"] == {}
    assert restored["version"] == 3


@pytest.mark.asyncio
async def test_share_roles_and_isolation(client: AsyncClient):
    _, owner = await _user(client)
    viewer_id, viewer = await _user(client)
    commenter_id, commenter = await _user(client)
    _, outsider = await _user(client)
    d = (await client.post("/api/v1/documents", json={"kind": "DOC", "title": "Spec"}, headers=owner)).json()
    url = f"/api/v1/documents/{d['id']}"
    assert (await client.get(url, headers=outsider)).status_code == 404
    await client.post(f"{url}/shares", json={"user_id": viewer_id, "role": "VIEW"}, headers=owner)
    await client.post(f"{url}/shares", json={"user_id": commenter_id, "role": "COMMENT"}, headers=owner)
    assert (await client.get(url, headers=viewer)).json()["my_role"] == "VIEW"
    assert (await client.put(url, json={"expected_version": 1, "title": "x"}, headers=viewer)).status_code == 403
    assert (await client.post(f"{url}/comments", json={"body": "nice"}, headers=viewer)).status_code == 403
    assert (await client.post(f"{url}/comments", json={"body": "fix intro", "anchor": "Intro"}, headers=commenter)).status_code == 201
    assert (await client.post(f"{url}/shares", json={"user_id": viewer_id, "role": "EDIT"}, headers=commenter)).status_code == 403
    assert len((await client.get("/api/v1/documents", headers=viewer)).json()) == 1
    await client.delete(f"{url}/shares/{viewer_id}", headers=owner)
    assert (await client.get(url, headers=viewer)).status_code == 404
    assert (await client.delete(url, headers=commenter)).status_code == 403
    assert (await client.delete(url, headers=owner)).status_code == 204
    assert (await client.get(url, headers=owner)).status_code == 404


@pytest.mark.asyncio
async def test_project_members_can_edit_and_outsiders_cannot_link(client: AsyncClient):
    _, co = await _user(client, "COMPANY")
    _, other = await _user(client, "COMPANY")
    await client.post("/api/v1/companies/me", headers=co, json={"name": f"D {uuid.uuid4().hex[:5]}"})
    pid = (await client.post("/api/v1/projects", headers=co, json={"title": "P", "description": "D"})).json()["id"]
    assert (await client.post("/api/v1/documents", json={"kind": "SLIDES", "title": "x", "project_id": pid}, headers=other)).status_code == 404
    d = (await client.post("/api/v1/documents", json={"kind": "SLIDES", "title": "Kickoff", "project_id": pid}, headers=co)).json()
    assert [x["id"] for x in (await client.get("/api/v1/documents", params={"project_id": pid}, headers=co)).json()] == [d["id"]]
    assert (await client.get("/api/v1/documents", params={"project_id": pid}, headers=other)).json() == []


@pytest.mark.asyncio
async def test_content_size_limit(client: AsyncClient):
    _, h = await _user(client)
    big = {"type": "doc", "text": "x" * 1_000_100}
    assert (await client.post("/api/v1/documents", json={"kind": "DOC", "title": "Big", "content": big}, headers=h)).status_code == 422


@pytest.mark.asyncio
async def test_list_previews_are_short_and_only_sent_on_request(client: AsyncClient):
    _, h = await _user(client)
    para = {"type": "paragraph", "content": [{"type": "text", "text": "x" * 500}]}
    nested = {"type": "bulletList", "content": [{"type": "listItem", "content": [para]}]}
    files = [
        ("DOC", {"type": "doc", "content": [{"type": "heading", "content": [{"type": "text", "text": "Plan"}]}, nested]}),
        ("SHEET", {"sheets": [{"name": "One", "cells": {"A1": "Item", "B2": "4", "C2": "=B2*2", "Z9": "far"}}]}),
        ("SLIDES", {"slides": [{"title": "Kickoff", "body": "Hello"}, {"title": "Two", "body": ""}]}),
        ("SLIDES", {"theme": "night", "slides": [{"title": "Cover", "body": "", "layout": "cover", "bg": None}]}),
        ("DOC", {"type": "doc", "content": [{"type": "table", "content": [{"type": "tableRow", "content": [
            {"type": "tableCell", "content": [{"type": "paragraph", "content": [{"type": "text", "text": t}]}]} for t in ("Task", "Owner")
        ]}]}]}),
        ("DOC", {"content": "not a list"}),
    ]
    for kind, content in files:
        made = await client.post("/api/v1/documents", json={"kind": kind, "title": "F", "content": content}, headers=h)
        assert made.status_code == 201
    plain = (await client.get("/api/v1/documents", headers=h)).json()
    assert all(d["preview"] is None for d in plain)
    got = [d["preview"] for d in (await client.get("/api/v1/documents?preview=true", headers=h)).json()]
    assert {"lines": [{"text": "Plan", "heading": True}, {"text": "x" * 90, "heading": False}]} in got
    assert {"lines": []} in got
    assert {"title": "Kickoff", "body": "Hello", "count": 2} in got
    assert {"title": "Cover", "body": "", "count": 1, "theme": "night", "layout": "cover"} in got
    assert {"lines": [{"text": "Task | Owner", "heading": False}]} in got
    sheet = next(p for p in got if "rows" in p)
    assert (sheet["rows"][1][2], sheet["rows"][0][0], sheet["rows"][1][1], len(sheet["rows"]), len(sheet["rows"][0])) == ("", "Item", "4", 9, 5)


@pytest.mark.asyncio
@pytest.mark.parametrize("kind", ["DOC", "SHEET", "SLIDES"])
async def test_only_owner_can_list_and_restore_trashed_document(client, kind):
    _, owner = await _user(client)
    other_id, other = await _user(client)
    root = "/api/v1/documents"
    doc = (await client.post(root, headers=owner, json={"kind": kind, "title": "Draft"})).json()
    url = root + "/" + doc["id"]
    await client.post(url + "/shares", headers=owner, json={"user_id": other_id, "role": "EDIT"})
    assert (await client.delete(url, headers=owner)).status_code == 204
    assert not (await client.get(root + "?trash=true", headers=other)).json()
    assert (await client.post(url + "/restore", headers=other)).status_code == 404
    assert (await client.get(root + "?trash=true", headers=owner)).json()[0]["id"] == doc["id"]
    assert (await client.post(url + "/restore", headers=owner)).status_code == 204
    assert (await client.get(url, headers=owner)).json()["content"] == doc["content"]
