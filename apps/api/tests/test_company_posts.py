"""Company page posts: posts.company_id, published by the organisation's owner/admins."""

import pytest
from httpx import AsyncClient

from tests.org_invites import invitation_id


async def _register(client: AsyncClient, email: str, role: str = "ENGINEER") -> tuple[str, dict[str, str]]:
    resp = await client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "secure-pass-123", "full_name": email.split("@")[0], "role": role},
    )
    body = resp.json()
    return body["user"]["id"], {"Authorization": f"Bearer {body['access_token']}"}


async def _company(client: AsyncClient, email: str) -> tuple[str, dict[str, str]]:
    _, auth = await _register(client, email, "COMPANY")
    resp = await client.post("/api/v1/companies/me", json={"name": "Acme Remote"}, headers=auth)
    assert resp.status_code == 201, resp.text
    return resp.json()["id"], auth


@pytest.mark.asyncio
async def test_owner_publishes_edits_and_deletes_company_posts(client: AsyncClient):
    company_id, owner = await _company(client, "cp-owner@example.com")
    _, stranger = await _register(client, "cp-stranger@example.com")

    created = await client.post(
        f"/api/v1/social/companies/{company_id}/posts",
        json={"content": "We are hiring!", "link_url": "https://acme.example/jobs"},
        headers=owner,
    )
    assert created.status_code == 201, created.text
    post = created.json()
    assert post["company_id"] == company_id
    assert post["company"]["name"] == "Acme Remote"
    assert post["visibility"] == "PUBLIC"

    # Anyone (signed out too) reads the page's posts; only the owner may post.
    listing = await client.get(f"/api/v1/social/companies/{company_id}/posts")
    assert listing.status_code == 200
    assert [p["id"] for p in listing.json()["posts"]] == [post["id"]]
    assert listing.json()["can_post"] is False
    assert (await client.get(f"/api/v1/social/companies/{company_id}/posts", headers=owner)).json()["can_post"]

    # Post-type filters.
    await client.post(f"/api/v1/social/companies/{company_id}/posts", json={"content": "Plain"}, headers=owner)
    links = await client.get(f"/api/v1/social/companies/{company_id}/posts", params={"kind": "link"})
    texts = await client.get(f"/api/v1/social/companies/{company_id}/posts", params={"kind": "text"})
    assert [p["content"] for p in links.json()["posts"]] == ["We are hiring!"]
    assert [p["content"] for p in texts.json()["posts"]] == ["Plain"]

    # Strangers cannot post, edit or delete as the company.
    assert (
        await client.post(f"/api/v1/social/companies/{company_id}/posts", json={"content": "x"}, headers=stranger)
    ).status_code == 403
    assert (
        await client.patch(f"/api/v1/social/posts/{post['id']}", json={"content": "x"}, headers=stranger)
    ).status_code == 403
    assert (await client.delete(f"/api/v1/social/posts/{post['id']}", headers=stranger)).status_code == 403

    # Company posts stay public.
    assert (
        await client.patch(f"/api/v1/social/posts/{post['id']}", json={"visibility": "PRIVATE"}, headers=owner)
    ).status_code == 422
    edited = await client.patch(f"/api/v1/social/posts/{post['id']}", json={"content": "Hiring again"}, headers=owner)
    assert edited.status_code == 200
    assert edited.json()["content"] == "Hiring again"

    # Public SEO page and sitemap carry it like member posts.
    public = await client.get(f"/api/v1/public/posts/{post['id']}")
    assert public.status_code == 200
    assert public.json()["company"]["id"] == company_id
    sitemap = await client.get("/api/v1/public/sitemap-entries", params={"kind": "posts"})
    assert post["id"] in {e["id"] for e in sitemap.json()}

    assert (await client.delete(f"/api/v1/social/posts/{post['id']}", headers=owner)).status_code == 204
    assert (await client.get(f"/api/v1/public/posts/{post['id']}")).status_code == 404


@pytest.mark.asyncio
async def test_company_posts_reach_members_feed_and_admins_can_post(client: AsyncClient):
    company_id, owner = await _company(client, "cp-org-owner@example.com")
    _, member = await _register(client, "cp-org-admin@example.com")
    _, outsider = await _register(client, "cp-org-outsider@example.com")
    unknown = "00000000-0000-0000-0000-000000000001"
    assert (await client.get(f"/api/v1/social/companies/{unknown}/posts")).status_code == 404

    invite = await client.post(
        f"/api/v1/organisations/{company_id}/members",
        json={"email": "cp-org-admin@example.com", "role": "admin"},
        headers=owner,
    )
    assert invite.status_code == 202, invite.text
    invitation = await invitation_id(client, member, company_id)
    accepted = await client.post(f"/api/v1/organisations/invitations/{invitation}/accept", headers=member)
    assert accepted.status_code == 200, accepted.text

    created = await client.post(
        f"/api/v1/social/companies/{company_id}/posts", json={"content": "From the admin"}, headers=member
    )
    assert created.status_code == 201, created.text
    pid = created.json()["id"]

    # Organisation members see it in their network feed and stream...
    owner_feed = await client.get("/api/v1/social/feed", headers=owner)
    assert pid in {p["id"] for p in owner_feed.json()["posts"]}
    stream = await client.get("/api/v1/social/stream", headers=owner)
    tiers = {i["post"]["id"]: i["tier"] for i in stream.json()["items"] if i["type"] == "post"}
    assert tiers.get(pid) == "network"

    # ...everyone else in the public/community stream, attributed to the page.
    out_stream = await client.get("/api/v1/social/stream", headers=outsider)
    posts = [i["post"] for i in out_stream.json()["items"] if i["type"] == "post"]
    assert any(p["id"] == pid and p["company"]["name"] == "Acme Remote" for p in posts)
    public = await client.get("/api/v1/social/posts/public", headers=outsider)
    assert pid in {p["id"] for p in public.json()["posts"]}
