"""Public pages expose only what members made public; suspended accounts never appear."""

import uuid

import pytest
from conftest import TestingSessionLocal
from httpx import AsyncClient

from app.domains.auth.models import User, UserRole
from app.domains.engineers.models import EngineerProfile
from app.domains.social.models import Post


async def _member(public: bool = True, active: bool = True) -> tuple[User, EngineerProfile]:
    async with TestingSessionLocal() as db:
        user = User(email=f"p_{uuid.uuid4().hex[:8]}@example.com", full_name="Pat Public", role=UserRole.ENGINEER)
        user.is_active = active
        db.add(user)
        await db.flush()
        profile = EngineerProfile(user_id=user.id, headline="Data engineer", is_public=public)
        db.add(profile)
        await db.commit()
        return user, profile


async def _post(author: User, visibility: str) -> uuid.UUID:
    async with TestingSessionLocal() as db:
        post = Post(author_id=author.id, content="Hello world", visibility=visibility)
        db.add(post)
        await db.commit()
        return post.id


@pytest.mark.asyncio
async def test_public_post_is_readable_without_sign_in(client: AsyncClient):
    user, profile = await _member()
    pid = await _post(user, "PUBLIC")
    r = await client.get(f"/api/v1/public/posts/{pid}")
    assert r.status_code == 200
    assert r.json()["author"] == {"name": "Pat Public", "headline": "Data engineer", "profile_id": str(profile.id)}


@pytest.mark.asyncio
async def test_private_content_and_suspended_accounts_stay_hidden(client: AsyncClient):
    user, _ = await _member()
    hidden = await _post(user, "CONNECTIONS")
    assert (await client.get(f"/api/v1/public/posts/{hidden}")).status_code == 404
    gone, gone_profile = await _member(active=False)
    gone_post = await _post(gone, "PUBLIC")
    assert (await client.get(f"/api/v1/public/posts/{gone_post}")).status_code == 404
    private, private_profile = await _member(public=False)
    people = {e["id"] for e in (await client.get("/api/v1/public/sitemap-entries?kind=people")).json()}
    assert str(private_profile.id) not in people
    assert str(gone_profile.id) not in people
    posts = {e["id"] for e in (await client.get("/api/v1/public/sitemap-entries?kind=posts")).json()}
    assert str(hidden) not in posts
    assert str(gone_post) not in posts


@pytest.mark.asyncio
async def test_private_profile_author_is_shown_by_name_only(client: AsyncClient):
    user, _ = await _member(public=False)
    pid = await _post(user, "PUBLIC")
    author = (await client.get(f"/api/v1/public/posts/{pid}")).json()["author"]
    assert author == {"name": "Pat Public", "headline": None, "profile_id": None}


@pytest.mark.asyncio
async def test_sitemap_counts_match_public_entry_visibility(client: AsyncClient):
    from datetime import UTC, datetime

    from app.domains.companies.models import CompanyProfile
    from app.domains.jobs.models import JobPost

    public, _ = await _member()
    private, _ = await _member(public=False)
    suspended, _ = await _member(active=False)
    await _post(public, "PUBLIC")
    await _post(public, "CONNECTIONS")
    await _post(private, "PUBLIC")
    await _post(suspended, "PUBLIC")
    async with TestingSessionLocal() as db:
        db.add_all([
            CompanyProfile(user_id=public.id, name="Visible"),
            CompanyProfile(user_id=suspended.id, name="Suspended"),
        ])
        for flags in ({}, {"is_active": False}, {"is_deleted": True}, {"expired_at": datetime.now(UTC)}):
            db.add(JobPost(title="Role", slug=uuid.uuid4().hex, description="Build and maintain remote collaboration tools for engineering teams.", company_name="C", source="DIRECT", **flags))
        await db.commit()
    response = await client.get("/api/v1/public/sitemap-counts")
    assert response.status_code == 200
    counts = response.json()
    assert counts == {"jobs": 1, "people": 1, "companies": 1, "posts": 2}
    assert response.headers["cache-control"] == "public, max-age=900"
    for kind in ("people", "companies", "posts"):
        entries = (await client.get(f"/api/v1/public/sitemap-entries?kind={kind}")).json()
        assert len(entries) == counts[kind]
    jobs = (await client.get("/api/v1/jobs/sitemap-entries")).json()
    assert len(jobs) == counts["jobs"]


@pytest.mark.asyncio
async def test_public_previews_and_community_visibility(client: AsyncClient):
    from datetime import UTC, datetime, timedelta

    from app.domains.companies.models import CompanyProfile
    from app.domains.events.models import Event
    from app.domains.groups.models import Group

    member, profile = await _member()
    _, hidden = await _member(public=False)
    _, disabled = await _member(active=False)
    async with TestingSessionLocal() as db:
        company = CompanyProfile(name="Company", user_id=member.id)
        groups = [Group(name=s, slug=s, owner_id=member.id, is_private=s == "hidden") for s in ("open", "hidden")]
        db.add_all([company, *groups])
        await db.flush()
        events = [
            Event(title=g.name, group_id=g.id, organizer_id=member.id, starts_at=datetime.now(UTC) + timedelta(days=1),
                  description="Review open source projects with the engineering community.",
                  online_url="https://example.org/private")
            for g in groups
        ]
        db.add_all(events)
        await db.commit()
    base = "/api/v1/public"
    for kind, obj in (("people", profile), ("companies", company), ("groups", groups[0]), ("events", events[0])):
        res = await client.get(f"{base}/preview/{kind}/{obj.id}")
        assert res.status_code == 200
        assert set(res.json()) == {"title", "subtitle", "description", "starts_at", "ends_at"}
        assert "private" not in res.text
    for kind, obj in (("people", hidden), ("people", disabled), ("groups", groups[1]), ("events", events[1])):
        assert (await client.get(f"{base}/preview/{kind}/{obj.id}")).status_code == 404
    for kind in ("groups", "events"):
        assert len((await client.get(f"{base}/sitemap-entries?kind={kind}")).json()) == 1


@pytest.mark.asyncio
async def test_event_share_link_follows_group_owner_visibility(client: AsyncClient):
    from datetime import UTC, datetime

    from app.domains.events.models import Event
    from app.domains.groups.models import Group

    organizer, _ = await _member()
    owner, _ = await _member(active=False)
    async with TestingSessionLocal() as db:
        group = Group(name="Former group", slug="former", owner_id=owner.id)
        db.add(group)
        await db.flush()
        event = Event(title="Meetup", organizer_id=organizer.id, group_id=group.id,
                      starts_at=datetime.now(UTC))
        db.add(event)
        await db.commit()
    assert (await client.get(f"/api/v1/events/{event.id}")).json()["public_page"] is False
    assert (await client.get(f"/api/v1/public/preview/events/{event.id}")).status_code == 404


@pytest.mark.asyncio
async def test_group_detail_only_offers_live_public_pages(client: AsyncClient, auth_headers: dict[str, str]):
    from app.domains.groups.models import Group

    active, _ = await _member()
    suspended, _ = await _member(active=False)
    async with TestingSessionLocal() as db:
        groups = [Group(name=slug, slug=slug, owner_id=owner) for slug, owner in (
            ("available", active.id), ("inactive", suspended.id), ("orphan", None),
        )]
        db.add_all(groups)
        await db.commit()
    for group in groups:
        detail = await client.get(f"/api/v1/groups/{group.id}", headers=auth_headers)
        page = await client.get(f"/api/v1/public/preview/groups/{group.id}")
        assert detail.status_code == 200
        assert detail.json()["public_page"] is (group.slug == "available")
        assert detail.json()["public_page"] is (page.status_code == 200)

@pytest.mark.asyncio
async def test_event_inventory_preserves_direct_links(client: AsyncClient):
    from datetime import UTC, datetime, timedelta

    from app.domains.events.models import Event

    organizer, _ = await _member()
    now = datetime.now(UTC)
    description = "Bring a project to discuss with other remote engineers."
    async with TestingSessionLocal() as db:
        events = [Event(title="Meetup", organizer_id=organizer.id,
                        starts_at=now + timedelta(days=day), description=body)
                  for day, body in [(-1, description), (1, "Short"), (1, description)]]
        db.add_all(events)
        await db.commit()
    entries = await client.get("/api/v1/public/sitemap-entries?kind=events")
    assert [row["id"] for row in entries.json()] == [str(events[-1].id)]
    for event in events:
        assert (await client.get(f"/api/v1/public/preview/events/{event.id}")).status_code == 200


@pytest.mark.asyncio
async def test_public_community_lists_only_public_groups_and_upcoming_events(client: AsyncClient):
    from datetime import UTC, datetime, timedelta

    from app.domains.events.models import Event
    from app.domains.groups.models import Group

    member, _ = await _member()
    gone, _ = await _member(active=False)
    async with TestingSessionLocal() as db:
        groups = [
            Group(name="Open circle", slug=f"o{uuid.uuid4().hex[:6]}", owner_id=member.id, member_count=5),
            Group(name="Secret circle", slug=f"s{uuid.uuid4().hex[:6]}", owner_id=member.id, is_private=True),
            Group(name="Gone circle", slug=f"g{uuid.uuid4().hex[:6]}", owner_id=gone.id),
        ]
        db.add_all(groups)
        await db.flush()
        soon = datetime.now(UTC) + timedelta(days=2)
        text = "A friendly monthly meetup for remote professionals to share what they are building."
        db.add_all([
            Event(title="Upcoming open", organizer_id=member.id, starts_at=soon, description=text),
            Event(title="In secret group", organizer_id=member.id, group_id=groups[1].id, starts_at=soon, description=text),
            Event(title="Already over", organizer_id=member.id, starts_at=soon - timedelta(days=10), description=text),
            Event(title="Cancelled", organizer_id=member.id, starts_at=soon, description=text, is_cancelled=True),
        ])
        await db.commit()
    res = await client.get("/api/v1/public/community")
    assert res.status_code == 200, res.text
    body = res.json()
    assert [g["name"] for g in body["groups"]] == ["Open circle"]
    assert body["groups"][0]["member_count"] == 5
    assert [e["title"] for e in body["events"]] == ["Upcoming open"]
    assert "Secret" not in res.text
    assert "organizer" not in res.text
