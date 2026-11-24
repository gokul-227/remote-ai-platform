"""Company page follows: follow/unfollow, follower count, my followed list, feed ranking."""

import uuid

import pytest
from httpx import AsyncClient

from tests.test_company_posts import _company, _register


@pytest.mark.asyncio
async def test_follow_unfollow_counts_and_list(client: AsyncClient):
    company_id, _owner = await _company(client, "cf-owner@example.com")
    _, fan = await _register(client, "cf-fan@example.com")
    _, other = await _register(client, "cf-other@example.com")

    # Signed out: readable, never following.
    anon = await client.get(f"/api/v1/companies/{company_id}/follow")
    assert anon.status_code == 200
    assert anon.json() == {"company_id": company_id, "following": False, "followers": 0}
    assert (await client.put(f"/api/v1/companies/{company_id}/follow")).status_code in (401, 403)

    first = await client.put(f"/api/v1/companies/{company_id}/follow", headers=fan)
    assert first.status_code == 200, first.text
    assert first.json()["following"] is True
    assert first.json()["followers"] == 1
    # Idempotent.
    again = await client.put(f"/api/v1/companies/{company_id}/follow", headers=fan)
    assert again.json()["followers"] == 1
    await client.put(f"/api/v1/companies/{company_id}/follow", headers=other)
    assert (await client.get(f"/api/v1/companies/{company_id}/follow", headers=fan)).json()["followers"] == 2

    listing = await client.get("/api/v1/companies/following", headers=fan)
    assert listing.status_code == 200
    assert [c["id"] for c in listing.json()] == [company_id]

    gone = await client.delete(f"/api/v1/companies/{company_id}/follow", headers=fan)
    assert gone.json() == {"company_id": company_id, "following": False, "followers": 1}
    assert (await client.get("/api/v1/companies/following", headers=fan)).json() == []

    missing = uuid.uuid4()
    assert (await client.put(f"/api/v1/companies/{missing}/follow", headers=fan)).status_code == 404


@pytest.mark.asyncio
async def test_followed_company_posts_reach_network_feed_and_rank_first(client: AsyncClient):
    company_id, owner = await _company(client, "cf-feed-owner@example.com")
    _, fan = await _register(client, "cf-feed-fan@example.com")
    _, stranger = await _register(client, "cf-feed-stranger@example.com")

    page_post = (
        await client.post(f"/api/v1/social/companies/{company_id}/posts", json={"content": "Page news"}, headers=owner)
    ).json()
    # A newer general public post by a stranger.
    public_post = (await client.post("/api/v1/social/posts", json={"content": "Hello"}, headers=stranger)).json()

    # Before following: not in my network feed.
    feed = await client.get("/api/v1/social/feed", headers=fan)
    assert page_post["id"] not in {p["id"] for p in feed.json()["posts"]}

    await client.put(f"/api/v1/companies/{company_id}/follow", headers=fan)

    feed = await client.get("/api/v1/social/feed", headers=fan)
    assert page_post["id"] in {p["id"] for p in feed.json()["posts"]}

    stream = await client.get("/api/v1/social/stream", headers=fan)
    posts = [(i["post"]["id"], i["tier"]) for i in stream.json()["items"] if i["type"] == "post"]
    ids = [p for p, _ in posts]
    assert (page_post["id"], "network") in posts
    assert (public_post["id"], "community") in posts
    assert ids.index(page_post["id"]) < ids.index(public_post["id"])
