"""
Social Feed Router — posts, likes, comments, and feed endpoints.

Follows the domain pattern: models → schemas → repository → service → router.
Feed is deterministic (connection + self posts, recency-sorted) — ML ranking
can be introduced later via the feed algorithm abstraction.
"""

import uuid
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.sql.elements import ColumnElement

from app.core.config import settings
from app.core.database import get_db
from app.core.storage import generate_presigned_url
from app.domains.auth.dependencies import get_current_user, get_optional_user, require_role
from app.domains.auth.models import User, UserRole, display_name
from app.domains.companies.access import followed_company_ids, member_company_ids, role_in
from app.domains.companies.models import MANAGING_ROLES, CompanyProfile
from app.domains.network.models import Connection, UserBlock
from app.domains.social.images import check_attachable, post_image_url, servable_image
from app.domains.social.models import Post, PostComment, PostLike
from app.domains.social.schemas import (
    AuthorSummary,
    CommentCreate,
    CommentResponse,
    CompanyPostCreate,
    CompanyPostsResponse,
    CompanySummary,
    ExternalPageOut,
    FeedResponse,
    LikeStateOut,
    PostCreate,
    PostResponse,
    PostUpdate,
    ReactionIn,
    ReactionStateOut,
    ReportedOut,
    StreamPageOut,
    TopicsOut,
)

router = APIRouter(prefix="/social", tags=["Social Feed"])

POST_IMAGE_TTL = 300  # seconds a signed image link lives


# ── Helpers ────────────────────────────────────────────────────────────────────


def _author_summary(user: User) -> AuthorSummary:
    return AuthorSummary(
        id=user.id,
        full_name=display_name(user),
        avatar_url=user.avatar_url,
        role=user.role.value if hasattr(user.role, "value") else str(user.role),
    )


async def _get_post_or_404(post_id: uuid.UUID, db: AsyncSession) -> Post:
    post = await db.get(Post, post_id)
    if not post:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Post not found")
    return post


async def _can_manage_company(db: AsyncSession, company: CompanyProfile, user: User | None) -> bool:
    """Owner and admins manage the organisation page, including its posts."""
    if user is None:
        return False
    return (await role_in(db, company, user.id)) in MANAGING_ROLES


async def _require_post_editor(post: Post, user: User, db: AsyncSession, action: str) -> None:
    """Member posts: only the author. Company posts: whoever manages the page now."""
    if post.company_id is not None:
        company = await db.get(CompanyProfile, post.company_id)
        if company is not None and await _can_manage_company(db, company, user):
            return
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Only the organisation's owner or admins can {action} its posts",
        )
    if post.author_id != user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail=f"You can only {action} your own posts"
        )


async def _get_visible_post_or_404(post_id: uuid.UUID, current_user_id: uuid.UUID, db: AsyncSession) -> Post:
    """Like _get_post_or_404, but also enforces the post's own visibility —
    a PRIVATE or CONNECTIONS-only post must not be readable/likeable/
    commentable by a direct post_id lookup just because get_feed's own
    visibility filter was bypassed. Returns 404 rather than 403 either way
    so a caller can't distinguish "doesn't exist" from "not visible to you"."""
    post = await _get_post_or_404(post_id, db)
    if post.author_id == current_user_id:
        return post
    # A block in either direction hides the post from direct reads, reactions and
    # comments, like messages and meetings (it does not say who blocked whom).
    blocked = await db.scalar(
        select(UserBlock.id).where(
            or_(
                (UserBlock.blocker_id == current_user_id) & (UserBlock.blocked_id == post.author_id),
                (UserBlock.blocker_id == post.author_id) & (UserBlock.blocked_id == current_user_id),
            )
        ).limit(1)
    )
    if blocked is not None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Post not found")
    if post.visibility == "PUBLIC":
        return post
    if post.visibility == "CONNECTIONS":
        connected = await db.scalar(
            select(Connection).where(
                or_(
                    (Connection.sender_id == current_user_id) & (Connection.receiver_id == post.author_id),
                    (Connection.sender_id == post.author_id) & (Connection.receiver_id == current_user_id),
                ),
                Connection.status == "ACCEPTED",
            )
        )
        if connected:
            return post
    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Post not found")


async def _enrich_posts(
    posts: list[Post],
    current_user_id: uuid.UUID,
    db: AsyncSession,
) -> list[PostResponse]:
    """Attach author summary and liked_by_me flag to posts."""
    if not posts:
        return []

    post_ids = [p.id for p in posts]
    author_ids = list({p.author_id for p in posts})

    # Fetch all authors at once
    author_result = await db.execute(select(User).where(User.id.in_(author_ids)))
    authors = {u.id: u for u in author_result.scalars().all()}
    company_ids = {p.company_id for p in posts if p.company_id is not None}
    companies: dict[uuid.UUID, CompanyProfile] = {}
    if company_ids:
        rows = await db.execute(select(CompanyProfile).where(CompanyProfile.id.in_(company_ids)))
        companies = {c.id: c for c in rows.scalars().all()}

    # Fetch likes by current user for these posts
    liked_result = await db.execute(
        select(PostLike.post_id, PostLike.reaction).where(
            PostLike.post_id.in_(post_ids),
            PostLike.user_id == current_user_id,
        )
    )
    mine = dict(liked_result.tuples().all())
    liked_set = set(mine)
    counts: dict[uuid.UUID, dict[str, int]] = {}
    for pid, reaction, n in (
        await db.execute(
            select(PostLike.post_id, PostLike.reaction, func.count())
            .where(PostLike.post_id.in_(post_ids))
            .group_by(PostLike.post_id, PostLike.reaction)
        )
    ).all():
        counts.setdefault(pid, {})[reaction] = n

    enriched = []
    for post in posts:
        author = authors.get(post.author_id)
        company = companies.get(post.company_id) if post.company_id else None
        enriched.append(
            PostResponse(
                id=post.id,
                author_id=post.author_id,
                author=_author_summary(author) if author else None,
                company_id=post.company_id,
                company=CompanySummary(id=company.id, name=company.name, logo_url=company.logo_url)
                if company
                else None,
                content=post.content,
                image_url=post_image_url(post),
                link_url=post.link_url,
                link_preview_title=post.link_preview_title,
                visibility=post.visibility,
                like_count=post.like_count,
                comment_count=post.comment_count,
                liked_by_me=post.id in liked_set,
                my_reaction=mine.get(post.id),
                reaction_counts=counts.get(post.id, {}),
                created_at=post.created_at,
                updated_at=post.updated_at,
            )
        )
    return enriched


# ── Feed ───────────────────────────────────────────────────────────────────────


@router.get("/feed", response_model=FeedResponse, summary="Get personalized feed")
async def get_feed(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=50),
    q: str = Query(default="", max_length=200),
    order: Literal["latest", "most_liked"] = "latest",
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> FeedResponse:
    """
    Return a paginated feed of posts from:
    - the current user's own posts
    - users the current user is connected to (ACCEPTED connections)

    Posts are sorted by recency (newest first).
    """
    # Find accepted connection partner IDs
    conn_result = await db.execute(
        select(Connection).where(
            or_(
                Connection.sender_id == current_user.id,
                Connection.receiver_id == current_user.id,
            ),
            Connection.status == "ACCEPTED",
        )
    )
    connections = conn_result.scalars().all()
    connected_ids: set[uuid.UUID] = set()
    for conn in connections:
        partner = conn.receiver_id if conn.sender_id == current_user.id else conn.sender_id
        connected_ids.add(partner)

    # Author IDs to include in feed
    feed_author_ids = list(connected_ids | {current_user.id})

    visible = or_(Post.author_id == current_user.id, Post.visibility.in_(["PUBLIC", "CONNECTIONS"]))
    network_post: ColumnElement[bool] = Post.author_id.in_(feed_author_ids) & visible
    my_companies = await member_company_ids(db, current_user.id)
    my_companies |= await followed_company_ids(db, current_user.id)
    if my_companies:
        # Page posts of organisations I own, belong to or follow.
        network_post = or_(network_post, Post.company_id.in_(my_companies) & (Post.visibility == "PUBLIC"))
    filters: list[ColumnElement[bool]] = [network_post]
    if q.strip():
        filters.append(Post.content.icontains(q.strip(), autoescape=True))
    total = await db.scalar(select(func.count(Post.id)).where(*filters)) or 0
    offset = (page - 1) * page_size
    ordering: list[ColumnElement[Any]] = [Post.created_at.desc(), Post.id.desc()]
    if order == "most_liked":
        ordering.insert(0, Post.like_count.desc())
    posts_result = await db.execute(
        select(Post).where(*filters).order_by(*ordering).offset(offset).limit(page_size)
    )
    posts = posts_result.scalars().all()

    enriched = await _enrich_posts(list(posts), current_user.id, db)

    return FeedResponse(
        posts=enriched,
        total=total,
        page=page,
        page_size=page_size,
        has_more=(offset + len(posts)) < total,
    )


@router.get("/posts/public", response_model=FeedResponse, summary="Public post feed")
async def get_public_feed(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=50),
    q: str = Query(default="", max_length=200),
    order: Literal["latest", "most_liked"] = "latest",
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> FeedResponse:
    """Return public posts from all users, newest first."""
    filters: list[ColumnElement[bool]] = [Post.visibility == "PUBLIC"]
    if q.strip():
        filters.append(Post.content.icontains(q.strip(), autoescape=True))
    total = await db.scalar(select(func.count(Post.id)).where(*filters)) or 0
    offset = (page - 1) * page_size
    ordering: list[ColumnElement[Any]] = [Post.created_at.desc(), Post.id.desc()]
    if order == "most_liked":
        ordering.insert(0, Post.like_count.desc())
    posts_result = await db.execute(
        select(Post).where(*filters).order_by(*ordering).offset(offset).limit(page_size)
    )
    posts = posts_result.scalars().all()
    enriched = await _enrich_posts(list(posts), current_user.id, db)

    return FeedResponse(
        posts=enriched,
        total=total,
        page=page,
        page_size=page_size,
        has_more=(offset + len(posts)) < total,
    )


# ── Posts CRUD ─────────────────────────────────────────────────────────────────


@router.post(
    "/posts",
    status_code=status.HTTP_201_CREATED,
    response_model=PostResponse,
    summary="Create a post",
)
async def create_post(
    data: PostCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PostResponse:
    """Create a new post. The current user becomes the author."""
    if data.image_file_id is not None:
        await check_attachable(db, data.image_file_id, current_user.id, data.visibility)
    post = Post(
        author_id=current_user.id,
        content=data.content,
        image_url=data.image_url,
        image_file_id=data.image_file_id,
        link_url=data.link_url,
        link_preview_title=data.link_preview_title,
        visibility=data.visibility,
    )
    db.add(post)
    await db.flush()
    await db.refresh(post)

    return PostResponse(
        id=post.id,
        author_id=post.author_id,
        author=_author_summary(current_user),
        content=post.content,
        image_url=post_image_url(post),
        link_url=post.link_url,
        link_preview_title=post.link_preview_title,
        visibility=post.visibility,
        like_count=0,
        comment_count=0,
        liked_by_me=False,
        created_at=post.created_at,
        updated_at=post.updated_at,
    )


@router.get("/posts/{post_id}", response_model=PostResponse, summary="Get single post")
async def get_post(
    post_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PostResponse:
    post = await _get_visible_post_or_404(post_id, current_user.id, db)
    enriched = await _enrich_posts([post], current_user.id, db)
    return enriched[0]


@router.get(
    "/posts/{post_id}/image",
    response_class=RedirectResponse,
    status_code=status.HTTP_302_FOUND,
    summary="A public post's uploaded image (redirects to a short-lived signed link)",
)
async def post_image(post_id: uuid.UUID, db: AsyncSession = Depends(get_db)) -> RedirectResponse:
    """No sign-in: only images attached to PUBLIC posts of active members are served."""
    post = await db.get(Post, post_id)
    author = await db.get(User, post.author_id) if post else None
    node = await servable_image(db, post) if post and author and author.is_active else None
    url = (
        generate_presigned_url(settings.FILES_BUCKET, node.object_key, expires_hours=POST_IMAGE_TTL / 3600)
        if node and node.object_key
        else None
    )
    if not url:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Image not found")
    # Cache the redirect for less than the signed link lives.
    return RedirectResponse(
        url, status_code=status.HTTP_302_FOUND, headers={"Cache-Control": "public, max-age=240"}
    )


@router.patch("/posts/{post_id}", response_model=PostResponse, summary="Update own post")
async def update_post(
    post_id: uuid.UUID,
    data: PostUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PostResponse:
    post = await _get_post_or_404(post_id, db)
    await _require_post_editor(post, current_user, db, "edit")

    if data.content is not None:
        post.content = data.content
    if data.visibility is not None:
        if post.company_id is not None and data.visibility != "PUBLIC":
            raise HTTPException(status_code=422, detail="Company page posts are always public")
        post.visibility = data.visibility
    await db.flush()
    await db.refresh(post)

    enriched = await _enrich_posts([post], current_user.id, db)
    return enriched[0]


@router.delete(
    "/posts/{post_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Delete own post"
)
async def delete_post(
    post_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    post = await _get_post_or_404(post_id, db)
    await _require_post_editor(post, current_user, db, "delete")
    await db.delete(post)


# ── Company page posts ─────────────────────────────────────────────────────────
# A post published as an organisation is an ordinary `posts` row with
# company_id set (author_id stays the member who wrote it). They are PUBLIC,
# so they also reach the community feed, /posts/{id} and the sitemap.

PostKind = Literal["all", "text", "link", "image"]


def _kind_filter(kind: PostKind) -> list[ColumnElement[bool]]:
    if kind == "image":
        return [or_(Post.image_url.is_not(None), Post.image_file_id.is_not(None))]
    if kind == "link":
        return [Post.link_url.is_not(None)]
    if kind == "text":
        return [Post.image_url.is_(None), Post.image_file_id.is_(None), Post.link_url.is_(None)]
    return []


async def _company_or_404(company_id: uuid.UUID, db: AsyncSession) -> CompanyProfile:
    company = await db.get(CompanyProfile, company_id)
    if company is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Company not found")
    return company


@router.get(
    "/companies/{company_id}/posts",
    response_model=CompanyPostsResponse,
    summary="Posts published as an organisation (company page)",
)
async def list_company_posts(
    company_id: uuid.UUID,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=50),
    kind: PostKind = "all",
    current_user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> CompanyPostsResponse:
    """Readable without signing in, like the company page itself."""
    company = await _company_or_404(company_id, db)
    filters: list[ColumnElement[bool]] = [
        Post.company_id == company.id,
        Post.visibility == "PUBLIC",
        *_kind_filter(kind),
    ]
    total = await db.scalar(select(func.count(Post.id)).where(*filters)) or 0
    offset = (page - 1) * page_size
    posts = (
        await db.execute(
            select(Post)
            .where(*filters)
            .order_by(Post.created_at.desc(), Post.id.desc())
            .offset(offset)
            .limit(page_size)
        )
    ).scalars().all()
    viewer = current_user.id if current_user else uuid.UUID(int=0)
    return CompanyPostsResponse(
        posts=await _enrich_posts(list(posts), viewer, db),
        total=total,
        page=page,
        page_size=page_size,
        has_more=(offset + len(posts)) < total,
        can_post=await _can_manage_company(db, company, current_user),
    )


@router.post(
    "/companies/{company_id}/posts",
    status_code=status.HTTP_201_CREATED,
    response_model=PostResponse,
    summary="Publish a post as an organisation",
)
async def create_company_post(
    company_id: uuid.UUID,
    data: CompanyPostCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PostResponse:
    """Owner and admins of the organisation only; the post is always PUBLIC."""
    company = await _company_or_404(company_id, db)
    if not await _can_manage_company(db, company, current_user):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the organisation's owner or admins can post as it",
        )
    if data.image_file_id is not None:
        await check_attachable(db, data.image_file_id, current_user.id, "PUBLIC")
    post = Post(
        author_id=current_user.id,
        company_id=company.id,
        content=data.content,
        image_url=data.image_url,
        image_file_id=data.image_file_id,
        link_url=data.link_url,
        link_preview_title=data.link_preview_title,
        visibility="PUBLIC",
    )
    db.add(post)
    await db.flush()
    await db.refresh(post)
    return (await _enrich_posts([post], current_user.id, db))[0]


# ── Likes ──────────────────────────────────────────────────────────────────────


@router.put("/posts/{post_id}/reaction", response_model=ReactionStateOut, summary="Set or change my reaction to a post")
async def set_reaction(
    post_id: uuid.UUID,
    body: ReactionIn,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Idempotent: repeating the same call changes nothing; another reaction replaces mine."""
    post = await _get_visible_post_or_404(post_id, current_user.id, db)
    existing = await db.scalar(
        select(PostLike).where(PostLike.post_id == post_id, PostLike.user_id == current_user.id)
    )
    if existing:
        existing.reaction = body.reaction
    else:
        try:
            async with db.begin_nested():
                db.add(PostLike(post_id=post_id, user_id=current_user.id, reaction=body.reaction))
            await db.execute(update(Post).where(Post.id == post_id).values(like_count=Post.like_count + 1))
        except IntegrityError:
            # A concurrent request from this person created the row; just set the type.
            await db.execute(
                update(PostLike)
                .where(PostLike.post_id == post_id, PostLike.user_id == current_user.id)
                .values(reaction=body.reaction)
            )
    await db.flush()
    await db.refresh(post, ["like_count"])
    return {"my_reaction": body.reaction, "like_count": max(post.like_count, 0)}


@router.delete("/posts/{post_id}/reaction", response_model=ReactionStateOut, summary="Remove my reaction from a post")
async def remove_reaction(
    post_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    post = await _get_visible_post_or_404(post_id, current_user.id, db)
    result = await db.execute(
        delete(PostLike).where(PostLike.post_id == post_id, PostLike.user_id == current_user.id)
    )
    if result.rowcount:  # type: ignore[attr-defined]
        await db.execute(update(Post).where(Post.id == post_id).values(like_count=Post.like_count - 1))
    await db.refresh(post, ["like_count"])
    return {"my_reaction": None, "like_count": max(post.like_count, 0)}


@router.post("/posts/{post_id}/like", response_model=LikeStateOut, summary="Toggle like on a post")
async def toggle_like(
    post_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Toggle like on a post. Returns {liked: true/false, like_count: N}."""
    post = await _get_visible_post_or_404(post_id, current_user.id, db)

    existing = await db.scalar(
        select(PostLike).where(PostLike.post_id == post_id, PostLike.user_id == current_user.id)
    )

    # The counter is changed with an SQL expression, not read-modify-write, so
    # concurrent likes from different people are all counted.
    if existing:
        await db.delete(existing)
        await db.flush()
        delta, liked = -1, False
    else:
        try:
            async with db.begin_nested():
                db.add(PostLike(post_id=post_id, user_id=current_user.id))
            delta = 1
        except IntegrityError:
            delta = 0  # a concurrent request from this person already liked it
        liked = True
    if delta:
        await db.execute(update(Post).where(Post.id == post_id).values(like_count=Post.like_count + delta))
    await db.refresh(post, ["like_count"])
    return {"liked": liked, "like_count": max(post.like_count, 0)}


# ── Comments ───────────────────────────────────────────────────────────────────


@router.get(
    "/posts/{post_id}/comments", response_model=list[CommentResponse], summary="List post comments"
)
async def list_comments(
    post_id: uuid.UUID,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=50),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[CommentResponse]:
    await _get_visible_post_or_404(post_id, current_user.id, db)
    offset = (page - 1) * page_size
    comments_result = await db.execute(
        select(PostComment)
        .where(PostComment.post_id == post_id)
        .order_by(PostComment.created_at.asc(), PostComment.id.asc())
        .offset(offset)
        .limit(page_size)
    )
    comments = comments_result.scalars().all()

    # Fetch authors
    author_ids = list({c.author_id for c in comments})
    author_result = await db.execute(select(User).where(User.id.in_(author_ids)))
    authors = {u.id: u for u in author_result.scalars().all()}

    return [
        CommentResponse(
            id=c.id,
            post_id=c.post_id,
            author_id=c.author_id,
            author=_author_summary(authors[c.author_id]) if c.author_id in authors else None,
            content=c.content,
            created_at=c.created_at,
        )
        for c in comments
    ]


@router.post(
    "/posts/{post_id}/comments",
    status_code=status.HTTP_201_CREATED,
    response_model=CommentResponse,
    summary="Add a comment to a post",
)
async def add_comment(
    post_id: uuid.UUID,
    data: CommentCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> CommentResponse:
    post = await _get_visible_post_or_404(post_id, current_user.id, db)
    comment = PostComment(post_id=post_id, author_id=current_user.id, content=data.content)
    db.add(comment)
    # Increment comment count on the post
    post.comment_count = post.comment_count + 1
    await db.flush()
    await db.refresh(comment)
    return CommentResponse(
        id=comment.id,
        post_id=comment.post_id,
        author_id=comment.author_id,
        author=_author_summary(current_user),
        content=comment.content,
        created_at=comment.created_at,
    )


@router.delete(
    "/posts/{post_id}/comments/{comment_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a comment",
)
async def delete_comment(
    post_id: uuid.UUID,
    comment_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    comment = await db.get(PostComment, comment_id)
    if not comment or comment.post_id != post_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Comment not found")
    post = await _get_post_or_404(post_id, db)
    if comment.author_id != current_user.id:
        # The post's author (or the organisation's managers, for its page posts)
        # may remove comments left on it.
        try:
            await _require_post_editor(post, current_user, db, "moderate comments on")
        except HTTPException:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only the comment's author or the post's author can delete this comment",
            ) from None
    post.comment_count = max(0, post.comment_count - 1)
    await db.delete(comment)


# ── External reading ("From around the web") ────────────────────────────────
# Attributed links from public sources (app/domains/social/news.py). Never
# presented as member posts; sent with noindex because no source grants us
# the right to have its headlines indexed as our pages.


@router.get("/external", response_model=ExternalPageOut, summary="External reading from public sources (attributed links)")
async def list_external(
    response: Response,
    page: int = Query(default=1, ge=1, le=50),
    page_size: int = Query(default=20, ge=1, le=50),
    source: str | None = Query(default=None, max_length=50),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    from app.domains.social.models import NewsItem
    from app.domains.tasks.models import JobSource

    response.headers["X-Robots-Tag"] = "noindex, nofollow"
    allowed = set(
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
    if source:
        allowed &= {source.upper()}
    from datetime import UTC, datetime, timedelta

    filters: list[ColumnElement[bool]] = [
        NewsItem.source.in_(allowed or {"-"}),
        NewsItem.hidden_at.is_(None),
        NewsItem.published_at >= datetime.now(UTC) - timedelta(days=30),
    ]
    total = await db.scalar(select(func.count(NewsItem.id)).where(*filters)) or 0
    rows = (
        await db.execute(
            select(NewsItem)
            .where(*filters)
            .order_by(NewsItem.published_at.desc(), NewsItem.id.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    ).scalars().all()
    from app.domains.social.stream import external_out

    items = [external_out(r) for r in rows]
    return {
        "items": items,
        "total": total,
        "page": page,
        "page_size": page_size,
        "has_more": page * page_size < total,
        "external": True,
    }


@router.delete(
    "/external/{item_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Staff: remove an external item",
)
async def remove_external(
    item_id: uuid.UUID,
    _admin: User = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> None:
    from app.domains.social.models import NewsItem

    await db.execute(delete(NewsItem).where(NewsItem.id == item_id))
    await db.commit()


class ExternalReportIn(BaseModel):
    reason: str = Field(min_length=3, max_length=300)


REPORTS_TO_AUTO_HIDE = 3


@router.post(
    "/external/{item_id}/report",
    status_code=status.HTTP_201_CREATED,
    response_model=ReportedOut,
    summary="Report an external item (spam, misleading, offensive)",
)
async def report_external(
    item_id: uuid.UUID,
    body: ExternalReportIn,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """One report per member and item. Three reports hide the item until staff
    review it (unhide in the console or `/rap feed unhide`)."""
    from datetime import UTC, datetime

    from app.domains.social.models import NewsItem, NewsReport

    item = await db.get(NewsItem, item_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Item not found")
    try:
        async with db.begin_nested():
            db.add(NewsReport(item_id=item_id, reporter_id=current_user.id, reason=body.reason.strip()))
    except IntegrityError:
        return {"reported": True, "duplicate": True}
    await db.execute(
        update(NewsItem).where(NewsItem.id == item_id).values(report_count=NewsItem.report_count + 1)
    )
    await db.refresh(item, ["report_count", "hidden_at"])
    if item.report_count >= REPORTS_TO_AUTO_HIDE and item.hidden_at is None:
        item.hidden_at = datetime.now(UTC)
        item.hidden_reason = "Hidden automatically after member reports; awaiting review"
    await db.commit()
    return {"reported": True, "duplicate": False}


# ── "For you" stream (app/domains/social/stream.py) ─────────────────────────


@router.get("/stream", response_model=StreamPageOut, summary="Home feed: network, topics, trending external posts and jobs (infinite scroll)")
async def get_stream(
    response: Response,
    cursor: str | None = Query(default=None, max_length=600),
    limit: int = Query(default=20, ge=1, le=50),
    current_user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Never empty. Signed in: personalised; anonymous: the public stream."""
    return await _stream(response, cursor, limit, current_user, db)


@router.get("/stream/public", response_model=StreamPageOut, summary="Public home feed for visitors (no sign-in)")
async def get_public_stream(
    response: Response,
    cursor: str | None = Query(default=None, max_length=600),
    limit: int = Query(default=20, ge=1, le=50),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    return await _stream(response, cursor, limit, None, db)


async def _stream(
    response: Response, cursor: str | None, limit: int, user: User | None, db: AsyncSession
) -> dict[str, Any]:
    from app.domains.social.stream import Stream

    response.headers["X-Robots-Tag"] = "noindex, nofollow"
    viewer = user.id if user else uuid.UUID(int=0)

    async def enrich(posts: list[Post]) -> list[PostResponse]:
        return await _enrich_posts(posts, viewer, db)

    try:
        return await Stream(db, user).page(cursor, limit, enrich)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Invalid cursor") from exc


class TopicsIn(BaseModel):
    topics: list[str] = Field(default_factory=list, max_length=30)


def _clean_topics(raw: list[str]) -> list[str]:
    out: list[str] = []
    for t in raw:
        tag = str(t).strip().lower().lstrip("#").replace(" ", "")[:40]
        if tag and tag not in out:
            out.append(tag)
    return out


@router.get("/topics", response_model=TopicsOut, summary="Topics I follow in the feed")
async def get_topics(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    from app.domains.social.models import FeedTopicFollow

    rows = (
        await db.execute(
            select(FeedTopicFollow.topic)
            .where(FeedTopicFollow.user_id == current_user.id)
            .order_by(FeedTopicFollow.topic)
        )
    ).scalars().all()
    return {"topics": list(rows)}


@router.put("/topics", response_model=TopicsOut, summary="Replace the topics I follow")
async def put_topics(
    body: TopicsIn,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    from app.domains.social.models import FeedTopicFollow

    topics = _clean_topics(body.topics)
    await db.execute(delete(FeedTopicFollow).where(FeedTopicFollow.user_id == current_user.id))
    for t in topics:
        db.add(FeedTopicFollow(user_id=current_user.id, topic=t))
    await db.commit()
    return {"topics": sorted(topics)}
