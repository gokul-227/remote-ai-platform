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
from sqlalchemy import Select, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.cache import RedisCache
from app.core.database import get_db
from app.domains.auth.models import User
from app.domains.companies.models import CompanyProfile
from app.domains.engineers.models import EngineerProfile
from app.domains.jobs.repository import JobRepository
from app.domains.social.images import post_image_url
from app.domains.social.models import Post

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


@router.get("/sitemap-entries", response_model=list[SitemapEntry])
async def sitemap_entries(
    kind: Literal["people", "companies", "posts"],
    skip: int = Query(0, ge=0),
    limit: int = Query(5000, ge=1, le=10000),
    db: AsyncSession = Depends(get_db),
) -> list[SitemapEntry]:
    stmt = _sitemap_query(kind)
    rows = (await db.execute(stmt.offset(skip).limit(limit))).all()
    return [SitemapEntry(id=r[0], updated_at=r[1]) for r in rows]


def _sitemap_query(kind: Literal["people", "companies", "posts"]) -> Select:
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
            .where(User.is_active.is_(True))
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
    kinds: tuple[Literal["people", "companies", "posts"], ...] = ("people", "companies", "posts")
    for kind in kinds:
        query = _sitemap_query(kind).order_by(None).subquery()
        counts[kind] = int(await db.scalar(select(func.count()).select_from(query)) or 0)
    await cache.set_json("sitemap-counts", counts, ttl_seconds=900)
    return counts
