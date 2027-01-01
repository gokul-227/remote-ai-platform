"""
External reading ("From around the web"): public, attributed links from
sources whose terms allow it. These are never member posts: they have no
reactions and no comments, and every item links to the original.

What is stored, per item, and nothing else: title, a short excerpt (<= 300
characters, only what the source publishes for syndication), the author's name
as the source publishes it, the original link, an optional discussion link, an
image URL only where the source itself provides one (og:image, media:content,
cover image; never downloaded, the browser lazy-loads it), the source,
published_at, a popularity score and tags. Full text is never stored. Items are
deduplicated by canonical URL and deleted 30 days after publication.

Sources (each a `job_sources` row named `NEWS_*`, so staff can pause it,
change its cron or withdraw permission from the console, and each run records
progress in `job_import_checkpoints`; runs only on the Celery worker):

- NEWS_HN        Hacker News official API (new stories + score refresh of top stories)
- NEWS_DEVTO     DEV Community public API (/articles/latest)
- NEWS_FEEDS     every RSS/Atom feed in `news_feeds`: the curated seed list in
                 data/news_feeds.json (engineering blogs, remote-work and career
                 blogs, Lobsters, arXiv, GitHub releases, podcasts) plus feeds
                 discovered on employers' sites
- NEWS_MASTODON  public hashtag timelines on a few large instances; bots,
                 sensitive posts and accounts that opted out of discovery or
                 search indexing are skipped
- NEWS_DISCOVERY finds RSS/Atom feeds on the websites of companies we list jobs for

Reddit is not used: its Data API terms require registration and OAuth and do
not allow keyless commercial reuse. robots.txt is honoured for every request
and requests to one host are spaced out (HOST_DELAY_S).
"""

import asyncio
import hashlib
import html
import ipaddress
import json
import math
import re
import socket
import time
import uuid
from collections import defaultdict
from collections.abc import Awaitable, Callable, Iterable
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from email.utils import parsedate_to_datetime
from pathlib import Path
from typing import Any
from urllib.parse import parse_qsl, quote, urlencode, urljoin, urlsplit, urlunsplit

import httpx
from lxml import etree
from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.logging import get_logger
from app.domains.social.models import NewsBlock, NewsFeed, NewsItem

logger = get_logger(__name__)

USER_AGENT = "RemoteAIPlatform-Reader/1.0 (+https://remoteaiplatform.com)"
NEWS_PREFIX = "NEWS_"
TASK_IMPORT_NEWS = "news.import_source"
RETENTION_DAYS = 30
EXCERPT_MAX = 280
TITLE_MAX = 300
AUTHOR_MAX = 200
MAX_ITEMS_PER_FEED = 2000
MAX_BODY_BYTES = 8_000_000
HOST_DELAY_S = 1.0
SEED_PATH = Path(__file__).parent / "data" / "news_feeds.json"

_TRACKING = re.compile(r"^(utm_|fbclid$|gclid$|mc_|ref$|ref_src$)")


@dataclass(frozen=True)
class NewsSource:
    name: str  # job_sources.name, always NEWS_*
    label: str  # shown to users as the attribution
    homepage: str
    kind: str  # devto | hn | feeds | mastodon | discovery | feed
    url: str
    # True where the source's terms allow headline + short excerpt + link reuse.
    permission_default: bool
    cron: str = "40 */6 * * *"
    # Per run: items (devto, hn), feeds (feeds), requests (mastodon), sites (discovery).
    max_per_run: int = 50
    # Whether our public pages may let search engines index these items.
    # No source grants it today, so the endpoint always sends noindex.
    indexable: bool = False


NEWS_SOURCES: tuple[NewsSource, ...] = (
    NewsSource(
        name="NEWS_DEVTO",
        label="DEV Community",
        homepage="https://dev.to",
        kind="devto",
        url="https://dev.to/api/articles/latest",
        permission_default=True,
        cron="15 */2 * * *",
        max_per_run=2000,
    ),
    NewsSource(
        name="NEWS_HN",
        label="Hacker News",
        homepage="https://news.ycombinator.com",
        kind="hn",
        url="https://hacker-news.firebaseio.com/v0",
        permission_default=True,
        cron="5 * * * *",
        max_per_run=400,
    ),
    NewsSource(
        name="NEWS_FEEDS",
        label="Blogs and feeds",
        homepage="https://remoteaiplatform.com",
        kind="feeds",
        url="",
        permission_default=True,
        cron="*/10 * * * *",
        max_per_run=80,
    ),
    NewsSource(
        name="NEWS_MASTODON",
        label="Mastodon",
        homepage="https://joinmastodon.org",
        kind="mastodon",
        url="",
        permission_default=True,
        cron="20 */2 * * *",
        max_per_run=150,
    ),
    NewsSource(
        name="NEWS_DISCOVERY",
        label="Company blogs",
        homepage="https://remoteaiplatform.com",
        kind="discovery",
        url="",
        permission_default=True,
        cron="35 4 * * *",
        max_per_run=150,
    ),
    # Legacy single-feed source, kept so an existing row keeps working; the
    # same feed is also in the seed list (dedup by URL).
    NewsSource(
        name="NEWS_RSS_GITLAB",
        label="GitLab Blog",
        homepage="https://about.gitlab.com/blog/",
        kind="feed",
        url="https://about.gitlab.com/atom.xml",
        permission_default=False,
        cron="50 */12 * * *",
    ),
)
SOURCES_BY_NAME = {s.name: s for s in NEWS_SOURCES}


# ── normalisation ────────────────────────────────────────────────────────────


def canonical_url(url: str) -> str | None:
    """http(s) only; lower-cased host, no fragment, no tracking parameters,
    no trailing slash. Returns None for anything that is not a web link."""
    try:
        parts = urlsplit(url.strip())
    except ValueError:
        return None
    if parts.scheme not in {"http", "https"} or not parts.hostname:
        return None
    query = urlencode(
        [
            (k, v)
            for k, v in parse_qsl(parts.query, keep_blank_values=True)
            if not _TRACKING.match(k)
        ]
    )
    host = parts.hostname.lower()
    try:
        port = parts.port
    except ValueError:
        return None
    netloc = host if port is None else f"{host}:{port}"
    path = parts.path.rstrip("/") or ""
    return urlunsplit(("https" if parts.scheme == "https" else "http", netloc, path, query, ""))


def url_hash(url: str) -> str:
    return hashlib.sha256(url.encode()).hexdigest()


def host_of(url: str) -> str:
    try:
        return (urlsplit(url).hostname or "").lower()
    except ValueError:
        return ""


def https_image(url: Any) -> str | None:
    """Only absolute https image URLs; anything else is dropped (never fetched)."""
    if not isinstance(url, str):
        return None
    url = url.strip()
    if not url.startswith("https://") or len(url) > 2048 or any(c in url for c in "\"'<> "):
        return None
    return url


_TAG_RE = re.compile(r"<[^>]+>")
_WS_RE = re.compile(r"\s+")


def plain_excerpt(text: str | None, limit: int = EXCERPT_MAX) -> str | None:
    """Strip markup and cut to a short excerpt (a summary, never the article)."""
    if not text:
        return None
    clean = _WS_RE.sub(" ", html.unescape(_TAG_RE.sub(" ", text))).strip()
    if not clean:
        return None
    return clean if len(clean) <= limit else clean[: limit - 1].rsplit(" ", 1)[0] + "…"


def _parse_date(value: Any) -> datetime | None:
    if value in (None, ""):
        return None
    if isinstance(value, int | float):
        return datetime.fromtimestamp(value, UTC)
    text = str(value).strip()
    try:
        parsed = datetime.fromisoformat(text.replace("Z", "+00:00"))
    except ValueError:
        try:
            parsed = parsedate_to_datetime(text)
        except (TypeError, ValueError, IndexError):
            return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=UTC)


def rank_at(published_at: datetime, score: int) -> datetime:
    """Trending order: recency plus a bounded popularity boost (at most 36 h)."""
    boost = min(36.0, 4.0 * math.log2(1 + max(score, 0)))
    return published_at + timedelta(hours=boost)


@dataclass
class ParsedItem:
    title: str
    url: str
    excerpt: str | None
    published_at: datetime | None
    tags: list[str]
    discussion_url: str | None = None
    author: str | None = None
    image_url: str | None = None
    score: int = 0


def _item(
    title: Any,
    url: Any,
    excerpt: Any,
    published: Any,
    tags: Any,
    discussion: Any = None,
    *,
    author: Any = None,
    image: Any = None,
    score: Any = 0,
) -> ParsedItem | None:
    title_text = plain_excerpt(str(title or ""), TITLE_MAX)
    link = canonical_url(str(url or ""))
    if not title_text or not link:
        return None
    clean_tags: list[str] = []
    for t in tags or []:
        tag = str(t).strip().lower().lstrip("#")[:40]
        if tag and tag not in clean_tags:
            clean_tags.append(tag)
    disc = canonical_url(str(discussion)) if discussion else None
    try:
        points = int(score or 0)
    except (TypeError, ValueError):
        points = 0
    return ParsedItem(
        title=title_text,
        url=link,
        excerpt=plain_excerpt(str(excerpt)) if excerpt else None,
        published_at=_parse_date(published),
        tags=clean_tags[:8],
        discussion_url=disc if disc != link else None,
        author=plain_excerpt(str(author), AUTHOR_MAX) if author else None,
        image_url=https_image(image),
        score=max(points, 0),
    )


# ── parsers (pure; tested with fixtures) ─────────────────────────────────────


def parse_devto(payload: Any) -> list[ParsedItem]:
    """DEV (Forem) /api/articles. `description` is the author's own summary,
    published for listing cards; the article body is never requested."""
    out: list[ParsedItem] = []
    for row in payload if isinstance(payload, list) else []:
        if not isinstance(row, dict):
            continue
        tags = row.get("tag_list") or []
        if isinstance(tags, str):
            tags = [t.strip() for t in tags.split(",")]
        user: dict[str, Any] = row["user"] if isinstance(row.get("user"), dict) else {}
        item = _item(
            row.get("title"),
            row.get("canonical_url") or row.get("url"),
            row.get("description"),
            row.get("published_at"),
            tags,
            row.get("url"),
            author=user.get("name") or user.get("username"),
            image=row.get("cover_image") or row.get("social_image"),
            score=row.get("public_reactions_count") or row.get("positive_reactions_count"),
        )
        if item:
            out.append(item)
    return out


def parse_hn_item(row: Any) -> ParsedItem | None:
    """One item from the official HN API. Title + link only: `text` is a
    member's own writing and is not copied. Ask HN posts link to the discussion."""
    if (
        not isinstance(row, dict)
        or row.get("type") != "story"
        or row.get("dead")
        or row.get("deleted")
    ):
        return None
    discussion = f"https://news.ycombinator.com/item?id={row.get('id')}"
    return _item(
        row.get("title"),
        row.get("url") or discussion,
        None,
        row.get("time"),
        [],
        discussion,
        author=row.get("by"),
        score=row.get("score"),
    )


def parse_mastodon(payload: Any) -> list[ParsedItem]:
    """Public statuses from /api/v1/timelines/tag/:tag. Respects the author's
    choices: bots, sensitive posts and accounts that opted out of discovery
    (`discoverable: false`) or search indexing (`noindex: true`) are skipped,
    and only public posts are kept. Boosts are skipped (the original appears
    under its own author)."""
    out: list[ParsedItem] = []
    for row in payload if isinstance(payload, list) else []:
        if not isinstance(row, dict) or row.get("reblog"):
            continue
        acct: dict[str, Any] = row["account"] if isinstance(row.get("account"), dict) else {}
        if (
            row.get("visibility") != "public"
            or row.get("sensitive")
            or acct.get("bot")
            or acct.get("discoverable") is False
            or acct.get("noindex") is True
            or acct.get("indexable") is False
        ):
            continue
        text = plain_excerpt(row.get("content"))
        # Replies and conversations ("@name ...") are chatter, not news.
        if not text or row.get("in_reply_to_id") or text.startswith("@"):
            continue
        card: dict[str, Any] = row["card"] if isinstance(row.get("card"), dict) else {}
        item = _item(
            plain_excerpt(text, 120),
            row.get("url") or row.get("uri"),
            text,
            row.get("created_at"),
            [t.get("name") for t in row.get("tags") or [] if isinstance(t, dict)],
            author=acct.get("display_name") or acct.get("username"),
            image=card.get("image"),
            score=int(row.get("favourites_count") or 0) + int(row.get("reblogs_count") or 0),
        )
        if item:
            out.append(item)
    return out


_ATOM = "{http://www.w3.org/2005/Atom}"
_MEDIA = "{http://search.yahoo.com/mrss/}"
_DC = "{http://purl.org/dc/elements/1.1/}"
_ITUNES = "{http://www.itunes.com/dtds/podcast-1.0.dtd}"
_CONTENT = "{http://purl.org/rss/1.0/modules/content/}"


def _rss_image(node: Any) -> str | None:
    for el in node.iter(f"{_MEDIA}content", f"{_MEDIA}thumbnail"):
        url = el.get("url")
        medium = el.get("medium") or el.get("type") or "image"
        if url and ("image" in medium or el.tag.endswith("thumbnail")):
            return https_image(url)
    for el in node.findall("enclosure"):
        if (el.get("type") or "").startswith("image/"):
            return https_image(el.get("url"))
    img = node.find(f"{_ITUNES}image")
    if img is not None:
        return https_image(img.get("href"))
    return None


def parse_feed(body: bytes) -> list[ParsedItem]:
    """RSS 2.0 or Atom. Entities and network access are disabled in the parser."""
    parser = etree.XMLParser(
        resolve_entities=False, no_network=True, huge_tree=False, recover=True, load_dtd=False
    )
    try:
        root = etree.fromstring(body, parser=parser)
    except etree.XMLSyntaxError:
        return []
    if root is None:
        return []
    out: list[ParsedItem] = []
    for node in root.iter("item", "{http://purl.org/rss/1.0/}item"):  # RSS 2.0 / RSS 1.0
        ns = "{http://purl.org/rss/1.0/}" if node.tag.startswith("{") else ""
        item = _item(
            node.findtext(f"{ns}title"),
            node.findtext(f"{ns}link")
            or node.get("{http://www.w3.org/1999/02/22-rdf-syntax-ns#}about"),
            node.findtext(f"{ns}description") or node.findtext(f"{_ITUNES}summary"),
            node.findtext("pubDate") or node.findtext(f"{_DC}date"),
            [c.text for c in node.findall("category") if c.text]
            + [c.text for c in node.findall(f"{_DC}subject") if c.text],
            node.findtext("comments"),
            author=node.findtext(f"{_DC}creator")
            or node.findtext(f"{_ITUNES}author")
            or node.findtext("author"),
            image=_rss_image(node),
        )
        if item:
            out.append(item)
    for node in root.iter(f"{_ATOM}entry"):  # Atom
        link = None
        for el in node.findall(f"{_ATOM}link"):
            if el.get("rel", "alternate") == "alternate" and el.get("href"):
                link = el.get("href")
                break
        author = node.find(f"{_ATOM}author")
        item = _item(
            node.findtext(f"{_ATOM}title"),
            link,
            node.findtext(f"{_ATOM}summary"),
            node.findtext(f"{_ATOM}published") or node.findtext(f"{_ATOM}updated"),
            [c.get("term") for c in node.findall(f"{_ATOM}category") if c.get("term")],
            author=author.findtext(f"{_ATOM}name") if author is not None else None,
            image=_rss_image(node),
        )
        if item:
            out.append(item)
    return out


_ALT_LINK = re.compile(r"<link\b[^>]*>", re.I)
_ATTR = re.compile(r'([a-zA-Z-]+)\s*=\s*("[^"]*"|\'[^\']*\'|[^\s>]+)')


def discover_feed_links(page: str, base: str) -> list[str]:
    """`<link rel="alternate" type="application/rss+xml|atom+xml" href>` on a page."""
    out: list[str] = []
    for tag in _ALT_LINK.findall(page[:300_000]):
        attrs = {k.lower(): v.strip("\"'") for k, v in _ATTR.findall(tag)}
        if "alternate" not in attrs.get("rel", "").lower():
            continue
        if attrs.get("type", "").lower() not in {"application/rss+xml", "application/atom+xml"}:
            continue
        href = canonical_url(urljoin(base, html.unescape(attrs.get("href", ""))))
        if href and href not in out and "comments" not in href:
            out.append(href)
    return out


# ── seed list ────────────────────────────────────────────────────────────────


def load_seed() -> dict[str, Any]:
    return json.loads(SEED_PATH.read_text())


def seed_feeds() -> list[dict[str, Any]]:
    seed = load_seed()
    feeds: list[dict[str, Any]] = []
    for category, rows in seed["feeds"].items():
        for row in rows:
            feeds.append({**row, "category": category})
    for repo in seed.get("github_releases", []):
        feeds.append(
            {
                "label": f"{repo} releases",
                "url": f"https://github.com/{repo}/releases.atom",
                "homepage": f"https://github.com/{repo}",
                "category": "releases",
                "interval": 360,
            }
        )
    return feeds


async def sync_seed_feeds(db: AsyncSession) -> int:
    """Insert seed feeds that are not in `news_feeds` yet (never re-enables a
    feed staff disabled, never deletes). Returns the number added."""
    known = set((await db.execute(select(NewsFeed.url_hash))).scalars())
    added = 0
    for row in seed_feeds():
        url = canonical_url(row["url"])
        if not url or url_hash(url) in known:
            continue
        known.add(url_hash(url))
        db.add(
            NewsFeed(
                url=url,
                url_hash=url_hash(url),
                label=str(row["label"])[:200],
                homepage=canonical_url(row.get("homepage") or "") or None,
                category=row["category"][:40],
                origin="seed",
                interval_minutes=int(row.get("interval", 120)),
                enabled=True,
            )
        )
        added += 1
    if added:
        await db.commit()
    return added


# ── fetching ─────────────────────────────────────────────────────────────────

Fetcher = Callable[..., Awaitable[httpx.Response]]


async def _default_fetch(
    url: str, headers: dict[str, str] | None = None, *, redirects: bool = True
) -> httpx.Response:
    # Discovery follows links from employer websites: resolve and pin a public
    # address for every hop so redirects and DNS rebinding cannot reach the VM.
    async with httpx.AsyncClient(
        timeout=20.0,
        trust_env=False,
        follow_redirects=False,
    ) as client:
        for _ in range(6):
            target = httpx.URL(url)
            if (
                target.scheme not in {"http", "https"}
                or not target.host
                or target.username
                or target.password
                or target.port not in {None, 80, 443}
            ):
                raise httpx.ConnectError("feed URL must be public HTTP(S)")
            try:
                addresses = await asyncio.get_running_loop().getaddrinfo(
                    target.host,
                    target.port or (443 if target.scheme == "https" else 80),
                    type=socket.SOCK_STREAM,
                )
            except OSError as exc:
                raise httpx.ConnectError("feed host resolution failed") from exc
            ips = [str(row[4][0]) for row in addresses]
            if not ips or any(not ipaddress.ip_address(ip).is_global for ip in ips):
                raise httpx.ConnectError("feed host must resolve only to public addresses")
            host = target.netloc.decode("ascii")
            async with client.stream(
                "GET",
                target.copy_with(host=ips[0]),
                headers={"User-Agent": USER_AGENT, **(headers or {}), "Host": host},
                extensions={"sni_hostname": target.host},
            ) as response:
                if redirects and response.is_redirect and response.headers.get("location"):
                    url = urljoin(str(target), response.headers["location"])
                    continue
                body = bytearray()
                async for chunk in response.aiter_bytes():
                    body.extend(chunk)
                    if len(body) > 5 * 1024 * 1024:
                        raise httpx.DecodingError("feed response exceeds 5 MiB")
                clean_headers = dict(response.headers)
                for key in ("content-encoding", "content-length", "transfer-encoding"):
                    clean_headers.pop(key, None)
                return httpx.Response(
                    response.status_code,
                    headers=clean_headers,
                    content=bytes(body),
                    request=httpx.Request("GET", target),
                )
        raise httpx.TooManyRedirects("feed exceeded redirect limit")


class Robots:
    """robots.txt per RFC 9309: the group for our product token (else `*`),
    `*` and `$` wildcards, longest matching rule wins, Allow wins a tie.
    (urllib.robotparser ignores wildcards and would misread e.g. the HN API's
    `Allow: /*.json$` + `Disallow: /`.)"""

    TOKEN = "remoteaiplatform-reader"

    def __init__(self, text: str) -> None:
        groups: list[tuple[list[str], list[tuple[bool, str]]]] = []
        agents: list[str] = []
        rules: list[tuple[bool, str]] = []
        last_was_agent = False
        for raw in text.splitlines():
            line = raw.split("#", 1)[0].strip()
            if ":" not in line:
                continue
            key, value = (x.strip() for x in line.split(":", 1))
            key = key.lower()
            if key == "user-agent":
                if not last_was_agent and (agents or rules):
                    groups.append((agents, rules))
                    agents, rules = [], []
                agents.append(value.lower())
                last_was_agent = True
            elif key in {"allow", "disallow"}:
                last_was_agent = False
                if value or key == "allow":
                    rules.append((key == "allow", value))
        if agents or rules:
            groups.append((agents, rules))
        mine = [r for a, r in groups if any(x != "*" and x in self.TOKEN for x in a)]
        star = [r for a, r in groups if "*" in a]
        chosen = mine or star
        self.rules = [rule for g in chosen for rule in g]

    @staticmethod
    def _pattern(path: str) -> re.Pattern[str]:
        anchored = path.endswith("$")
        body = re.escape(path[:-1] if anchored else path).replace(r"\*", ".*")
        return re.compile(body + ("$" if anchored else ""))

    def can_fetch(self, url: str) -> bool:
        parts = urlsplit(url)
        target = (parts.path or "/") + (f"?{parts.query}" if parts.query else "")
        best: tuple[int, bool] | None = None
        for allow, path in self.rules:
            if not path:
                continue
            if self._pattern(path).match(target):
                cand = (len(path), allow)
                if best is None or cand[0] > best[0] or (cand[0] == best[0] and allow):
                    best = cand
        return True if best is None else best[1]


class Polite:
    """robots.txt (cached per host for the run) and a minimum delay between
    requests to the same host."""

    def __init__(self, fetch: Fetcher, delay: float = HOST_DELAY_S) -> None:
        self.fetch = fetch
        self.delay = delay
        self._robots: dict[str, Robots | bool] = {}
        self._last: dict[str, float] = {}
        self._locks: dict[str, asyncio.Lock] = defaultdict(asyncio.Lock)

    async def _wait(self, host: str) -> None:
        gap = time.monotonic() - self._last.get(host, 0.0)
        if gap < self.delay:
            await asyncio.sleep(self.delay - gap)
        self._last[host] = time.monotonic()

    async def allowed(self, url: str) -> bool:
        parts = urlsplit(url)
        key = f"{parts.scheme}://{parts.netloc}"
        async with self._locks[key]:
            if key not in self._robots:
                self._robots[key] = await _robots_for(key, self.fetch)
        rp = self._robots[key]
        if isinstance(rp, bool):
            return rp
        return rp.can_fetch(url)

    async def get(self, url: str, headers: dict[str, str] | None = None) -> httpx.Response:
        if not await self.allowed(url):
            raise PermissionError(f"robots.txt disallows {url}")
        host = host_of(url)
        async with self._locks[f"rate:{host}"]:
            await self._wait(host)
            if headers:
                return await self.fetch(url, headers=headers)
            return await self.fetch(url)


async def _robots_for(origin: str, fetch: Fetcher) -> Robots | bool:
    """A missing robots.txt (4xx) allows; an unreachable one (5xx, network
    error) does not."""
    try:
        resp = await fetch(f"{origin}/robots.txt")
    except httpx.HTTPError:
        return False
    if 400 <= resp.status_code < 500:
        return True
    if resp.status_code >= 500:
        return False
    return Robots(resp.text)


async def robots_allows(url: str, fetch: Fetcher) -> bool:
    """Honour the host's robots.txt for our user agent."""
    return await Polite(fetch, delay=0).allowed(url)


# ── storage ──────────────────────────────────────────────────────────────────


async def blocked_domains(db: AsyncSession) -> set[str]:
    return set((await db.execute(select(NewsBlock.domain))).scalars())


def is_blocked(url: str, blocked: Iterable[str]) -> bool:
    host = host_of(url)
    return any(host == d or host.endswith("." + d) for d in blocked)


@dataclass
class Attribution:
    label: str | None = None
    home: str | None = None


async def store_items(
    db: AsyncSession,
    source: NewsSource | str,
    items: list[ParsedItem],
    attribution: Attribution | None = None,
    blocked: set[str] | None = None,
) -> int:
    """Insert new items; an already-known canonical URL (from any source) is
    skipped, but a higher score refreshes its rank. Items older than the
    retention window and items from blocked domains are dropped. Returns the
    number inserted. Commits."""
    name = source if isinstance(source, str) else source.name
    if not items:
        return 0
    now = datetime.now(UTC)
    cutoff = now - timedelta(days=RETENTION_DAYS)
    if blocked is None:
        blocked = await blocked_domains(db)
    by_hash: dict[str, ParsedItem] = {}
    for i in items:
        published = min(i.published_at or now, now)
        if published < cutoff or is_blocked(i.url, blocked):
            continue
        i.published_at = published
        by_hash.setdefault(url_hash(i.url), i)
    if not by_hash:
        return 0
    result = await db.execute(
        select(NewsItem.url_hash, NewsItem.score).where(NewsItem.url_hash.in_(list(by_hash)))
    )
    known: dict[str, int] = dict(result.all())
    attribution = attribution or Attribution()
    added = 0
    for digest, item in by_hash.items():
        published = item.published_at or now
        if digest in known:
            if item.score > (known[digest] or 0):
                await db.execute(
                    update(NewsItem)
                    .where(NewsItem.url_hash == digest)
                    .values(score=item.score)
                    .execution_options(synchronize_session=False)
                )
            continue
        db.add(
            NewsItem(
                id=uuid.uuid4(),
                source=name,
                url=item.url,
                url_hash=digest,
                discussion_url=item.discussion_url,
                title=item.title,
                excerpt=item.excerpt,
                tags=item.tags,
                published_at=published,
                fetched_at=now,
                feed_label=(attribution.label or None) and attribution.label[:200],  # type: ignore[index]
                feed_home=attribution.home,
                author_name=item.author,
                image_url=item.image_url,
                score=item.score,
                rank_at=rank_at(published, item.score),
            )
        )
        added += 1
    await db.commit()
    return added


async def refresh_rank(db: AsyncSession, digests: Iterable[str]) -> None:
    """Recompute rank_at for items whose score changed."""
    rows = (
        (await db.execute(select(NewsItem).where(NewsItem.url_hash.in_(list(digests)))))
        .scalars()
        .all()
    )
    for row in rows:
        row.rank_at = rank_at(row.published_at, row.score)
    await db.commit()


async def prune(db: AsyncSession, days: int = RETENTION_DAYS) -> int:
    """Delete external items published more than `days` ago (the 30-day
    retention). Member posts are a different table and never touched."""
    cutoff = datetime.now(UTC) - timedelta(days=days)
    result = await db.execute(
        delete(NewsItem)
        .where(or_(NewsItem.published_at < cutoff, NewsItem.fetched_at < cutoff))
        .execution_options(synchronize_session=False)
    )
    await db.commit()
    return int(result.rowcount or 0)  # type: ignore[attr-defined]


async def purge_source(db: AsyncSession, name: str) -> int:
    """Remove everything a source contributed (used when permission is withdrawn)."""
    result = await db.execute(
        delete(NewsItem).where(NewsItem.source == name).execution_options(synchronize_session=False)
    )
    await db.commit()
    return int(result.rowcount or 0)  # type: ignore[attr-defined]


async def purge_domain(db: AsyncSession, domain: str) -> int:
    """Remove stored items from a blocked domain and disable its feeds."""
    domain = domain.lower().strip(".")
    pattern = or_(
        NewsItem.url.like(f"http%://{domain}/%"),
        NewsItem.url.like(f"http%://{domain}"),
        NewsItem.url.like(f"http%://%.{domain}/%"),
        NewsItem.url.like(f"http%://%.{domain}"),
    )
    result = await db.execute(
        delete(NewsItem).where(pattern).execution_options(synchronize_session=False)
    )
    feeds = (await db.execute(select(NewsFeed))).scalars().all()
    for feed in feeds:
        if is_blocked(feed.url, [domain]):
            feed.enabled = False
            feed.last_error = "blocked by staff"
    await db.commit()
    return int(result.rowcount or 0)  # type: ignore[attr-defined]


# ── per-source importers ─────────────────────────────────────────────────────


@dataclass
class RunContext:
    db: AsyncSession
    source: NewsSource
    http: Polite
    limit: int
    cursor: dict[str, Any] = field(default_factory=dict)
    blocked: set[str] = field(default_factory=set)


async def _import_devto(ctx: RunContext) -> dict[str, Any]:
    """Page through /articles/latest until we reach what the last run saw."""
    seen_until = _parse_date(ctx.cursor.get("devto_until"))
    newest: datetime | None = None
    fetched = saved = 0
    page = 1
    while fetched < ctx.limit and page <= 20:
        per_page = min(1000, ctx.limit - fetched)
        resp = await ctx.http.get(f"{ctx.source.url}?per_page={per_page}&page={page}")
        resp.raise_for_status()
        items = parse_devto(resp.json())
        if not items:
            break
        fetched += len(items)
        newest = max(
            [newest] + [i.published_at for i in items if i.published_at],
            key=lambda d: d or datetime.min.replace(tzinfo=UTC),
        )
        saved += await store_items(ctx.db, ctx.source, items, blocked=ctx.blocked)
        oldest = min((i.published_at for i in items if i.published_at), default=None)
        if seen_until and oldest and oldest <= seen_until:
            break
        if len(items) < per_page:
            break
        page += 1
    if newest:
        ctx.cursor["devto_until"] = newest.isoformat()
    return {"fetched": fetched, "saved": saved}


async def _import_hn(ctx: RunContext) -> dict[str, Any]:
    """New stories since the last run, plus a score refresh of the front page."""
    base = ctx.source.url
    new_ids = (await ctx.http.get(f"{base}/newstories.json")).json() or []
    top_ids = (await ctx.http.get(f"{base}/topstories.json")).json() or []
    last_max = int(ctx.cursor.get("hn_max_id") or 0)
    fresh = sorted((i for i in new_ids if isinstance(i, int) and i > last_max), reverse=True)
    wanted = fresh[: max(ctx.limit - 100, 0)] + [i for i in top_ids[:100] if isinstance(i, int)]
    sem = asyncio.Semaphore(8)

    async def one(item_id: int) -> ParsedItem | None:
        async with sem:
            try:
                resp = await ctx.http.fetch(f"{base}/item/{item_id}.json")
                return parse_hn_item(resp.json())
            except (httpx.HTTPError, ValueError):
                return None

    # The Firebase API is built for per-item reads; robots was checked for the lists.
    rows = await asyncio.gather(*(one(i) for i in dict.fromkeys(wanted)))
    items = [r for r in rows if r]
    saved = await store_items(ctx.db, ctx.source, items, blocked=ctx.blocked)
    await refresh_rank(ctx.db, [url_hash(i.url) for i in items if i.score > 1])
    if fresh:
        ctx.cursor["hn_max_id"] = max(fresh[0], last_max)
    return {"fetched": len(items), "saved": saved}


async def _fetch_one_feed(ctx: RunContext, feed: NewsFeed) -> int:
    headers: dict[str, str] = {}
    if feed.etag:
        headers["If-None-Match"] = feed.etag
    if feed.last_modified:
        headers["If-Modified-Since"] = feed.last_modified
    now = datetime.now(UTC)
    feed.last_fetched_at = now
    try:
        resp = await ctx.http.get(feed.url, headers or None)
        if resp.status_code == 304:
            new = 0
        else:
            resp.raise_for_status()
            items = parse_feed(resp.content[:MAX_BODY_BYTES])[:MAX_ITEMS_PER_FEED]
            new = await store_items(
                ctx.db,
                ctx.source,
                items,
                Attribution(feed.label, feed.homepage),
                blocked=ctx.blocked,
            )
            feed.etag = (resp.headers.get("etag") or "")[:255] or None
            feed.last_modified = (resp.headers.get("last-modified") or "")[:64] or None
        feed.consecutive_failures = 0
        feed.last_error = None
        feed.last_new_items = new
        # Adaptive polling: busy feeds sooner, quiet ones later (30 min .. 12 h).
        if new >= 5:
            feed.interval_minutes = max(30, feed.interval_minutes // 2)
        elif new == 0:
            feed.interval_minutes = min(720, int(feed.interval_minutes * 1.5))
        feed.next_fetch_at = now + timedelta(minutes=feed.interval_minutes)
        return new
    except (httpx.HTTPError, PermissionError, ValueError) as exc:
        feed.consecutive_failures += 1
        feed.last_error = f"{type(exc).__name__}: {exc}"[:300]
        feed.next_fetch_at = now + timedelta(
            minutes=min(60 * 24, 30 * 2 ** min(feed.consecutive_failures, 6))
        )
        if feed.consecutive_failures >= 15 or isinstance(exc, PermissionError):
            feed.enabled = False
        return 0


async def _import_feeds(ctx: RunContext) -> dict[str, Any]:
    await sync_seed_feeds(ctx.db)
    now = datetime.now(UTC)
    feeds = (
        (
            await ctx.db.execute(
                select(NewsFeed)
                .where(
                    NewsFeed.enabled.is_(True),
                    or_(NewsFeed.next_fetch_at.is_(None), NewsFeed.next_fetch_at <= now),
                )
                .order_by(NewsFeed.next_fetch_at.asc().nulls_first())
                .limit(ctx.limit)
            )
        )
        .scalars()
        .all()
    )
    by_host: dict[str, list[NewsFeed]] = defaultdict(list)
    for feed in feeds:
        if is_blocked(feed.url, ctx.blocked):
            feed.enabled = False
            continue
        by_host[host_of(feed.url)].append(feed)
    saved = 0
    # One session: hosts are processed one after another, feeds on a host are
    # spaced by the polite client. Concurrency would need a session per task.
    for group in by_host.values():
        for feed in group:
            saved += await _fetch_one_feed(ctx, feed)
            await ctx.db.commit()
    return {"fetched": len(feeds), "saved": saved}


async def _import_mastodon(ctx: RunContext) -> dict[str, Any]:
    conf = load_seed().get("mastodon", {})
    since: dict[str, str] = ctx.cursor.setdefault("since", {})
    requests = saved = fetched = 0
    for instance in conf.get("instances", []):
        for tag in conf.get("hashtags", []):
            if requests >= ctx.limit:
                break
            key = f"{instance}#{tag}"
            url = f"https://{instance}/api/v1/timelines/tag/{quote(tag)}?limit=40"
            if since.get(key):
                url += f"&since_id={quote(since[key])}"
            try:
                resp = await ctx.http.get(url)
            except (httpx.HTTPError, PermissionError):
                break
            requests += 1
            if resp.status_code == 429:
                break
            if resp.status_code != 200:
                continue
            payload = resp.json()
            if isinstance(payload, list) and payload:
                since[key] = str(payload[0].get("id", ""))[:40]
            items = parse_mastodon(payload)
            fetched += len(items)
            saved += await store_items(
                ctx.db,
                ctx.source,
                items,
                Attribution(f"Mastodon ({instance})", f"https://{instance}"),
                ctx.blocked,
            )
            remaining = resp.headers.get("x-ratelimit-remaining")
            if remaining is not None and remaining.isdigit() and int(remaining) < 30:
                break  # leave the rest of this instance's budget alone
    return {"fetched": fetched, "saved": saved, "requests": requests}


_COMMON_FEED_PATHS = (
    "/blog/rss.xml",
    "/blog/feed",
    "/feed",
    "/rss.xml",
    "/atom.xml",
    "/blog/atom.xml",
    "/engineering/feed",
)


async def _discover_site(ctx: RunContext, website: str) -> str | None:
    """Find a feed for a company site: <link rel=alternate> on the home or
    /blog page, then a few common paths. Returns a feed URL that parses."""
    candidates: list[str] = []
    for page in (website, urljoin(website + "/", "blog")):
        try:
            resp = await ctx.http.get(page)
        except (httpx.HTTPError, PermissionError):
            continue
        if resp.status_code == 200 and "html" in resp.headers.get("content-type", ""):
            candidates += discover_feed_links(resp.text, str(resp.url))
        if candidates:
            break
    if not candidates:
        candidates = [urljoin(website, p) for p in _COMMON_FEED_PATHS]
    for url in candidates[:4]:
        try:
            resp = await ctx.http.get(url)
        except (httpx.HTTPError, PermissionError):
            continue
        if resp.status_code == 200 and parse_feed(resp.content[:MAX_BODY_BYTES]):
            return canonical_url(str(resp.url)) or url
    return None


async def _import_discovery(ctx: RunContext) -> dict[str, Any]:
    """Company blogs of employers with active jobs (company profiles with a website)."""
    from app.domains.companies.models import CompanyProfile
    from app.domains.jobs.models import JobPost

    tried: dict[str, str] = ctx.cursor.setdefault("tried", {})
    retry_before = datetime.now(UTC) - timedelta(days=30)
    rows = (
        await ctx.db.execute(
            select(CompanyProfile.name, CompanyProfile.website, func.count(JobPost.id))
            .join(JobPost, JobPost.company_id == CompanyProfile.id)
            .where(JobPost.is_active.is_(True), CompanyProfile.website.is_not(None))
            .group_by(CompanyProfile.name, CompanyProfile.website)
            .order_by(func.count(JobPost.id).desc())
            .limit(2000)
        )
    ).all()
    known_hosts = {host_of(u) for u in (await ctx.db.execute(select(NewsFeed.url))).scalars()}
    checked = found = 0
    for name, website, _n in rows:
        if checked >= ctx.limit:
            break
        site = canonical_url(str(website or ""))
        if not site:
            continue
        host = host_of(site)
        last = _parse_date(tried.get(host))
        if host in known_hosts or (last and last > retry_before) or is_blocked(site, ctx.blocked):
            continue
        checked += 1
        tried[host] = datetime.now(UTC).isoformat()
        feed_url = await _discover_site(ctx, site)
        if not feed_url:
            continue
        digest = url_hash(feed_url)
        if await ctx.db.scalar(select(NewsFeed.id).where(NewsFeed.url_hash == digest)):
            continue
        ctx.db.add(
            NewsFeed(
                url=feed_url,
                url_hash=digest,
                label=str(name or host)[:200],
                homepage=site,
                category="company",
                origin="discovered",
                company_name=str(name or "")[:255] or None,
                interval_minutes=240,
                enabled=True,
            )
        )
        known_hosts.add(host)
        found += 1
        await ctx.db.commit()
    return {"fetched": checked, "saved": found}


async def _import_single_feed(ctx: RunContext) -> dict[str, Any]:
    resp = await ctx.http.get(ctx.source.url)
    resp.raise_for_status()
    items = parse_feed(resp.content[:MAX_BODY_BYTES])[: ctx.limit]
    saved = await store_items(
        ctx.db, ctx.source, items, Attribution(ctx.source.label, ctx.source.homepage), ctx.blocked
    )
    return {"fetched": len(items), "saved": saved}


IMPORTERS: dict[str, Callable[[RunContext], Awaitable[dict[str, Any]]]] = {
    "devto": _import_devto,
    "hn": _import_hn,
    "feeds": _import_feeds,
    "mastodon": _import_mastodon,
    "discovery": _import_discovery,
    "feed": _import_single_feed,
}


async def import_news(
    db: AsyncSession,
    name: str,
    fetch: Fetcher | None = None,
    *,
    limit: int | None = None,
    cursor: dict[str, Any] | None = None,
    delay: float = HOST_DELAY_S,
) -> dict[str, Any]:
    """Run one source. Returns stats; `stats["cursor"]` is what the next run
    resumes from (stored in job_import_checkpoints by the worker)."""
    source = SOURCES_BY_NAME.get(name)
    if source is None:
        raise ValueError(f"unknown news source {name}")
    ctx = RunContext(
        db=db,
        source=source,
        http=Polite(fetch or _default_fetch, delay=delay),
        limit=limit or source.max_per_run,
        cursor=dict(cursor or {}),
        blocked=await blocked_domains(db),
    )
    if source.kind not in {"feeds", "discovery", "hn", "mastodon"} and source.url:
        if not await ctx.http.allowed(source.url):
            raise PermissionError(f"robots.txt disallows {source.url}")
    stats = await IMPORTERS[source.kind](ctx)
    stats = {"source": name, **stats, "cursor": ctx.cursor}
    logger.info(
        "News import finished", source=name, fetched=stats.get("fetched"), saved=stats.get("saved")
    )
    return stats
