"""The "For you" stream, followed topics and display names."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from auth_support import token_for
from conftest import TestingSessionLocal
from httpx import AsyncClient

from app.domains.auth.models import User, UserRole, display_name, name_from_email
from app.domains.network.models import Connection
from app.domains.social import news
from app.domains.social.models import NewsItem, Post
from app.domains.social.stream import decode_cursor, encode_cursor
from app.domains.tasks.models import JobSource

NOW = datetime.now(UTC)


async def make_user(name: str = "Pat Lee", email: str | None = None) -> User:
    async with TestingSessionLocal() as db:
        u = User(
            id=uuid.uuid4(), auth_subject=str(uuid.uuid4()),
            email=email or f"{uuid.uuid4().hex[:6]}@x.org", full_name=name, role=UserRole.ENGINEER,
        )
        db.add(u)
        await db.commit()
        return u


async def seed_external(n: int, tags: list[str] | None = None, source: str = "NEWS_FEEDS") -> None:
    async with TestingSessionLocal() as db:
        if await db.get(JobSource, source) is None:
            db.add(JobSource(name=source, enabled=True, permission_confirmed=True))
        for i in range(n):
            url = f"https://ext.example/{source}/{uuid.uuid4().hex}"
            published = NOW - timedelta(minutes=i + 1)
            db.add(
                NewsItem(
                    source=source, url=url, url_hash=news.url_hash(url), title=f"Ext {i}",
                    tags=tags or ["misc"], published_at=published, fetched_at=NOW,
                    rank_at=news.rank_at(published, 0), feed_label="Some Blog",
                )
            )
        await db.commit()


async def post(author: User, text: str, visibility: str = "PUBLIC") -> None:
    async with TestingSessionLocal() as db:
        db.add(Post(author_id=author.id, content=text, visibility=visibility))
        await db.commit()


def test_cursor_round_trip_and_rejects_garbage():
    state = {"t": 2, "k": ["2026-01-01T00:00:00+00:00", str(uuid.uuid4())], "p": 3}
    assert decode_cursor(encode_cursor(state)) == state
    with pytest.raises(ValueError, match="invalid cursor"):
        decode_cursor("!!!")


@pytest.mark.asyncio
async def test_public_stream_never_empty(client: AsyncClient):
    body = (await client.get("/api/v1/social/stream")).json()
    assert body["items"] == [{"type": "welcome"}]
    assert body["has_more"] is False
    assert body["personalized"] is False
    assert (await client.get("/api/v1/social/stream", params={"cursor": "%%%"})).status_code == 400


@pytest.mark.asyncio
async def test_member_stream_ranks_network_then_topics_then_trending(client: AsyncClient):
    me, friend, stranger = await make_user(), await make_user("Friend"), await make_user("Stranger")
    async with TestingSessionLocal() as db:
        db.add(Connection(sender_id=me.id, receiver_id=friend.id, status="ACCEPTED"))
        await db.commit()
    await post(friend, "friend post", "CONNECTIONS")
    await post(stranger, "stranger post")
    await post(stranger, "stranger private", "PRIVATE")
    await seed_external(5, ["misc"])
    await seed_external(2, ["rust"])
    h = {"Authorization": f"Bearer {token_for(me)}"}
    r = await client.put("/api/v1/social/topics", json={"topics": ["#Rust", "rust", " "]}, headers=h)
    assert r.json() == {"topics": ["rust"]}
    assert (await client.get("/api/v1/social/topics", headers=h)).json() == {"topics": ["rust"]}

    seen: list[dict] = []
    cursor = None
    for _ in range(10):
        params = {"limit": 3} | ({"cursor": cursor} if cursor else {})
        body = (await client.get("/api/v1/social/stream", params=params, headers=h)).json()
        assert body["items"], (seen, body)
        seen += [i for i in body["items"] if i["type"] in ("post", "external")]
        cursor = body["next_cursor"]
        if not cursor:
            break
    tiers = [i["tier"] for i in seen]
    assert tiers[:2] == ["network", "community"]
    assert tiers[2:4] == ["topics", "topics"]
    assert tiers[4:] == ["trending"] * 5
    assert seen[0]["post"]["content"] == "friend post"
    assert all("private" not in (i.get("post") or {}).get("content", "") for i in seen)
    ids = [i.get("external", {}).get("id") for i in seen if i["type"] == "external"]
    assert len(ids) == len(set(ids)) == 7  # no duplicates across pages
    assert seen[2]["external"]["source"]["label"] == "Some Blog"


@pytest.mark.asyncio
async def test_stream_blends_job_cards(client: AsyncClient):
    from app.domains.jobs.models import JobPost

    async with TestingSessionLocal() as db:
        for i in range(4):
            db.add(JobPost(title=f"Job {i}", slug=f"job-{i}", description="d", company_name="Acme"))
        await db.commit()
    await seed_external(10)
    body = (await client.get("/api/v1/social/stream/public", params={"limit": 10})).json()
    kinds = [i["type"] for i in body["items"]]
    assert kinds.count("external") == 10
    assert "jobs" in kinds
    assert body["items"][kinds.index("jobs")]["jobs"][0]["company_name"] == "Acme"
    # The stream ends with job cards once external posts run out.
    body = (await client.get("/api/v1/social/stream/public", params={"cursor": body["next_cursor"], "limit": 10})).json()
    assert [i["type"] for i in body["items"]] == ["job"] * 4
    assert body["has_more"] is False


@pytest.mark.asyncio
async def test_unconfirmed_and_hidden_items_stay_out(client: AsyncClient):
    await seed_external(1, source="NEWS_RSS_GITLAB")
    async with TestingSessionLocal() as db:
        src = await db.get(JobSource, "NEWS_RSS_GITLAB")
        src.permission_confirmed = False  # type: ignore[union-attr]
        await db.commit()
    body = (await client.get("/api/v1/social/stream")).json()
    assert body["items"] == [{"type": "welcome"}]


# ── names ───────────────────────────────────────────────────────────────────


def test_name_from_email():
    assert name_from_email("jane.doe+jobs@x.org") == "Jane Doe"
    assert name_from_email("j_smith42@x.org") == "Smith"
    assert name_from_email("123@x.org") is None
    assert name_from_email("workos-abc@users.remoteaiplatform.invalid") is None


def test_display_name_replaces_placeholder():
    assert display_name(User(full_name="Member", email="ana.ruiz@x.org")) == "Remote professional"
    assert display_name(User(full_name="Real Name", email="ana.ruiz@x.org")) == "Real Name"
    assert display_name(User(full_name="Member", email="7@x.org")) == "Remote professional"


@pytest.mark.asyncio
async def test_feed_shows_names_not_member(client: AsyncClient):
    author = await make_user("Member", email="sam.okafor@x.org")
    await post(author, "hello")
    body = (await client.get("/api/v1/social/stream")).json()
    assert body["items"][0]["post"]["author"]["full_name"] == "Remote professional"


@pytest.mark.asyncio
async def test_workos_signup_waits_for_verified_profile_name(monkeypatch):
    from app.domains.auth import service, workos_client
    from app.domains.auth.repository import UserRepository
    from app.domains.auth.supabase_auth import SupabaseIdentity

    async def fake_user(_uid: str) -> dict:
        return {"email": "lee.chen@x.org", "email_verified": True}

    monkeypatch.setattr(workos_client, "is_configured", lambda: True)
    monkeypatch.setattr(workos_client, "get_user", fake_user)
    ident = SupabaseIdentity(user_id="user_01", email=None, provider="workos", verify_email_with_provider=True)  # type: ignore[call-arg]
    async with TestingSessionLocal() as db:
        user = await service.AuthService(UserRepository(db)).get_or_create_user(ident)
        assert user.full_name == "Member"
        # An existing placeholder is filled on the next sign-in, from WorkOS when it has a name.
        user.full_name = "Member"
        await db.flush()

        async def named(_uid: str) -> dict:
            return {"first_name": "Lee", "last_name": "Chen-Wu"}

        monkeypatch.setattr(workos_client, "get_user", named)
        service._NAME_LOOKUPS_TRIED.clear()
        again = await service.AuthService(UserRepository(db)).get_or_create_user(ident)
        assert again.full_name == "Lee Chen-Wu"


@pytest.mark.asyncio
async def test_backfill_replaces_derived_names_only(monkeypatch):
    from app.domains.auth import names, workos_client
    from app.domains.auth.models import UserIdentity

    async def profile(subject: str) -> dict:
        return {"first_name": "Real", "last_name": subject}

    monkeypatch.setattr(workos_client, "is_configured", lambda: True)
    monkeypatch.setattr(workos_client, "get_user", profile)
    derived = await make_user("Member", email="kim.park@x.org")
    typed = await make_user("Chosen Name", email="kim.lee@x.org")
    async with TestingSessionLocal() as db:
        db.add(UserIdentity(user_id=derived.id, provider="workos", subject="A"))
        db.add(UserIdentity(user_id=typed.id, provider="workos", subject="B"))
        await db.commit()
        out = await names.backfill_workos_names(db)
        assert out == {"checked": 1, "updated": 1}
        assert (await db.get(User, derived.id)).full_name == "Real A"  # type: ignore[union-attr]
        assert (await db.get(User, typed.id)).full_name == "Chosen Name"  # type: ignore[union-attr]
    monkeypatch.setattr(workos_client, "is_configured", lambda: False)
    async with TestingSessionLocal() as db:
        assert "skipped" in await names.backfill_workos_names(db)
