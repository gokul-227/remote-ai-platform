"""In-app browser library: bookmarks, private history and downloads."""

import io

import pytest
from httpx import AsyncClient
from test_files_app import FakeStorage, storage  # noqa: F401  (fixture)

B = "/api/v1/browser"


async def _signup(client: AsyncClient, email: str) -> dict[str, str]:
    res = await client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "x", "full_name": "B", "role": "ENGINEER"},
    )
    assert res.status_code == 200, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


@pytest.mark.asyncio
async def test_library_requires_sign_in(client: AsyncClient):
    for path in ("/bookmarks", "/history", "/downloads"):
        assert (await client.get(B + path)).status_code == 401


@pytest.mark.asyncio
async def test_bookmarks_crud_http_only_and_private(client: AsyncClient):
    me = await _signup(client, "bm-me@example.com")
    other = await _signup(client, "bm-other@example.com")
    for bad in ("javascript:alert(1)", "data:text/html,x", "ftp://example.com", ""):
        res = await client.post(B + "/bookmarks", json={"title": "x", "url": bad}, headers=me)
        assert res.status_code == 422, bad
    made = await client.post(
        B + "/bookmarks",
        json={"title": " Docs ", "url": "example.com/docs", "folder": "Work"},
        headers=me,
    )
    assert made.status_code == 201, made.text
    bm = made.json()
    assert bm["url"] == "https://example.com/docs"
    assert bm["title"] == "Docs"
    assert bm["folder"] == "Work"

    # Another member can neither see nor change it.
    assert (await client.get(B + "/bookmarks", headers=other)).json() == []
    path = f"{B}/bookmarks/{bm['id']}"
    assert (await client.patch(path, json={"title": "z"}, headers=other)).status_code == 404
    assert (await client.delete(path, headers=other)).status_code == 404

    bad = await client.patch(path, json={"url": "javascript:x"}, headers=me)
    assert bad.status_code == 422
    upd = await client.patch(path, json={"title": "API docs", "folder": ""}, headers=me)
    assert upd.status_code == 200
    assert upd.json()["title"] == "API docs"
    assert upd.json()["folder"] is None
    assert [b["id"] for b in (await client.get(B + "/bookmarks", headers=me)).json()] == [bm["id"]]
    assert (await client.delete(path, headers=me)).status_code == 204
    assert (await client.get(B + "/bookmarks", headers=me)).json() == []


@pytest.mark.asyncio
async def test_history_search_delete_and_clear(client: AsyncClient, monkeypatch):
    from app.domains.browser import library

    monkeypatch.setattr(library, "MAX_HISTORY", 3)
    me = await _signup(client, "hist-me@example.com")
    other = await _signup(client, "hist-other@example.com")
    assert (
        await client.post(B + "/history", json={"url": "file:///etc/passwd"}, headers=me)
    ).status_code == 422
    for url, title in [
        ("https://a.example/1", "Alpha"),
        ("https://b.example/2", "Beta guide"),
        ("https://c.example/3", None),
        ("https://d.example/4", "Delta"),
    ]:
        res = await client.post(B + "/history", json={"url": url, "title": title}, headers=me)
        assert res.status_code == 201
    await client.post(B + "/history", json={"url": "https://x.example"}, headers=other)

    rows = (await client.get(B + "/history", headers=me)).json()
    assert len(rows) == 3  # trimmed to the newest MAX_HISTORY
    assert "https://a.example/1" not in {r["url"] for r in rows}
    found = (await client.get(B + "/history", params={"q": "GUIDE"}, headers=me)).json()
    assert [r["url"] for r in found] == ["https://b.example/2"]
    assert (await client.get(B + "/history", params={"q": "c.example"}, headers=me)).json()

    entry = found[0]["id"]
    assert (await client.delete(f"{B}/history/{entry}", headers=other)).status_code == 404
    assert (await client.delete(f"{B}/history/{entry}", headers=me)).status_code == 204
    assert len((await client.get(B + "/history", headers=me)).json()) == 2

    assert (await client.delete(B + "/history", headers=me)).status_code == 204
    assert (await client.get(B + "/history", headers=me)).json() == []
    # Clearing one member's history never touches another's.
    assert len((await client.get(B + "/history", headers=other)).json()) == 1


@pytest.mark.asyncio
async def test_downloads_link_own_files_only(
    client: AsyncClient,
    storage: FakeStorage,  # noqa: F811
):
    me = await _signup(client, "dl-me@example.com")
    other = await _signup(client, "dl-other@example.com")
    up = await client.post(
        "/api/v1/files/upload",
        files={"file": ("report.pdf", io.BytesIO(b"%PDF-1.4 x"), "application/pdf")},
        headers=me,
    )
    assert up.status_code == 201, up.text
    fid = up.json()["id"]

    stolen = await client.post(B + "/downloads", json={"file_id": fid}, headers=other)
    assert stolen.status_code == 404
    bad = await client.post(
        B + "/downloads", json={"file_id": fid, "source_url": "javascript:x"}, headers=me
    )
    assert bad.status_code == 422
    rec = await client.post(
        B + "/downloads",
        json={"file_id": fid, "source_url": "https://example.com/report.pdf"},
        headers=me,
    )
    assert rec.status_code == 201, rec.text
    assert rec.json()["name"] == "report.pdf"
    again = await client.post(B + "/downloads", json={"file_id": fid}, headers=me)
    assert again.json()["id"] == rec.json()["id"]  # one record per file
    assert again.json()["source_url"] == "https://example.com/report.pdf"

    listed = (await client.get(B + "/downloads", headers=me)).json()
    assert [d["file_id"] for d in listed] == [fid]
    assert (await client.get(B + "/downloads", headers=other)).json() == []

    # Trashed files drop out of the list.
    assert (await client.delete(f"/api/v1/files/{fid}", headers=me)).status_code == 200
    assert (await client.get(B + "/downloads", headers=me)).json() == []
    assert (await client.post(f"/api/v1/files/{fid}/restore", headers=me)).status_code == 200

    did = rec.json()["id"]
    assert (await client.delete(f"{B}/downloads/{did}", headers=other)).status_code == 404
    assert (await client.delete(f"{B}/downloads/{did}", headers=me)).status_code == 204
    assert (await client.get(B + "/downloads", headers=me)).json() == []
    assert (await client.get(f"/api/v1/files/{fid}", headers=me)).status_code == 200
