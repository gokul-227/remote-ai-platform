"""
Pydantic schemas for Authentication domain.
"""

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.domains.auth.models import UserRole


class UserBase(BaseModel):
    email: EmailStr
    full_name: str = Field(..., min_length=1, max_length=255)
    role: UserRole = UserRole.ENGINEER
    avatar_url: str | None = None


class UserCreate(UserBase):
    auth_subject: str | None = None
    is_active: bool = True


class UserUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=1, max_length=255)
    role: UserRole | None = None
    avatar_url: str | None = None
    is_active: bool | None = None


class UserResponse(UserBase):
    model_config = ConfigDict(from_attributes=True)

    # Stored values are returned as they are. Accounts without an email carry a reserved
    # placeholder address (auth/service.py) that EmailStr rejects, and one such row used to
    # fail /auth/me and every staff list that contained it.
    email: str  # type: ignore[assignment]
    full_name: str
    id: uuid.UUID
    is_active: bool
    created_at: datetime
    updated_at: datetime
    # Set by GET /auth/me only (None elsewhere): lets the web skip requests that would
    # only answer "no professional profile yet" with a 404 (A-13).
    has_professional_profile: bool | None = None
    # Shown to other signed-in members in the member list and suggestions.
    listed_in_directory: bool | None = None


class MessageOut(BaseModel):
    message: str


class AIUsageOut(BaseModel):
    """AI calls this week against the allowance (null = unlimited) and pack tokens left."""

    calls_used_this_week: int
    weekly_call_allowance: int | None = None
    calls_remaining_this_week: int | None = None
    pack_tokens_remaining: int
    used_this_month: int
    upgrade_url: str
