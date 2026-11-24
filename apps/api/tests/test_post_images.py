"""Post images: uploaded through /files/upload, served only for PUBLIC posts via a redirect."""

import pytest
from httpx import AsyncClient

from app.domains.social import router as social_router
from tests.test_company_posts import _company
from tests.test_files_app import FakeStorage, _file, _signup, storage  # noqa: F401

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64


@pytest.fixture
def signed(monkeypatch, storage: FakeStorage) -> FakeStorage:  # noqa: F811
    monkeypatch.setattr(
        social_router,
        "generate_presigned_url",
        lambda bucket, key, expires_hours=1: f"https://signed.example/{key}?ttl={int(expires_hours * 3600)}",
    )
    return storage


async def _upload(client: AsyncClient, auth: dict[str, str], name: str, data: bytes, mime: str) -> str:
    up = await client.post("/api/v1/files/upload", files=_file(name, data, mime), headers=auth)
    assert up.status_code == 201, up.text
    return up.json()["id"]


@pytest.mark.asyncio
async def test_member_post_image_is_served_only_while_public(client: AsyncClient, signed: FakeStorage):
    me = await _signup(client, "pi-member@example.com")
    other = await _signup(client, "pi-other@example.com")
    image = await _upload(client, me, "pic.png", PNG, "image/png")
    doc = await _upload(client, me, "notes.txt", b"secret", "text/plain")
    theirs = await _upload(client, other, "theirs.png", PNG, "image/png")

    # Only my own raster images, only on public posts.
    for body in (
        {"content": "x", "image_file_id": doc},
        {"content": "x", "image_file_id": theirs},
        {"content": "x", "image_file_id": image, "visibility": "CONNECTIONS"},
    ):
        assert (await client.post("/api/v1/social/posts", json=body, headers=me)).status_code == 422

    created = await client.post("/api/v1/social/posts", json={"content": "Look", "image_file_id": image}, headers=me)
    assert created.status_code == 201, created.text
    post = created.json()
    assert post["image_url"].endswith(f"/api/v1/social/posts/{post['id']}/image")

    # Signed out: a redirect to a short-lived signed link.
    res = await client.get(f"/api/v1/social/posts/{post['id']}/image")
    assert res.status_code == 302
    assert res.headers["location"].startswith("https://signed.example/")
    assert "ttl=300" in res.headers["location"]

    # Shown in the public page payload and the image filter of the feed.
    public = await client.get(f"/api/v1/public/posts/{post['id']}")
    assert public.json()["image_url"] == post["image_url"]

    # Not public any more: the image is no longer reachable.
    await client.patch(f"/api/v1/social/posts/{post['id']}", json={"visibility": "CONNECTIONS"}, headers=me)
    assert (await client.get(f"/api/v1/social/posts/{post['id']}/image")).status_code == 404

    # A post without an uploaded image, and a trashed file, are 404 too.
    plain = (await client.post("/api/v1/social/posts", json={"content": "plain"}, headers=me)).json()
    assert (await client.get(f"/api/v1/social/posts/{plain['id']}/image")).status_code == 404
    again = (
        await client.post("/api/v1/social/posts", json={"content": "again", "image_file_id": image}, headers=me)
    ).json()
    assert (await client.get(f"/api/v1/social/posts/{again['id']}/image")).status_code == 302
    assert (await client.delete(f"/api/v1/files/{image}", headers=me)).status_code == 200
    assert (await client.get(f"/api/v1/social/posts/{again['id']}/image")).status_code == 404


@pytest.mark.asyncio
async def test_company_post_image(client: AsyncClient, signed: FakeStorage):
    company_id, owner = await _company(client, "pi-company@example.com")
    image = await _upload(client, owner, "logo.webp", b"RIFF\x00\x00\x00\x00WEBPVP8 " + b"\x00" * 32, "image/webp")
    created = await client.post(
        f"/api/v1/social/companies/{company_id}/posts",
        json={"content": "Team photo", "image_file_id": image},
        headers=owner,
    )
    assert created.status_code == 201, created.text
    post = created.json()
    assert (await client.get(f"/api/v1/social/posts/{post['id']}/image")).status_code == 302
    images = await client.get(f"/api/v1/social/companies/{company_id}/posts", params={"kind": "image"})
    assert [p["id"] for p in images.json()["posts"]] == [post["id"]]
    texts = await client.get(f"/api/v1/social/companies/{company_id}/posts", params={"kind": "text"})
    assert texts.json()["posts"] == []
