
"""Social feed domain Pydantic schemas."""

import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, Field

from app.core.schemas import HttpUrlIn
from app.domains.network.schemas import SuggestionOut


class PostCreate(BaseModel):
    content: str = Field(min_length=1, max_length=3000)
    image_url: HttpUrlIn = None
    # An image uploaded through POST /files/upload (public posts only).
    image_file_id: uuid.UUID | None = None
    link_url: HttpUrlIn = None
    link_preview_title: str | None = Field(default=None, max_length=255)
    visibility: str = Field(default="PUBLIC", pattern="^(PUBLIC|CONNECTIONS|PRIVATE)$")


class PostUpdate(BaseModel):
    content: str | None = Field(default=None, min_length=1, max_length=3000)
    visibility: str | None = Field(default=None, pattern="^(PUBLIC|CONNECTIONS|PRIVATE)$")


class CompanyPostCreate(BaseModel):
    """A post published as an organisation. Company page posts are always PUBLIC."""

    content: str = Field(min_length=1, max_length=3000)
    image_url: HttpUrlIn = None
    # An image uploaded through POST /files/upload (public posts only).
    image_file_id: uuid.UUID | None = None
    link_url: HttpUrlIn = None
    link_preview_title: str | None = Field(default=None, max_length=255)


class CompanySummary(BaseModel):
    id: uuid.UUID
    name: str
    logo_url: str | None = None


class AuthorSummary(BaseModel):
    id: uuid.UUID
    full_name: str
    avatar_url: str | None = None
    role: str

    model_config = {"from_attributes": True}


class CommentResponse(BaseModel):
    id: uuid.UUID
    post_id: uuid.UUID
    author_id: uuid.UUID
    author: AuthorSummary | None = None
    content: str
    created_at: datetime

    model_config = {"from_attributes": True}


class PostResponse(BaseModel):
    id: uuid.UUID
    author_id: uuid.UUID
    author: AuthorSummary | None = None
    # Set on posts published as an organisation: show the page as the author.
    company_id: uuid.UUID | None = None
    company: CompanySummary | None = None
    content: str
    image_url: str | None = None
    link_url: str | None = None
    link_preview_title: str | None = None
    visibility: str
    like_count: int
    comment_count: int
    liked_by_me: bool = False
    my_reaction: str | None = None
    reaction_counts: dict[str, int] = Field(default_factory=dict)
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class CommentCreate(BaseModel):
    content: str = Field(min_length=1, max_length=1000)


class FeedResponse(BaseModel):
    posts: list[PostResponse]
    total: int
    page: int
    page_size: int
    has_more: bool


class CompanyPostsResponse(FeedResponse):
    # Whether the viewer may publish, edit and delete posts as this organisation.
    can_post: bool = False


REACTIONS = ("LIKE", "CELEBRATE", "SUPPORT", "INSIGHTFUL", "CURIOUS")


class ReactionIn(BaseModel):
    reaction: Literal["LIKE", "CELEBRATE", "SUPPORT", "INSIGHTFUL", "CURIOUS"]


# ── Feed stream and outside reading (A-15: typed contracts) ─────────────────


class ExternalSourceOut(BaseModel):
    name: str
    label: str | None = None
    homepage: str | None = None


class ExternalItemOut(BaseModel):
    """An attributed link from a public source (`stream.external_out`)."""

    id: uuid.UUID
    title: str
    excerpt: str | None = None
    url: str
    discussion_url: str | None = None
    author_name: str | None = None
    image_url: str | None = None
    tags: list[str] = []
    published_at: datetime
    score: int = 0
    source: ExternalSourceOut


class ExternalPageOut(BaseModel):
    items: list[ExternalItemOut]
    total: int
    page: int
    page_size: int
    has_more: bool
    external: bool = True


class StreamJobOut(BaseModel):
    id: uuid.UUID
    title: str
    slug: str
    company_name: str
    company_logo: str | None = None
    location: str | None = None
    is_remote: bool | None
    job_type: str
    posted_at: datetime | None = None


class StreamPostItem(BaseModel):
    type: Literal["post"]
    tier: str
    post: PostResponse


class StreamExternalItem(BaseModel):
    type: Literal["external"]
    tier: str
    external: ExternalItemOut


class StreamJobItem(BaseModel):
    type: Literal["job"]
    tier: str
    job: StreamJobOut


class StreamJobsItem(BaseModel):
    type: Literal["jobs"]
    jobs: list[StreamJobOut]


class StreamPeopleItem(BaseModel):
    type: Literal["people"]
    people: list[SuggestionOut]


class StreamWelcomeItem(BaseModel):
    type: Literal["welcome"]


StreamItem = Annotated[
    StreamPostItem | StreamExternalItem | StreamJobItem | StreamJobsItem | StreamPeopleItem | StreamWelcomeItem,
    Field(discriminator="type"),
]


class StreamPageOut(BaseModel):
    items: list[StreamItem]
    next_cursor: str | None = None
    has_more: bool
    personalized: bool


class TopicsOut(BaseModel):
    topics: list[str]


class ReactionStateOut(BaseModel):
    my_reaction: str | None = None
    like_count: int


class LikeStateOut(BaseModel):
    liked: bool
    like_count: int


class ReportedOut(BaseModel):
    reported: bool
    duplicate: bool


# ── Staff console: outside reading moderation ───────────────────────────────


class AdminExternalItemOut(ExternalItemOut):
    hidden_at: datetime | None = None
    hidden_reason: str | None = None
    report_count: int


class ItemReportOut(BaseModel):
    id: uuid.UUID
    reason: str
    created_at: datetime


class ItemHiddenOut(BaseModel):
    id: uuid.UUID
    hidden: bool


class DomainBlockOut(BaseModel):
    id: uuid.UUID
    domain: str
    reason: str
    created_at: datetime


class DomainBlockedOut(BaseModel):
    id: uuid.UUID
    domain: str
    purged: int


class NewsFeedOut(BaseModel):
    id: uuid.UUID
    label: str
    url: str
    category: str
    origin: str
    enabled: bool
    last_fetched_at: datetime | None = None
    last_new_items: int
    consecutive_failures: int
    last_error: str | None = None


class FeedToggledOut(BaseModel):
    id: uuid.UUID
    enabled: bool


class FeedStatsOut(BaseModel):
    total: int
    last_24h: int
    hidden: int
    per_source: dict[str, int]
    feeds_enabled: int
    retention_days: int
