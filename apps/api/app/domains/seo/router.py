"""
Public, sign-in-free reads that back the crawlable pages (/people, /companies,
/posts) and their sitemaps — the way LinkedIn and Facebook let search engines
show profiles and posts while every action (connect, message, apply) needs an
account. Only what members chose to make public appears here: public profiles,
PUBLIC posts, company pages; suspended accounts never do.
"""

import uuid
from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from pydantic import BaseModel
from sqlalchemy import Select, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.cache import RedisCache
from app.core.database import get_db
from app.domains.auth.models import User
from app.domains.companies.models import CompanyProfile
from app.domains.engineers.models import EngineerProfile
from app.domains.events.models import Event
from app.domains.groups.models import Group
from app.domains.groups.visibility import public_group_ids
from app.domains.jobs.repository import JobRepository
from app.domains.social.images import post_image_url
from app.domains.social.models import Post

PublicKind = Literal["people", "companies", "posts", "groups", "events"]
router = APIRouter(prefix="/public", tags=["Public pages"])


class PublicAuthor(BaseModel):
    name: str | None
    headline: str | None = None
    profile_id: uuid.UUID | None = None


class PublicCompany(BaseModel):
    id: uuid.UUID
    name: str
    logo_url: str | None = None


class PublicPost(BaseModel):
    id: uuid.UUID
    content: str
    image_url: str | None
    link_url: str | None
    like_count: int
    comment_count: int
    created_at: datetime
    author: PublicAuthor
    # Set when the post was published as an organisation (company page post).
    company: PublicCompany | None = None


class SitemapEntry(BaseModel):
    title: str | None = None
    id: uuid.UUID
    updated_at: datetime


@router.get("/posts/{post_id}", response_model=PublicPost)
async def public_post(post_id: uuid.UUID, db: AsyncSession = Depends(get_db)) -> PublicPost:
    row = (
        await db.execute(
            select(Post, User, EngineerProfile)
            .join(User, User.id == Post.author_id)
            .outerjoin(EngineerProfile, EngineerProfile.user_id == User.id)
            .where(Post.id == post_id, Post.visibility == "PUBLIC", User.is_active.is_(True))
        )
    ).first()
    if not row:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Post not found")
    post, user, profile = row
    show_profile = profile is not None and profile.is_public
    company = await db.get(CompanyProfile, post.company_id) if post.company_id else None
    return PublicPost(
        id=post.id,
        content=post.content,
        image_url=post_image_url(post),
        link_url=post.link_url,
        like_count=post.like_count,
        comment_count=post.comment_count,
        created_at=post.created_at,
        author=PublicAuthor(
            name=user.full_name,
            headline=profile.headline if show_profile else None,
            profile_id=profile.id if show_profile else None,
        ),
        company=PublicCompany(id=company.id, name=company.name, logo_url=company.logo_url) if company else None,
    )


@router.get("/sitemap-entries", response_model=list[SitemapEntry], response_model_exclude_none=True)
async def sitemap_entries(
    kind: PublicKind,
    skip: int = Query(0, ge=0),
    limit: int = Query(5000, ge=1, le=10000),
    db: AsyncSession = Depends(get_db),
) -> list[SitemapEntry]:
    stmt = _sitemap_query(kind)
    if kind == "groups":
        stmt = stmt.add_columns(Group.name)
    elif kind == "events":
        stmt = stmt.add_columns(Event.title)
    rows = (await db.execute(stmt.offset(skip).limit(limit))).all()
    return [SitemapEntry(id=r[0], updated_at=r[1], title=r[2] if len(r) > 2 else None) for r in rows]


def _sitemap_query(kind: PublicKind) -> Select:
    query = _visible_query(kind)
    if kind == "events":
        query = query.where(
            func.coalesce(Event.ends_at, Event.starts_at) > func.now(),
            func.length(func.trim(Event.title)) > 0,
            func.length(func.trim(Event.description)) >= 40,
        )
    return query


def _visible_query(kind: PublicKind) -> Select:
    if kind == "groups":
        return (
            public_group_ids().add_columns(Group.updated_at)
            .order_by(Group.created_at, Group.id)
        )
    if kind == "events":
        public_groups = public_group_ids()
        return (
            select(Event.id, Event.updated_at)
            .join(User, User.id == Event.organizer_id)
            .where(
                Event.is_cancelled.is_(False), User.is_active.is_(True),
                or_(Event.group_id.is_(None), Event.group_id.in_(public_groups)),
            )
            .order_by(Event.starts_at, Event.id)
        )
    if kind == "people":
        stmt = (
            select(EngineerProfile.id, EngineerProfile.updated_at)
            .join(User, User.id == EngineerProfile.user_id)
            .where(EngineerProfile.is_public.is_(True), User.is_active.is_(True))
            .order_by(EngineerProfile.created_at, EngineerProfile.id)
        )
    elif kind == "companies":
        stmt = (
            select(CompanyProfile.id, CompanyProfile.updated_at)
            .join(User, User.id == CompanyProfile.user_id)
            .where(User.is_active.is_(True), CompanyProfile.is_personal.is_(False))
            .order_by(CompanyProfile.created_at, CompanyProfile.id)
        )
    else:
        stmt = (
            select(Post.id, Post.updated_at)
            .join(User, User.id == Post.author_id)
            .where(Post.visibility == "PUBLIC", User.is_active.is_(True))
            .order_by(Post.created_at, Post.id)
        )
    return stmt


@router.get("/sitemap-counts", response_model=dict[str, int])
async def sitemap_counts(
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> dict[str, int]:
    """Counts use the same visibility rules as the public sitemap entry pages.

    No content or private identities are returned. The frontend uses these
    counts to discover bounded sitemap shards instead of truncating inventory.
    """
    response.headers["Cache-Control"] = "public, max-age=900"
    cache = RedisCache("seo")
    cached = await cache.get_json("sitemap-counts")
    if cached is not None:
        return {k: int(v) for k, v in cached.items()}
    counts = {"jobs": await JobRepository(db).sitemap_count()}
    kinds: tuple[PublicKind, ...] = ("people", "companies", "posts", "groups", "events")
    for kind in kinds:
        query = _sitemap_query(kind).order_by(None).subquery()
        count = int(await db.scalar(select(func.count()).select_from(query)) or 0)
        if count or kind not in ("groups", "events"):
            counts[kind] = count
    await cache.set_json("sitemap-counts", counts, ttl_seconds=900)
    return counts


class Preview(BaseModel):
    title: str
    subtitle: str | None = None
    description: str | None = None
    starts_at: datetime | None = None
    ends_at: datetime | None = None


@router.get("/preview/{kind}/{resource_id}")
async def preview(
    kind: Literal["people", "companies", "groups", "events"],
    resource_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
) -> Preview:
    """An anonymous projection with the same visibility predicate as the sitemap."""
    stmt: Select
    visible = _visible_query(kind).order_by(None)
    if kind == "people":
        stmt = visible.where(EngineerProfile.id == resource_id).with_only_columns(
            User.full_name.label("title"), EngineerProfile.headline.label("subtitle")
        )
    elif kind == "companies":
        stmt = visible.where(CompanyProfile.id == resource_id).with_only_columns(
            CompanyProfile.name.label("title"), CompanyProfile.industry.label("subtitle")
        )
    elif kind == "events":
        stmt = visible.where(Event.id == resource_id).with_only_columns(
            Event.title, Event.starts_at, Event.ends_at, Event.description
        )
    else:
        stmt = visible.where(Group.id == resource_id).with_only_columns(
            Group.name.label("title"), Group.category.label("subtitle"), Group.description
        )
    row = (await db.execute(stmt)).mappings().first()
    if not row:
        raise HTTPException(404, "Page not found")
    return Preview.model_validate(dict(row))


class PublicGroupCard(BaseModel):
    id: uuid.UUID
    name: str
    category: str
    description: str | None = None
    member_count: int


class PublicEventCard(BaseModel):
    id: uuid.UUID
    title: str
    starts_at: datetime
    ends_at: datetime | None = None


class PublicCommunity(BaseModel):
    groups: list[PublicGroupCard]
    events: list[PublicEventCard]


@router.get("/community", response_model=PublicCommunity)
async def community(
    response: Response,
    limit: int = Query(12, ge=1, le=48),
    db: AsyncSession = Depends(get_db),
) -> PublicCommunity:
    """Public groups (largest first) and upcoming events for visitors, with the sitemap's visibility rules.

    Only what already has a public page is listed: public groups whose owner is active, and
    upcoming events that are not cancelled and not inside a private group.
    """
    response.headers["Cache-Control"] = "public, max-age=300"
    groups = (
        await db.execute(
            select(Group.id, Group.name, Group.category, Group.description, Group.member_count)
            .where(Group.id.in_(public_group_ids()))
            .order_by(Group.member_count.desc(), Group.created_at, Group.id)
            .limit(limit)
        )
    ).mappings().all()
    event_ids = _sitemap_query("events").order_by(None).with_only_columns(Event.id)
    events = (
        await db.execute(
            select(Event.id, Event.title, Event.starts_at, Event.ends_at)
            .where(Event.id.in_(event_ids))
            .order_by(Event.starts_at, Event.id)
            .limit(limit)
        )
    ).mappings().all()
    return PublicCommunity(
        groups=[
            PublicGroupCard.model_validate(
                {**dict(g), "description": (g["description"] or "")[:240] or None}
            )
            for g in groups
        ],
        events=[PublicEventCard.model_validate(dict(e)) for e in events],
    )
