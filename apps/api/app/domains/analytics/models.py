"""
Analytics Domain Models — First-Party Activation Funnel Events.

Minimal, privacy-conscious event tracking: an event name (from a fixed
vocabulary — see `app.domains.analytics.schemas.EVENT_NAMES`), an optional
user id (null for unauthenticated visitors), a small JSON properties blob,
and a timestamp. Deliberately does NOT capture IP addresses, user agents,
device fingerprints, or any tracking-cookie identifier — see
`app/domains/admin/models.py`'s `AuditEvent` for that heavier, security-focused
audit trail, which this table is not a substitute for and does not duplicate.
"""

import uuid
from datetime import date, datetime
from typing import Any

from sqlalchemy import JSON, Date, DateTime, ForeignKey, String, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class AnalyticsEvent(Base):
    __tablename__ = "analytics_events"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
        index=True,
    )
    event_name: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    # Nullable: unauthenticated visitors generate funnel events (e.g. landing
    # page CTA clicks, anonymous searches) before an account exists. Never
    # derived from client input — always set server-side from the auth token.
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        nullable=True,
        index=True,
    )
    properties: Mapped[dict[str, Any]] = mapped_column(
        JSON().with_variant(JSONB, "postgresql"), default=dict, nullable=False
    )
    # Events from a browser without an account: the same salted daily hash as content views
    # (no IP or user agent stored), so staff dashboards can count people, not events (F065).
    visitor_key: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
        index=True,
    )

    def __repr__(self) -> str:
        return f"<AnalyticsEvent id={self.id} event_name={self.event_name} user_id={self.user_id}>"


class ContentView(Base):
    """One viewer seeing one profile, job or post on one day (deduplicated).

    Ownership is resolved at query time from the target, so this table holds no
    owner column; viewers are a user id or, for visitors, a salted daily hash.
    """

    __tablename__ = "content_views"
    __table_args__ = (UniqueConstraint("kind", "target_id", "viewer_key", "day", name="uq_content_view_daily"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    kind: Mapped[str] = mapped_column(String(10), nullable=False)
    target_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False, index=True)
    viewer_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    viewer_key: Mapped[str] = mapped_column(String(64), nullable=False)
    day: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
