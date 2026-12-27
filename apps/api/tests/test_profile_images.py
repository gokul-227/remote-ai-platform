"""Profile cover and photo: the member's own uploaded images, served only through redirect routes
that re-check ownership, type and (for the cover) that the profile is public."""

import pytest
from httpx import AsyncClient

from app.domains.engineers import images
from tests.test_files_app import FakeStorage, _file, _signup, storage  # noqa: F401

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64


@pytest.fixture
def signed(monkeypatch, storage: FakeStorage) -> FakeStorage:  # noqa: F811
    monkeypatch.setattr(
        images,
        "generate_presigned_url",
        lambda bucket, key, expires_hours=1: f"https://signed.example/{key}?ttl={int(expires_hours * 3600)}",
    )
    return storage


async def _upload(client: AsyncClient, auth: dict[str, str], name: str, data: bytes, mime: str) -> str:
    up = await client.post("/api/v1/files/upload", files=_file(name, data, mime), headers=auth)
    assert up.status_code == 201, up.text
    return up.json()["id"]


@pytest.mark.asyncio
async def test_cover_is_own_image_and_served_only_while_public(client: AsyncClient, signed: FakeStorage):
    me = await _signup(client, "cover-me@example.com")
    other = await _signup(client, "cover-other@example.com")
    image = await _upload(client, me, "cover.png", PNG, "image/png")
    doc = await _upload(client, me, "notes.txt", b"secret", "text/plain")
    theirs = await _upload(client, other, "theirs.png", PNG, "image/png")

    # No profile yet.
    assert (await client.put("/api/v1/engineers/me/cover", json={"file_id": image}, headers=me)).status_code == 404
    profile = (await client.post("/api/v1/engineers/me", json={"headline": "Designer", "is_public": True}, headers=me)).json()
    assert profile["cover_url"] is None

    for bad in (doc, theirs):
        res = await client.put("/api/v1/engineers/me/cover", json={"file_id": bad}, headers=me)
        assert res.status_code == 422
    set_res = await client.put("/api/v1/engineers/me/cover", json={"file_id": image}, headers=me)
    assert set_res.status_code == 200, set_res.text
    cover = set_res.json()["cover_url"]
    assert f"/api/v1/engineers/{profile['id']}/cover?v=" in cover

    # Others see it on the profile, and anyone can load it.
    seen = await client.get(f"/api/v1/engineers/{profile['id']}", headers=other)
    assert seen.json()["cover_url"] == cover
    res = await client.get(f"/api/v1/engineers/{profile['id']}/cover")
    assert res.status_code == 302
    assert res.headers["location"].startswith("https://signed.example/")
    assert "ttl=300" in res.headers["location"]

    # Private profile: not served, and not advertised even to the owner.
    await client.put("/api/v1/engineers/me", json={"is_public": False}, headers=me)
    assert (await client.get(f"/api/v1/engineers/{profile['id']}/cover")).status_code == 404
    assert (await client.get("/api/v1/engineers/me", headers=me)).json()["cover_url"] is None
    await client.put("/api/v1/engineers/me", json={"is_public": True}, headers=me)
    assert (await client.get(f"/api/v1/engineers/{profile['id']}/cover")).status_code == 302

    # A trashed file stops being served; removing the cover clears it.
    assert (await client.delete(f"/api/v1/files/{image}", headers=me)).status_code == 200
    assert (await client.get(f"/api/v1/engineers/{profile['id']}/cover")).status_code == 404
    cleared = await client.put("/api/v1/engineers/me/cover", json={"file_id": None}, headers=me)
    assert cleared.json()["cover_url"] is None


@pytest.mark.asyncio
async def test_photo_is_own_image_and_replaces_avatar(client: AsyncClient, signed: FakeStorage):
    me = await _signup(client, "photo-me@example.com")
    other = await _signup(client, "photo-other@example.com")
    image = await _upload(client, me, "me.jpg", b"\xff\xd8\xff" + b"\x00" * 64, "image/jpeg")
    svg = await _upload(client, me, "me.svg", b"<svg xmlns='http://www.w3.org/2000/svg'/>", "image/svg+xml")
    theirs = await _upload(client, other, "theirs.png", PNG, "image/png")

    for bad in (svg, theirs):
        assert (await client.put("/api/v1/auth/me/photo", json={"file_id": bad}, headers=me)).status_code == 422
    res = await client.put("/api/v1/auth/me/photo", json={"file_id": image}, headers=me)
    assert res.status_code == 200, res.text
    user = res.json()
    assert f"/api/v1/auth/users/{user['id']}/photo?v=" in user["avatar_url"]
    assert (await client.get("/api/v1/auth/me", headers=me)).json()["avatar_url"] == user["avatar_url"]

    served = await client.get(f"/api/v1/auth/users/{user['id']}/photo")
    assert served.status_code == 302
    assert served.headers["location"].startswith("https://signed.example/")

    # Someone else's user id with my file never resolves: ownership is checked per request.
    other_id = (await client.get("/api/v1/auth/me", headers=other)).json()["id"]
    assert (await client.get(f"/api/v1/auth/users/{other_id}/photo")).status_code == 404

    removed = await client.put("/api/v1/auth/me/photo", json={"file_id": None}, headers=me)
    assert removed.json()["avatar_url"] is None
    assert (await client.get(f"/api/v1/auth/users/{user['id']}/photo")).status_code == 404
