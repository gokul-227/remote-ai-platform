"""
The home feed ("For you"): one infinite-scroll stream that is never empty.

Order, tier by tier (each tier is a keyset scan, so pages are cheap at any depth):

  member  1. network    posts by me and my accepted connections, and page posts of
                        organisations I own, belong to or follow (last 30 days)
          2. community  other members' public posts (last 30 days)
          3. topics     external items tagged with a topic I follow (or, if I
                        follow none, my profile skills)
          4. trending   all other external items, by rank_at (recency + bounded
                        popularity boost)
          5. jobs       job cards, then the stream ends
  public  community, trending, jobs

Blended in: a "jobs for you" card after every JOBS_EVERY items and, on the
first page for members, a "people you may know" card. If nothing exists at
all, the first page carries a welcome card, so the response is never empty.

The cursor is opaque (base64 JSON): current tier, the last key in that tier
and the page number.
"""

import base64
import binascii
import json
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import String, cast, func, not_, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.sql.elements import ColumnElement

from app.domains.auth.models import User
from app.domains.network.models import Connection
from app.domains.social.models import FeedTopicFollow, NewsItem, Post

WINDOW = timedelta(days=30)
JOBS_EVERY = 8
MEMBER_TIERS = ("network", "community", "topics", "trending", "jobs")
PUBLIC_TIERS = ("community", "trending", "jobs")


def encode_cursor(state: dict[str, Any]) -> str:
    return base64.urlsafe_b64encode(json.dumps(state, separators=(",", ":")).encode()).decode().rstrip("=")


def decode_cursor(cursor: str | None) -> dict[str, Any]:
    if not cursor:
        return {"t": 0, "k": None, "p": 0}
    try:
        pad = "=" * (-len(cursor) % 4)
        state = json.loads(base64.urlsafe_b64decode(cursor + pad))
        if not isinstance(state, dict) or not isinstance(state.get("t"), int):
            raise ValueError
        return {"t": state["t"], "k": state.get("k"), "p": int(state.get("p", 0))}
    except (ValueError, binascii.Error, json.JSONDecodeError, TypeError):
        raise ValueError("invalid cursor") from None


def _key(ts: datetime, id_: uuid.UUID) -> list[str]:
    return [ts.isoformat(), str(id_)]


def _after(col_ts: Any, col_id: Any, key: list[str] | None) -> list[ColumnElement[bool]]:
    if not key:
        return []
    ts = datetime.fromisoformat(key[0])
    kid = uuid.UUID(key[1])
    return [or_(col_ts < ts, (col_ts == ts) & (col_id < kid))]


async def allowed_sources(db: AsyncSession) -> set[str]:
    from app.domains.tasks.models import JobSource

    return set(
        (
            await db.execute(
                select(JobSource.name).where(
                    JobSource.name.like("NEWS\\_%", escape="\\"),
                    JobSource.enabled.is_(True),
                    JobSource.permission_confirmed.is_(True),
                )
            )
        ).scalars()
    )


def _tag_match(db: AsyncSession, topics: list[str]) -> ColumnElement[bool]:
    if db.get_bind().dialect.name == "postgresql":
        from sqlalchemy.dialects.postgresql import array

        return NewsItem.tags.op("?|")(array(topics))  # type: ignore[no-any-return]
    text = cast(NewsItem.tags, String)
    return or_(*[text.like(f'%"{t}"%') for t in topics])


async def user_topics(db: AsyncSession, user: User) -> list[str]:
    topics = list(
        (await db.execute(select(FeedTopicFollow.topic).where(FeedTopicFollow.user_id == user.id))).scalars()
    )
    if topics:
        return topics[:30]
    from app.domains.engineers.models import EngineerProfile

    skills = await db.scalar(select(EngineerProfile.skills).where(EngineerProfile.user_id == user.id)) or []
    out: list[str] = []
    for s in skills:
        tag = str(s).strip().lower().replace(" ", "")[:40]
        if tag and tag not in out:
            out.append(tag)
    return out[:10]


async def network_ids(db: AsyncSession, user: User) -> set[uuid.UUID]:
    rows = (
        await db.execute(
            select(Connection.sender_id, Connection.receiver_id).where(
                or_(Connection.sender_id == user.id, Connection.receiver_id == user.id),
                Connection.status == "ACCEPTED",
            )
        )
    ).all()
    return {b if a == user.id else a for a, b in rows} | {user.id}


def external_out(r: NewsItem) -> dict[str, Any]:
    from app.domains.social.news import SOURCES_BY_NAME

    src = SOURCES_BY_NAME.get(r.source)
    return {
        "id": r.id,
        "title": r.title,
        "excerpt": r.excerpt,
        "url": r.url,
        "discussion_url": r.discussion_url,
        "author_name": r.author_name,
        "image_url": r.image_url,
        "tags": r.tags or [],
        "published_at": r.published_at,
        "score": r.score,
        "source": {
            "name": r.source,
            "label": r.feed_label or (src.label if src else r.source),
            "homepage": r.feed_home or (src.homepage if src else None),
        },
    }


class Stream:
    def __init__(self, db: AsyncSession, user: User | None) -> None:
        self.db = db
        self.user = user
        self.tiers = MEMBER_TIERS if user else PUBLIC_TIERS
        self.since = datetime.now(UTC) - WINDOW
        self._sources: set[str] | None = None
        self._topics: list[str] | None = None
        self._network: set[uuid.UUID] | None = None
        self._companies: set[uuid.UUID] | None = None

    async def sources(self) -> set[str]:
        if self._sources is None:
            self._sources = await allowed_sources(self.db)
        return self._sources

    async def topics(self) -> list[str]:
        if self._topics is None:
            self._topics = await user_topics(self.db, self.user) if self.user else []
        return self._topics

    async def network(self) -> set[uuid.UUID]:
        if self._network is None:
            self._network = await network_ids(self.db, self.user) if self.user else set()
        return self._network

    async def companies(self) -> set[uuid.UUID]:
        """Organisations I own, belong to or follow: their page posts join my network
        tier, so followed companies rank above general public posts."""
        if self._companies is None:
            from app.domains.companies.access import followed_company_ids, member_company_ids

            self._companies = set()
            if self.user:
                self._companies = await member_company_ids(self.db, self.user.id)
                self._companies |= await followed_company_ids(self.db, self.user.id)
        return self._companies

    async def _posts(self, tier: str, key: list[str] | None, n: int) -> list[tuple[Post, list[str]]]:
        filters: list[ColumnElement[bool]] = [Post.created_at >= self.since]
        if tier == "network":
            assert self.user is not None
            ids = await self.network()
            mine: ColumnElement[bool] = Post.author_id.in_(ids) & or_(
                Post.author_id == self.user.id, Post.visibility.in_(["PUBLIC", "CONNECTIONS"])
            )
            companies = await self.companies()
            if companies:
                mine = or_(mine, Post.company_id.in_(companies) & (Post.visibility == "PUBLIC"))
            filters.append(mine)
        else:
            filters.append(Post.visibility == "PUBLIC")
            if self.user:
                filters.append(Post.author_id.not_in(await self.network()))
                companies = await self.companies()
                if companies:
                    filters.append(or_(Post.company_id.is_(None), Post.company_id.not_in(companies)))
        filters += _after(Post.created_at, Post.id, key)
        rows = (
            await self.db.execute(
                select(Post).where(*filters).order_by(Post.created_at.desc(), Post.id.desc()).limit(n)
            )
        ).scalars().all()
        return [(p, _key(p.created_at, p.id)) for p in rows]

    async def _external(self, tier: str, key: list[str] | None, n: int) -> list[tuple[NewsItem, list[str]]]:
        filters: list[ColumnElement[bool]] = [
            NewsItem.source.in_(await self.sources() or {"-"}),
            NewsItem.hidden_at.is_(None),
            NewsItem.published_at >= self.since,
        ]
        topics = await self.topics()
        if tier == "topics":
            if not topics:
                return []
            filters.append(_tag_match(self.db, topics))
        elif topics:
            filters.append(not_(_tag_match(self.db, topics)))
        filters += _after(NewsItem.rank_at, NewsItem.id, key)
        rows = (
            await self.db.execute(
                select(NewsItem).where(*filters).order_by(NewsItem.rank_at.desc(), NewsItem.id.desc()).limit(n)
            )
        ).scalars().all()
        return [(r, _key(r.rank_at, r.id)) for r in rows]

    async def _jobs(self, offset: int, n: int) -> list[dict[str, Any]]:
        from app.domains.billing.hiring import paid_company_ids, paywall_on
        from app.domains.jobs.diversity import WINDOW, employer_rounds
        from app.domains.jobs.models import JobPost
        from app.domains.jobs.repository import live_job_conditions

        async def page(stmt: Any, start: int, count: int) -> list[JobPost]:
            if start >= WINDOW:
                return list(await self.db.scalars(stmt.offset(start).limit(count)))
            jobs = list(await self.db.scalars(stmt.limit(max(WINDOW, start + count))))
            return employer_rounds(jobs, lambda j: j.company_name)[start : start + count]

        live = live_job_conditions()
        if paywall_on():
            live.append(or_(JobPost.company_id.is_(None), JobPost.company_id.in_(paid_company_ids())))
        fallback = select(JobPost).where(*live)
        rows: list[Any] = []
        if self.user:
            from app.domains.engineers.models import EngineerProfile
            from app.domains.matching.models import JobMatch
            from app.domains.matching.repository import MIN_RECOMMENDATION_SCORE

            # Two disjoint tiers. Only unscored jobs can fill the remaining slots, so
            # dismissals and scores below the threshold survive the fallback.
            scored = (
                select(JobMatch.job_id)
                .join(EngineerProfile, EngineerProfile.id == JobMatch.engineer_id)
                .where(EngineerProfile.user_id == self.user.id)
            )
            ranked = (
                select(JobPost)
                .join(JobMatch, JobMatch.job_id == JobPost.id)
                .join(EngineerProfile, EngineerProfile.id == JobMatch.engineer_id)
                .where(
                    *live,
                    EngineerProfile.user_id == self.user.id,
                    JobMatch.status == "recommended",
                    JobMatch.overall_score >= MIN_RECOMMENDATION_SCORE,
                )
            )
            rows = await page(ranked.order_by(JobMatch.overall_score.desc(), JobPost.id), offset, n)
            fallback = fallback.where(JobPost.id.not_in(scored))
            if rows:
                offset = 0
            elif offset:
                # The cursor counts both tiers. Subtract the ranked prefix once we have passed it.
                offset -= (await self.db.scalar(ranked.with_only_columns(func.count(JobPost.id)))) or 0
        if len(rows) < n:
            rows.extend(await page(
                fallback.order_by(JobPost.posted_at.desc(), JobPost.id.desc()), max(0, offset), n - len(rows)
            ))
        out = []
        for j in rows:
            out.append(
                {
                    "id": j.id,
                    "title": j.title,
                    "slug": j.slug,
                    "company_name": j.company_name,
                    "company_logo": j.company_logo,
                    "location": j.location,
                    "is_remote": j.is_remote,
                    "job_type": j.job_type,
                    "posted_at": j.posted_at,
                }
            )
        return out

    async def _people(self) -> list[dict[str, Any]]:
        from app.domains.network.router import connection_suggestions

        try:
            return list(await connection_suggestions(limit=3, current_user=self.user, db=self.db))  # type: ignore[arg-type]
        except Exception:  # noqa: BLE001 - a side card must never break the feed
            return []

    async def _fill(
        self, tier_i: int, key: Any, limit: int
    ) -> tuple[list[dict[str, Any]], list[Post], int, Any]:
        content: list[dict[str, Any]] = []
        posts: list[Post] = []
        while len(content) < limit and tier_i < len(self.tiers):
            tier = self.tiers[tier_i]
            want = limit - len(content)
            if tier == "jobs":
                offset = int(key[0]) if key else 0
                jobs = await self._jobs(offset, want)
                for j in jobs:
                    content.append({"type": "job", "tier": tier, "job": j})
                key = [str(offset + len(jobs))]
                if len(jobs) < want:
                    tier_i, key = tier_i + 1, None
                continue
            if tier in ("network", "community"):
                prow = await self._posts(tier, key, want)
                for p, k in prow:
                    posts.append(p)
                    content.append({"type": "post", "tier": tier, "post_id": p.id})
                    key = k
                got = len(prow)
            else:
                erow = await self._external(tier, key, want)
                for r, k in erow:
                    content.append({"type": "external", "tier": tier, "external": external_out(r)})
                    key = k
                got = len(erow)
            if got < want:
                tier_i, key = tier_i + 1, None
        return content, posts, tier_i, key

    async def page(self, cursor: str | None, limit: int, enrich: Any) -> dict[str, Any]:
        state = decode_cursor(cursor)
        page_no = state["p"]
        content, posts, tier_i, key = await self._fill(state["t"], state["k"], limit)
        # Look one item ahead so has_more is only true when a next page has content.
        done = tier_i >= len(self.tiers) or not (await self._fill(tier_i, key, 1))[0]
        enriched = {p.id: p for p in await enrich(posts)} if posts else {}
        for c in content:
            if c["type"] == "post":
                c["post"] = enriched.get(c.pop("post_id"))
        content = [c for c in content if c["type"] != "post" or c.get("post") is not None]

        items: list[dict[str, Any]] = []
        if not content and page_no == 0:
            items.append({"type": "welcome"})
        for i, c in enumerate(content, 1):
            items.append(c)
            if self.user and page_no == 0 and i == 3:
                people = await self._people()
                if people:
                    items.append({"type": "people", "people": people})
            if i % JOBS_EVERY == 0 and c["type"] != "job":
                jobs = await self._jobs(page_no * 6 + (i // JOBS_EVERY - 1) * 3, 3)
                if jobs:
                    items.append({"type": "jobs", "jobs": jobs})
        return {
            "items": items,
            "next_cursor": None if done else encode_cursor({"t": tier_i, "k": key, "p": page_no + 1}),
            "has_more": not done,
            "personalized": self.user is not None,
        }
