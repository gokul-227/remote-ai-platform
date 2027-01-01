"""Member analytics (G9): deduplicated daily views, owner excluded, visitors only with a salt,
private posts never counted, and members see counts only."""

import pytest
from httpx import AsyncClient

from app.core.config import settings

BROWSER = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15"


@pytest.fixture
def client(client):
    """These requests stand for a browser that ran the app (F065: crawlers are not counted)."""
    client.headers["user-agent"] = BROWSER
    return client


async def _member(client: AsyncClient, email: str) -> dict[str, str]:
    res = await client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "x", "full_name": "M", "role": "ENGINEER"},
    )
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


@pytest.mark.asyncio
async def test_profile_and_post_views(client: AsyncClient, monkeypatch):
    owner = await _member(client, "an-owner@example.com")
    viewer = await _member(client, "an-viewer@example.com")
    profile = (
        await client.post("/api/v1/engineers/me", headers=owner, json={"headline": "x", "is_public": True})
    ).json()["id"]
    public = (
        await client.post("/api/v1/social/posts", headers=owner, json={"content": "hello", "visibility": "PUBLIC"})
    ).json()["id"]
    private = (
        await client.post("/api/v1/social/posts", headers=owner, json={"content": "secret", "visibility": "PRIVATE"})
    ).json()["id"]

    view = lambda h, kind, tid: client.post("/api/v1/analytics/views", headers=h, json={"kind": kind, "target_id": tid})  # noqa: E731
    for _ in range(3):  # same viewer, same day -> one view
        assert (await view(viewer, "profile", profile)).status_code == 204
    await view(owner, "profile", profile)  # own views do not count
    await view(viewer, "post", public)
    await view(viewer, "post", private)  # private posts are never counted

    monkeypatch.setattr(settings, "VIEW_HASH_SECRET", "")
    await view({}, "profile", profile)  # visitors are not counted without a salt
    monkeypatch.setattr(settings, "VIEW_HASH_SECRET", "salt")
    await view({}, "profile", profile)  # ...and are with one

    me = (await client.get("/api/v1/analytics/me", headers=owner)).json()
    assert me["profile_views"] == {"last_7_days": 2, "last_30_days": 2, "last_90_days": 2}
    assert me["post_views"]["last_30_days"] == 1
    assert me["top_posts"][0]["excerpt"] == "hello"
    assert "viewer" not in str(me)  # counts only, never who

    assert (await client.get("/api/v1/analytics/me")).status_code in (401, 403)
    assert (await client.post("/api/v1/analytics/views", json={"kind": "nope", "target_id": profile})).status_code == 422
