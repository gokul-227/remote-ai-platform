"""Member analytics: who-saw-what counts for a member's own profile, job postings and posts.

Views arrive as a beacon from the app when a profile, job or post is opened (job pages are
publicly cached, so counting where they are served would miss most views). The server checks
the target exists and is visible, ignores the owner looking at their own content, and keeps at
most one row per viewer, item and day. Visitors are a salted daily hash (no IP, no user agent
stored); without VIEW_HASH_SECRET visitors are not counted. Members only ever see counts, never
who viewed.
"""

import hashlib
import hmac
import uuid
from datetime import UTC, date, datetime, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, Request, Response, status
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.crawlers import is_known_crawler
from app.core.database import get_db
from app.domains.analytics.models import ContentView
from app.domains.applications.models import JobApplication
from app.domains.auth.dependencies import get_current_user, get_optional_user
from app.domains.auth.models import User
from app.domains.companies.access import companies_for
from app.domains.engineers.models import EngineerProfile
from app.domains.jobs.models import JobPost
from app.domains.social.models import Post

router = APIRouter(prefix="/analytics", tags=["Analytics"])

Kind = Literal["profile", "job", "post"]


class ViewIn(BaseModel):
    kind: Kind
    target_id: uuid.UUID


def visitor_key(request: Request, day: date) -> str | None:
    """A browser without an account, as a salted hash that changes every day (no IP or user
    agent is stored); None without VIEW_HASH_SECRET."""
    return _viewer_key(request, None, day)


def _viewer_key(request: Request, user: User | None, day: date) -> str | None:
    if user is not None:
        return f"u:{user.id}"
    if not settings.VIEW_HASH_SECRET:
        return None
    ip = request.client.host if request.client else ""
    raw = f"{day.isoformat()}|{ip}|{request.headers.get('user-agent', '')[:200]}"
    return (
        "a:"
        + hmac.new(settings.VIEW_HASH_SECRET.encode(), raw.encode(), hashlib.sha256).hexdigest()[
            :60
        ]
    )


async def _countable(db: AsyncSession, kind: str, target_id: uuid.UUID, user: User | None) -> bool:
    """The target exists, is visible, and the viewer is not its owner."""
    if kind == "profile":
        p = await db.get(EngineerProfile, target_id)
        return p is not None and p.is_public and (user is None or p.user_id != user.id)
    if kind == "job":
        j = await db.get(JobPost, target_id)
        if j is None or not j.is_active or j.is_deleted:
            return False
        if user is not None and j.company_id is not None:
            return j.company_id not in {c.id for c in await companies_for(db, user)}
        return True
    post = await db.get(Post, target_id)
    return (
        post is not None
        and post.visibility == "PUBLIC"
        and (user is None or post.author_id != user.id)
    )


@router.post("/views", status_code=status.HTTP_204_NO_CONTENT)
async def record_view(
    body: ViewIn,
    request: Request,
    user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> Response:
    day = datetime.now(UTC).date()
    if user is None and is_known_crawler(request.headers.get("user-agent")):
        return Response(status_code=status.HTTP_204_NO_CONTENT)  # Not a person (F065).
    key = _viewer_key(request, user, day)
    if key is not None and await _countable(db, body.kind, body.target_id, user):
        if db.bind is not None and db.bind.dialect.name == "postgresql":
            from sqlalchemy.dialects.postgresql import insert
        else:
            from sqlalchemy.dialects.sqlite import insert  # type: ignore[assignment]
        await db.execute(
            insert(ContentView)
            .values(
                id=uuid.uuid4(),
                kind=body.kind,
                target_id=body.target_id,
                viewer_id=user.id if user else None,
                viewer_key=key,
                day=day,
            )
            .on_conflict_do_nothing(index_elements=["kind", "target_id", "viewer_key", "day"])
        )
        await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


class Windowed(BaseModel):
    last_7_days: int
    last_30_days: int
    last_90_days: int


class JobStat(BaseModel):
    job_id: uuid.UUID
    title: str
    views_30_days: int
    applicants: int


class PostStat(BaseModel):
    post_id: uuid.UUID
    excerpt: str
    views_30_days: int


class MyAnalytics(BaseModel):
    profile_views: Windowed
    post_views: Windowed
    jobs: list[JobStat]
    top_posts: list[PostStat]


async def _windowed(db: AsyncSession, kind: str, targets: list[uuid.UUID], today: date) -> Windowed:
    if not targets:
        return Windowed(last_7_days=0, last_30_days=0, last_90_days=0)

    async def since(days: int) -> int:
        return int(
            await db.scalar(
                select(func.count(ContentView.id)).where(
                    ContentView.kind == kind,
                    ContentView.target_id.in_(targets),
                    ContentView.day > today - timedelta(days=days),
                )
            )
            or 0
        )

    return Windowed(
        last_7_days=await since(7), last_30_days=await since(30), last_90_days=await since(90)
    )


async def _per_target(
    db: AsyncSession, kind: str, targets: list[uuid.UUID], since: date
) -> dict[uuid.UUID, int]:
    if not targets:
        return {}
    rows = await db.execute(
        select(ContentView.target_id, func.count(ContentView.id))
        .where(
            ContentView.kind == kind, ContentView.target_id.in_(targets), ContentView.day > since
        )
        .group_by(ContentView.target_id)
    )
    return {t: int(n) for t, n in rows.all()}


@router.get("/me", response_model=MyAnalytics)
async def my_analytics(
    user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> MyAnalytics:
    today = datetime.now(UTC).date()
    month = today - timedelta(days=30)
    profiles = list(
        (
            await db.scalars(select(EngineerProfile.id).where(EngineerProfile.user_id == user.id))
        ).all()
    )
    posts = (
        await db.execute(
            select(Post.id, Post.content)
            .where(Post.author_id == user.id)
            .order_by(Post.created_at.desc())
            .limit(500)
        )
    ).all()
    post_ids = [p for p, _ in posts]
    org_ids = [c.id for c in await companies_for(db, user)]
    jobs = (
        (
            await db.execute(
                select(JobPost.id, JobPost.title)
                .where(JobPost.company_id.in_(org_ids), JobPost.is_deleted.is_(False))
                .order_by(JobPost.created_at.desc())
                .limit(50)
            )
        ).all()
        if org_ids
        else []
    )
    job_ids = [j for j, _ in jobs]
    job_views = await _per_target(db, "job", job_ids, month)
    applicants = (
        dict(
            (
                await db.execute(
                    select(JobApplication.job_id, func.count(JobApplication.id))
                    .where(JobApplication.job_id.in_(job_ids))
                    .group_by(JobApplication.job_id)
                )
            ).all()
        )
        if job_ids
        else {}
    )
    post_views = await _per_target(db, "post", post_ids, month)
    excerpt = {p: " ".join(c.split())[:80] for p, c in posts}
    top = sorted(post_views.items(), key=lambda kv: kv[1], reverse=True)[:5]
    return MyAnalytics(
        profile_views=await _windowed(db, "profile", profiles, today),
        post_views=await _windowed(db, "post", post_ids, today),
        jobs=[
            JobStat(
                job_id=j,
                title=t,
                views_30_days=job_views.get(j, 0),
                applicants=int(applicants.get(j, 0)),
            )
            for j, t in jobs
        ],
        top_posts=[PostStat(post_id=p, excerpt=excerpt[p], views_30_days=n) for p, n in top],
    )
