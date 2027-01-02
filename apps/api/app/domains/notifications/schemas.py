"""Response models for the notifications API (A-15: typed contracts)."""

from __future__ import annotations

from pydantic import BaseModel


class NotificationOut(BaseModel):
    id: str
    title: str
    body: str
    kind: str
    link: str | None = None  # app address of the exact thing, without "#"
    is_read: bool
    created_at: str  # ISO-8601, as the web app has always received it


class CategoryPrefOut(BaseModel):
    in_app: bool
    email: str  # immediate | digest | off
    push: bool


class PreferencesOut(BaseModel):
    categories: dict[str, CategoryPrefOut]
    digest_minutes: int
    configured: bool
    follow_up_days: int = 7  # remind after this many days without a reply; 0 = never


class PushConfigOut(BaseModel):
    enabled: bool
    vapid_key: str | None = None


class UnreadCountOut(BaseModel):
    count: int
