
"""Social feed domain Pydantic schemas."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.core.schemas import HttpUrlIn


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
