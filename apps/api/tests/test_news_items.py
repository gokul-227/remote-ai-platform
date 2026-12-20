"""External reading: parsing, robots, dedup, retention, scheduling, endpoints."""

import json
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx
import pytest
from auth_support import token_for
from conftest import TestingSessionLocal
from httpx import AsyncClient
from sqlalchemy import select

from app.domains.auth.models import User, UserRole
from app.domains.social import news
from app.domains.social.models import NewsFeed, NewsItem
from app.domains.tasks.models import JobImportCheckpoint, JobSource, TaskRun
from app.domains.tasks.service import TaskService

FIX = Path(__file__).parent / "fixtures" / "news"
NOW = datetime.now(UTC)
RECENT = (NOW - timedelta(days=2)).strftime("%Y-%m-%dT%H:%M:%SZ")


def devto_body() -> str:
    """The fixture, re-dated to two days ago (stored items must be < 30 days old)."""
    return (FIX / "devto.json").read_text().replace("2026-11-10T09:00:00Z", RECENT)


def _resp(url: str, status: int = 200, body: bytes | str = b"", ctype: str = "application/json"):
    content = body.encode() if isinstance(body, str) else body
    return httpx.Response(status, content=content, headers={"content-type": ctype}, request=httpx.Request("GET", url))


def fake_fetch(routes: dict[str, tuple[int, bytes | str]]):
    calls: list[str] = []

    async def fetch(url: str, headers: dict | None = None) -> httpx.Response:
        calls.append(url)
        for prefix, (status, body) in routes.items():
            if url.startswith(prefix):
                return _resp(url, status, body)
        return _resp(url, 404, "")

    fetch.calls = calls  # type: ignore[attr-defined]
    return fetch


HN = "https://hacker-news.firebaseio.com/v0"


def hn_routes(stories: list[dict]) -> dict[str, tuple[int, str]]:
    routes: dict[str, tuple[int, str]] = {
        f"{HN}/newstories.json": (200, json.dumps([s["id"] for s in stories])),
        f"{HN}/topstories.json": (200, json.dumps([stories[0]["id"]])),
        "https://hacker-news.firebaseio.com/robots.txt": (
            200,
            "User-agent: *\nAllow: /*.json$\nAllow: /*.json?*$\nDisallow: /",
        ),
    }
    for s in stories:
        routes[f"{HN}/item/{s['id']}.json"] = (200, json.dumps(s))
    return routes


def hn_story(i: int, url: str | None = None, **kw) -> dict:
    return {
        "id": i, "type": "story", "by": "pg", "title": f"Story {i}", "url": url,
        "time": int((NOW - timedelta(hours=1)).timestamp()), "score": 10,
        "text": "MEMBER TEXT MUST NOT BE STORED", **kw,
    }


# ── pure parsing ────────────────────────────────────────────────────────────


def test_canonical_url_strips_tracking_and_rejects_non_web():
    assert news.canonical_url("https://Example.org/a/?utm_source=x&id=2#frag") == "https://example.org/a?id=2"
    assert news.canonical_url("javascript:alert(1)") is None
    assert news.canonical_url("ftp://x.org/a") is None


def test_parse_devto_keeps_only_title_excerpt_link():
    rows = json.loads(devto_body())
    rows[0]["user"] = {"name": "Ada"}
    rows[0]["cover_image"] = "https://media.dev.to/cover.png"
    rows[0]["public_reactions_count"] = 12
    items = news.parse_devto(rows)
    assert len(items) == 1
    item = items[0]
    assert item.title == "Async standups that work"
    assert item.url == "https://example.org/blog/async-standups"
    assert item.excerpt == "How a distributed team replaced its daily call."
    assert item.discussion_url == "https://dev.to/someone/async-standups-1a2b"
    assert "FULL TEXT" not in json.dumps(item.__dict__, default=str)
    assert item.tags == ["remote", "productivity"]
    assert (item.author, item.image_url, item.score) == ("Ada", "https://media.dev.to/cover.png", 12)


def test_parse_hn_item_never_copies_member_text():
    item = news.parse_hn_item(hn_story(5))
    assert item is not None
    assert item.url == "https://news.ycombinator.com/item?id=5"  # Ask HN: links to the discussion
    assert item.excerpt is None
    assert item.author == "pg"
    assert "MEMBER TEXT" not in json.dumps(item.__dict__, default=str)
    assert news.parse_hn_item(hn_story(6, dead=True)) is None
    assert news.parse_hn_item({"type": "comment"}) is None


def test_parse_mastodon_respects_opt_outs():
    base = {
        "id": "1", "url": "https://m.example/@a/1", "created_at": RECENT, "visibility": "public",
        "content": "<p>Hiring <b>remote</b> Rust folks</p>", "tags": [{"name": "Rust"}],
        "account": {"display_name": "A", "bot": False, "discoverable": True},
        "card": {"image": "https://cdn.example/og.png"}, "favourites_count": 2, "reblogs_count": 1,
    }
    rows = [
        base,
        {**base, "id": "2", "url": "https://m.example/@b/2", "account": {"bot": True}},
        {**base, "id": "3", "url": "https://m.example/@c/3", "account": {"discoverable": False}},
        {**base, "id": "4", "url": "https://m.example/@d/4", "account": {"noindex": True}},
        {**base, "id": "5", "url": "https://m.example/@e/5", "visibility": "unlisted"},
        {**base, "id": "6", "url": "https://m.example/@f/6", "sensitive": True},
        {**base, "id": "7", "reblog": {"id": "1"}},
        {**base, "id": "8", "url": "https://m.example/@g/8", "in_reply_to_id": "99"},
        {**base, "id": "9", "url": "https://m.example/@h/9", "content": "<p>@quietsnail I agree</p>"},
    ]
    items = news.parse_mastodon(rows)
    assert [i.url for i in items] == ["https://m.example/@a/1"]
    assert items[0].image_url == "https://cdn.example/og.png"
    assert items[0].tags == ["rust"]
    assert items[0].score == 3
    assert items[0].author == "A"


def test_parse_feed_atom_and_rss_without_entities():
    atom = news.parse_feed((FIX / "feed.atom").read_bytes())
    assert len(atom) == 1
    assert atom[0].url == "https://blog.example.com/handbook-first"
    assert "root:" not in (atom[0].excerpt or "")
    assert atom[0].tags == ["remote"]
    rss = news.parse_feed((FIX / "feed.rss").read_bytes())
    assert rss[0].excerpt == "A short summary."
    assert rss[0].published_at == datetime(2026, 11, 11, 8, tzinfo=UTC)
    assert news.parse_feed(b"not xml") == []


def test_parse_feed_media_image_and_author():
    body = b"""<?xml version="1.0"?><rss xmlns:media="http://search.yahoo.com/mrss/"
      xmlns:dc="http://purl.org/dc/elements/1.1/"><channel><item><title>T</title>
      <link>https://e.org/p</link><dc:creator>Grace</dc:creator>
      <media:content url="https://e.org/i.jpg" medium="image"/></item>
      <item><title>U</title><link>https://e.org/q</link>
      <enclosure url="http://e.org/insecure.jpg" type="image/jpeg"/></item></channel></rss>"""
    items = news.parse_feed(body)
    assert (items[0].author, items[0].image_url) == ("Grace", "https://e.org/i.jpg")
    assert items[1].image_url is None  # http images are never stored


def test_discover_feed_links():
    page = '<head><link rel="alternate" type="application/rss+xml" href="/blog/feed.xml"><link rel=stylesheet href=x.css></head>'
    assert news.discover_feed_links(page, "https://acme.example/") == ["https://acme.example/blog/feed.xml"]


def test_excerpt_is_short():
    out = news.plain_excerpt("word " * 200)
    assert out is not None
    assert len(out) <= news.EXCERPT_MAX <= 300


def test_seed_list_is_large_and_valid():
    feeds = news.seed_feeds()
    assert len(feeds) >= 250
    urls = [news.canonical_url(f["url"]) for f in feeds]
    assert all(urls)
    assert len(set(urls)) == len(urls)
    assert news.load_seed()["mastodon"]["hashtags"]


def test_robots_wildcards_and_groups():
    r = news.Robots("User-agent: *\nAllow: /*.json$\nDisallow: /")
    assert r.can_fetch("https://x/v0/item/1.json")
    assert not r.can_fetch("https://x/v0/")
    r = news.Robots("User-agent: *\nDisallow: /feed\n\nUser-agent: RemoteAIPlatform-Reader\nDisallow: /private")
    assert r.can_fetch("https://a/feed")
    assert not r.can_fetch("https://a/private/x")


@pytest.mark.asyncio
async def test_robots_rules():
    assert await news.robots_allows("https://a.org/feed", fake_fetch({}))  # 404 robots
    deny = fake_fetch({"https://a.org/robots.txt": (200, "User-agent: *\nDisallow: /feed")})
    assert not await news.robots_allows("https://a.org/feed", deny)
    down = fake_fetch({"https://a.org/robots.txt": (503, "")})
    assert not await news.robots_allows("https://a.org/feed", down)


# ── importing ───────────────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_import_dedups_across_sources_and_prunes():
    routes = {"https://dev.to/api": (200, devto_body())}
    routes |= hn_routes([hn_story(10, "https://EXAMPLE.org/blog/async-standups/"), hn_story(11, "https://hn.example/x")])
    fetch = fake_fetch(routes)
    async with TestingSessionLocal() as db:
        first = await news.import_news(db, "NEWS_DEVTO", fetch, delay=0)
        assert first["saved"] == 1
        again = await news.import_news(db, "NEWS_DEVTO", fetch, delay=0, cursor=first["cursor"])
        assert again["saved"] == 0
        # HN links to the same article (different case, trailing slash): deduplicated.
        hn_stats = await news.import_news(db, "NEWS_HN", fetch, delay=0)
        assert hn_stats["saved"] == 1
        assert hn_stats["cursor"]["hn_max_id"] == 11
        rows = (await db.execute(select(NewsItem).order_by(NewsItem.title))).scalars().all()
        assert len(rows) == 2
        rows[0].published_at = NOW - timedelta(days=31)
        await db.commit()
        assert await news.prune(db) == 1
        assert await news.purge_source(db, "NEWS_HN") >= 0
    with pytest.raises(ValueError, match="unknown news source"):
        async with TestingSessionLocal() as db:
            await news.import_news(db, "NEWS_UNKNOWN", fetch)


@pytest.mark.asyncio
async def test_old_and_blocked_items_are_not_stored():
    from app.domains.social.models import NewsBlock

    items = [
        news.ParsedItem("Old", "https://a.example/old", None, NOW - timedelta(days=40), []),
        news.ParsedItem("Blocked", "https://sub.spam.example/x", None, NOW, []),
        news.ParsedItem("Fine", "https://a.example/new", None, NOW, []),
    ]
    async with TestingSessionLocal() as db:
        db.add(NewsBlock(domain="spam.example", reason="spam"))
        await db.commit()
        assert await news.store_items(db, "NEWS_FEEDS", items) == 1


@pytest.mark.asyncio
async def test_feeds_source_polls_seeded_feeds_politely(monkeypatch):
    monkeypatch.setattr(
        news,
        "seed_feeds",
        lambda: [{"label": "Blog A", "url": "https://a.example/feed", "category": "engineering"}],
    )
    rss = (FIX / "feed.rss").read_text().replace("Tue, 11 Nov 2026 08:00:00 GMT", NOW.strftime("%a, %d %b %Y %H:%M:%S GMT"))
    fetch = fake_fetch({"https://a.example/feed": (200, rss)})
    async with TestingSessionLocal() as db:
        stats = await news.import_news(db, "NEWS_FEEDS", fetch, delay=0)
        assert stats["saved"] == 1
        item = (await db.execute(select(NewsItem))).scalar_one()
        assert item.feed_label == "Blog A"
        assert item.source == "NEWS_FEEDS"
        feed = (await db.execute(select(NewsFeed))).scalar_one()
        assert feed.next_fetch_at is not None
        assert feed.consecutive_failures == 0
        # Not due again yet: nothing fetched.
        assert (await news.import_news(db, "NEWS_FEEDS", fetch, delay=0))["fetched"] == 0


@pytest.mark.asyncio
async def test_failing_feed_backs_off():
    async with TestingSessionLocal() as db:
        db.add(NewsFeed(url="https://b.example/feed", url_hash=news.url_hash("https://b.example/feed"), label="B"))
        await db.commit()
        await news.import_news(db, "NEWS_FEEDS", fake_fetch({}), delay=0)
        feed = (await db.execute(select(NewsFeed).where(NewsFeed.label == "B"))).scalar_one()
        assert feed.consecutive_failures == 1
        assert feed.last_error


@pytest.mark.asyncio
async def test_mastodon_import(monkeypatch):
    monkeypatch.setattr(news, "load_seed", lambda: {"mastodon": {"instances": ["m.example"], "hashtags": ["rust"]}})
    status = {
        "id": "9", "url": "https://m.example/@a/9", "created_at": RECENT, "visibility": "public",
        "content": "<p>Remote Rust role</p>", "account": {"display_name": "A"},
    }
    fetch = fake_fetch({"https://m.example/api/v1/timelines/tag/rust": (200, json.dumps([status]))})
    async with TestingSessionLocal() as db:
        stats = await news.import_news(db, "NEWS_MASTODON", fetch, delay=0)
    assert stats["saved"] == 1
    assert stats["cursor"]["since"]["m.example#rust"] == "9"


@pytest.mark.asyncio
async def test_discovery_finds_company_blog():
    from app.domains.companies.models import CompanyProfile
    from app.domains.jobs.models import JobPost

    async with TestingSessionLocal() as db:
        owner = User(email="c@acme.example", full_name="C", role=UserRole.COMPANY, auth_subject=str(uuid.uuid4()))
        db.add(owner)
        await db.flush()
        company = CompanyProfile(user_id=owner.id, name="Acme", website="https://acme.example")
        db.add(company)
        await db.flush()
        db.add(JobPost(company_id=company.id, title="Dev", slug="dev", description="d", company_name="Acme"))
        await db.commit()
    page = '<link rel="alternate" type="application/atom+xml" href="/blog/atom.xml">'
    fetch = fake_fetch(
        {
            "https://acme.example/blog/atom.xml": (200, (FIX / "feed.atom").read_bytes()),
            "https://acme.example": (200, page),
        }
    )

    async def html_fetch(url: str, headers: dict | None = None) -> httpx.Response:
        r = await fetch(url)
        if url.rstrip("/") == "https://acme.example":
            return httpx.Response(200, text=page, headers={"content-type": "text/html"}, request=r.request)
        return r

    async with TestingSessionLocal() as db:
        stats = await news.import_news(db, "NEWS_DISCOVERY", html_fetch, delay=0)
        assert stats["saved"] == 1
        feed = (await db.execute(select(NewsFeed))).scalar_one()
        assert (feed.origin, feed.company_name) == ("discovered", "Acme")


@pytest.mark.asyncio
async def test_robots_block_raises():
    fetch = fake_fetch({"https://dev.to/robots.txt": (200, "User-agent: *\nDisallow: /")})
    async with TestingSessionLocal() as db:
        with pytest.raises(PermissionError):
            await news.import_news(db, "NEWS_DEVTO", fetch)


@pytest.mark.asyncio
async def test_scheduling_registers_news_sources_and_feeds_wait_for_staff():
    sent: list[tuple[str, dict]] = []
    async with TestingSessionLocal() as db:
        service = TaskService(db, dispatcher=lambda n, r, a, e: sent.append((n, a)))
        await service.ensure_news_sources()
        await service.ensure_news_sources()  # idempotent
        gitlab = await db.get(JobSource, "NEWS_RSS_GITLAB")
        assert gitlab is not None
        assert gitlab.permission_confirmed is False
        devto = await db.get(JobSource, "NEWS_DEVTO")
        assert devto is not None
        assert devto.max_per_run == 2000
        runs = await service.due_sources(datetime.now(UTC))
    names = {r.args["source"] for r in runs if r.task_name == "news.import_source"}
    assert names == {"NEWS_DEVTO", "NEWS_HN", "NEWS_FEEDS", "NEWS_MASTODON", "NEWS_DISCOVERY"}
    assert all(n == "news.import_source" for n, a in sent if a["source"].startswith("NEWS_"))


@pytest.mark.asyncio
async def test_worker_task_records_checkpoint(monkeypatch):
    from app.worker import runtime, tasks

    monkeypatch.setattr(runtime, "session_factory", lambda: TestingSessionLocal)
    fetch = fake_fetch({"https://dev.to/api": (200, devto_body())})
    async with TestingSessionLocal() as db:
        run, _ = await TaskService(db, dispatcher=lambda *a: None).enqueue(
            "news.import_source", {"source": "NEWS_DEVTO"}
        )
    result = await tasks.import_news_async(run.id, "NEWS_DEVTO", fetch, delay=0)
    assert result["saved"] == 1
    async with TestingSessionLocal() as db:
        cp = await db.get(JobImportCheckpoint, "NEWS_DEVTO")
        assert cp is not None
        assert cp.consecutive_failures == 0
        assert cp.cursor["resume"]["devto_until"]
        assert (await db.get(TaskRun, run.id)).status == "SUCCEEDED"  # type: ignore[union-attr]
        run2, _ = await TaskService(db, dispatcher=lambda *a: None).enqueue(
            "news.import_source", {"source": "NEWS_DEVTO", "n": 2}
        )
    failing = fake_fetch({"https://dev.to/robots.txt": (503, "")})
    out = await tasks.import_news_async(run2.id, "NEWS_DEVTO", failing, delay=0)
    assert "error" in out
    async with TestingSessionLocal() as db:
        cp = await db.get(JobImportCheckpoint, "NEWS_DEVTO")
        assert cp is not None
        assert cp.consecutive_failures == 1


def test_purge_task_is_scheduled_nightly():
    from app.worker.celery_app import celery_app

    assert celery_app.conf.beat_schedule["purge-expired-news"]["task"] == "news.purge_expired"


# ── endpoints ───────────────────────────────────────────────────────────────


async def _seed(source: str = "NEWS_DEVTO", confirmed: bool = True, url: str = "https://example.org/a") -> uuid.UUID:
    async with TestingSessionLocal() as db:
        if await db.get(JobSource, source) is None:
            db.add(JobSource(name=source, permission_confirmed=confirmed, enabled=True))
        item = NewsItem(
            source=source,
            url=url,
            url_hash=news.url_hash(url),
            title="An article",
            excerpt="Short",
            tags=["remote"],
            author_name="Ada",
            published_at=datetime.now(UTC),
            fetched_at=datetime.now(UTC),
        )
        db.add(item)
        await db.commit()
        return item.id


async def _user(role: UserRole = UserRole.ENGINEER) -> User:
    async with TestingSessionLocal() as db:
        u = User(id=uuid.uuid4(), auth_subject=str(uuid.uuid4()), email=f"{uuid.uuid4().hex[:6]}@x.org", full_name="U", role=role)
        db.add(u)
        await db.commit()
        return u


@pytest.mark.asyncio
async def test_public_endpoint_is_attributed_and_noindex(client: AsyncClient):
    await _seed()
    resp = await client.get("/api/v1/social/external")
    assert resp.status_code == 200
    assert "noindex" in resp.headers["x-robots-tag"]
    body = resp.json()
    assert body["external"] is True
    item = body["items"][0]
    assert item["source"]["label"] == "DEV Community"
    assert item["url"] == "https://example.org/a"
    assert item["author_name"] == "Ada"
    assert "author" not in item  # never shaped like a member post


@pytest.mark.asyncio
async def test_unconfirmed_source_is_hidden(client: AsyncClient):
    await _seed("NEWS_RSS_GITLAB", confirmed=False)
    body = (await client.get("/api/v1/social/external")).json()
    assert body["items"] == []
    assert body["total"] == 0
    body = (await client.get("/api/v1/social/external", params={"source": "news_rss_gitlab"})).json()
    assert body["items"] == []


@pytest.mark.asyncio
async def test_staff_can_remove_items_members_cannot(client: AsyncClient):
    item_id = await _seed()
    member, admin = await _user(), await _user(UserRole.ADMIN)
    url = f"/api/v1/social/external/{item_id}"
    assert (await client.delete(url, headers={"Authorization": f"Bearer {token_for(member)}"})).status_code == 403
    assert (await client.delete(url, headers={"Authorization": f"Bearer {token_for(admin)}"})).status_code == 204
    assert (await client.get("/api/v1/social/external")).json()["items"] == []


@pytest.mark.asyncio
async def test_withdrawing_permission_purges_items(client: AsyncClient):
    await _seed()
    admin = await _user(UserRole.ADMIN)
    resp = await client.patch(
        "/api/v1/admin/background/sources/NEWS_DEVTO",
        json={"permission_confirmed": False, "reason": "terms changed"},
        headers={"Authorization": f"Bearer {token_for(admin)}"},
    )
    assert resp.status_code == 200, resp.text
    async with TestingSessionLocal() as db:
        assert (await db.execute(select(NewsItem))).scalars().all() == []


@pytest.mark.asyncio
async def test_reports_auto_hide_and_staff_unhide(client: AsyncClient):
    item_id = await _seed()
    for _ in range(3):
        u = await _user()
        h = {"Authorization": f"Bearer {token_for(u)}"}
        r = await client.post(f"/api/v1/social/external/{item_id}/report", json={"reason": "spam link"}, headers=h)
        assert r.status_code == 201
    dup = await client.post(f"/api/v1/social/external/{item_id}/report", json={"reason": "spam link"}, headers=h)
    assert dup.json()["duplicate"] is True
    assert (await client.get("/api/v1/social/external")).json()["items"] == []
    admin = await _user(UserRole.ADMIN)
    ah = {"Authorization": f"Bearer {token_for(admin)}"}
    reported = (await client.get("/api/v1/admin/feed/items", params={"reported": "true"}, headers=ah)).json()
    assert reported[0]["report_count"] == 3
    assert len((await client.get(f"/api/v1/admin/feed/items/{item_id}/reports", headers=ah)).json()) == 3
    assert (await client.post(f"/api/v1/admin/feed/items/{item_id}/unhide", headers=ah)).status_code == 200
    assert len((await client.get("/api/v1/social/external")).json()["items"]) == 1
    assert (await client.post(f"/api/v1/admin/feed/items/{item_id}/hide", json={"reason": "x"}, headers=ah)).status_code == 200
    assert (await client.get("/api/v1/social/external")).json()["items"] == []
    member = {"Authorization": f"Bearer {token_for(await _user())}"}
    assert (await client.post(f"/api/v1/admin/feed/items/{item_id}/hide", json={}, headers=member)).status_code == 403
    assert (await client.post(f"/api/v1/social/external/{uuid.uuid4()}/report", json={"reason": "spam"}, headers=member)).status_code == 404


@pytest.mark.asyncio
async def test_blocklist_purges_and_stats(client: AsyncClient):
    await _seed(url="https://bad.example/a")
    await _seed(url="https://good.example/a")
    ah = {"Authorization": f"Bearer {token_for(await _user(UserRole.ADMIN))}"}
    r = await client.post("/api/v1/admin/feed/blocks", json={"domain": "https://bad.example/", "reason": "spam"}, headers=ah)
    assert r.status_code == 201
    assert r.json()["purged"] == 1
    assert (await client.post("/api/v1/admin/feed/blocks", json={"domain": "bad.example"}, headers=ah)).status_code == 409
    assert (await client.post("/api/v1/admin/feed/blocks", json={"domain": "nodot"}, headers=ah)).status_code == 422
    blocks = (await client.get("/api/v1/admin/feed/blocks", headers=ah)).json()
    assert blocks[0]["domain"] == "bad.example"
    stats = (await client.get("/api/v1/admin/feed/stats", headers=ah)).json()
    assert stats["total"] == 1
    assert stats["retention_days"] == 30
    assert (await client.delete(f"/api/v1/admin/feed/blocks/{blocks[0]['id']}", headers=ah)).status_code == 204
    assert (await client.delete(f"/api/v1/admin/feed/blocks/{blocks[0]['id']}", headers=ah)).status_code == 404


@pytest.mark.asyncio
async def test_admin_feed_list_and_toggle(client: AsyncClient):
    async with TestingSessionLocal() as db:
        f = NewsFeed(url="https://c.example/feed", url_hash=news.url_hash("https://c.example/feed"), label="C", consecutive_failures=2)
        db.add(f)
        await db.commit()
        fid = f.id
    ah = {"Authorization": f"Bearer {token_for(await _user(UserRole.ADMIN))}"}
    feeds = (await client.get("/api/v1/admin/feed/feeds", params={"failing": "true"}, headers=ah)).json()
    assert feeds[0]["label"] == "C"
    r = await client.patch(f"/api/v1/admin/feed/feeds/{fid}", json={"enabled": True}, headers=ah)
    assert r.json()["enabled"] is True
    assert (await client.patch(f"/api/v1/admin/feed/feeds/{uuid.uuid4()}", json={"enabled": True}, headers=ah)).status_code == 404
    assert (await client.post(f"/api/v1/admin/feed/items/{uuid.uuid4()}/unhide", headers=ah)).status_code == 404
