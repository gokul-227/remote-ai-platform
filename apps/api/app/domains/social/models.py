"""
Social domain models — Posts, PostLikes, PostComments.
"""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    JSON,
    Boolean,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class Post(Base):
    __tablename__ = "posts"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    author_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    # Set when the post is published as an organisation (company page post):
    # author_id stays the member who wrote it, the page is shown as the author.
    company_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("company_profiles.id", ondelete="CASCADE"), nullable=True, index=True
    )
    content: Mapped[str] = mapped_column(Text, nullable=False)
    image_url: Mapped[str | None] = mapped_column(String(2048), nullable=True)
    # An image uploaded through Files. Served only while the post is PUBLIC, via
    # GET /social/posts/{id}/image (a redirect to a short-lived signed link).
    image_file_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("file_nodes.id", ondelete="SET NULL"), nullable=True, index=True
    )
    link_url: Mapped[str | None] = mapped_column(String(2048), nullable=True)
    link_preview_title: Mapped[str | None] = mapped_column(String(255), nullable=True)
    # PUBLIC | CONNECTIONS | PRIVATE
    visibility: Mapped[str] = mapped_column(
        String(20), default="PUBLIC", nullable=False, index=True
    )
    like_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    comment_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False, index=True
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )


class PostLike(Base):
    __tablename__ = "post_likes"
    __table_args__ = (UniqueConstraint("post_id", "user_id", name="uq_post_like"),)

    post_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("posts.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    # One reaction per person per post; changing it keeps the row (and the count).
    # LIKE, CELEBRATE, SUPPORT, INSIGHTFUL, CURIOUS
    reaction: Mapped[str] = mapped_column(String(20), default="LIKE", server_default="LIKE", nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class PostComment(Base):
    __tablename__ = "post_comments"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    post_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("posts.id", ondelete="CASCADE"), nullable=False, index=True
    )
    author_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    content: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class NewsItem(Base):
    """An external, attributed link ("From around the web"). Not a member post:
    title, a short excerpt (<= 300 chars), the author's name as the source
    publishes it, the original link and an image URL only where the source
    provides one (hotlinked lazily, never copied). See news.py.

    External items are disposable: deleted 30 days after publication
    (`news.purge_expired`). Member posts live in `posts` and are never
    removed automatically."""

    __tablename__ = "news_items"
    __table_args__ = (Index("ix_news_items_rank", "rank_at", "id"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    source: Mapped[str] = mapped_column(String(50), nullable=False, index=True)
    url: Mapped[str] = mapped_column(String(2048), nullable=False)
    # sha256 of the canonical URL: dedup across sources.
    url_hash: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    discussion_url: Mapped[str | None] = mapped_column(String(2048), nullable=True)
    title: Mapped[str] = mapped_column(String(300), nullable=False)
    excerpt: Mapped[str | None] = mapped_column(String(300), nullable=True)
    tags: Mapped[list[Any]] = mapped_column(
        JSON().with_variant(JSONB, "postgresql"), default=list, nullable=False
    )
    published_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)
    fetched_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)
    # Attribution for aggregated sources (NEWS_FEEDS: the publisher, not "Feeds").
    feed_label: Mapped[str | None] = mapped_column(String(200), nullable=True)
    feed_home: Mapped[str | None] = mapped_column(String(2048), nullable=True)
    author_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    # https URL the source itself publishes (og:image / media:content / cover).
    image_url: Mapped[str | None] = mapped_column(String(2048), nullable=True)
    # Source popularity (HN points, DEV reactions, Mastodon boosts + favourites).
    score: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    # Trending order: published_at plus a bounded popularity boost (news.rank_at).
    rank_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda ctx: ctx.get_current_parameters()["published_at"],
    )
    hidden_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    hidden_reason: Mapped[str | None] = mapped_column(String(300), nullable=True)
    report_count: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)


class NewsFeed(Base):
    """One public RSS/Atom feed polled by the NEWS_FEEDS source: the curated
    seed list (data/news_feeds.json) plus feeds discovered on the sites of
    employers we list jobs for (NEWS_DISCOVERY)."""

    __tablename__ = "news_feeds"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    url: Mapped[str] = mapped_column(String(2048), nullable=False)
    url_hash: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    label: Mapped[str] = mapped_column(String(200), nullable=False)
    homepage: Mapped[str | None] = mapped_column(String(2048), nullable=True)
    category: Mapped[str] = mapped_column(String(40), nullable=False, default="tech")
    origin: Mapped[str] = mapped_column(String(20), nullable=False, default="seed")  # seed | discovered
    company_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    interval_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=120)
    next_fetch_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, index=True)
    last_fetched_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_new_items: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    etag: Mapped[str | None] = mapped_column(String(255), nullable=True)
    last_modified: Mapped[str | None] = mapped_column(String(64), nullable=True)
    consecutive_failures: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    last_error: Mapped[str | None] = mapped_column(String(300), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class NewsBlock(Base):
    """Staff blocklist: a domain (and its subdomains) whose items are never
    stored or shown. Adding one purges what was already stored."""

    __tablename__ = "news_blocks"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    domain: Mapped[str] = mapped_column(String(255), nullable=False, unique=True)
    reason: Mapped[str] = mapped_column(String(300), nullable=False, default="")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class NewsReport(Base):
    """A member's report of an external item (one per member and item)."""

    __tablename__ = "news_reports"
    __table_args__ = (UniqueConstraint("item_id", "reporter_id", name="uq_news_report"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    item_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("news_items.id", ondelete="CASCADE"), nullable=False, index=True
    )
    reporter_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    reason: Mapped[str] = mapped_column(String(300), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class FeedTopicFollow(Base):
    """A topic (tag) a member follows; external items with that tag rank
    right after their network's posts."""

    __tablename__ = "feed_topic_follows"

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    topic: Mapped[str] = mapped_column(String(40), primary_key=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
