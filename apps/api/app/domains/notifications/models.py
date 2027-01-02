import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, Index, Integer, String, Text, func
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class Notification(Base):
    __tablename__ = "notifications"
    __table_args__ = (
        # Covers list_notifications(unread_only=True), unread_count(), and
        # mark_all_read(), which all filter on (user_id, is_read) together.
        Index("ix_notifications_user_id_is_read", "user_id", "is_read"),
        # The nightly retention clean-up deletes by age (app/services/retention).
        Index("ix_notifications_created_at", "created_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    kind: Mapped[str] = mapped_column(String(50), default="system", nullable=False)
    # The app address of the exact thing this is about ("projects/<id>?item=<id>"), without "#".
    link: Mapped[str | None] = mapped_column(String(300), nullable=True)
    is_read: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class EmailOutbox(Base):
    """Email intents, written in the same transaction as the business change
    that caused them and delivered later by a dispatcher (MAIL-01).

    The database is the source of truth: losing Redis or restarting the
    process cannot lose an intent. `event_key` makes enqueueing idempotent; it
    is also sent to the provider as the idempotency key, so a retry after a
    crash between "provider accepted" and "row marked SENT" does not send
    twice. No address is stored: it is read from the user at send time, and
    the row is deleted with the user.
    """

    __tablename__ = "email_outbox"
    __table_args__ = (Index("ix_email_outbox_due", "status", "next_attempt_at"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    event_key: Mapped[str] = mapped_column(String(200), nullable=False, unique=True)
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    kind: Mapped[str] = mapped_column(String(50), nullable=False)
    subject: Mapped[str] = mapped_column(String(255), nullable=False)
    html: Mapped[str] = mapped_column(Text, nullable=False)
    # Another address than the account's, for proof-of-control emails (domain verification,
    # RAP-F-047); NULL sends to the account's email.
    to_address: Mapped[str | None] = mapped_column(String(320), nullable=True)
    # PENDING -> SENT, or PENDING (retry with backoff) -> DEAD after the last
    # attempt; CANCELLED when the recipient has no usable address.
    status: Mapped[str] = mapped_column(String(20), default="PENDING", nullable=False)
    attempts: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    next_attempt_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    locked_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_error: Mapped[str | None] = mapped_column(String(100), nullable=True)
    provider_message_id: Mapped[str | None] = mapped_column(String(100), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


# Notification kinds are grouped into categories by prefix (see notifications.preferences).
NOTIFICATION_CATEGORIES = (
    "application",
    "job",
    "project",
    "contract",
    "message",
    "meeting",
    "connection",
    "group",
    "support",
    "organisation",
    "system",
)
EMAIL_MODES = ("immediate", "digest", "off")
FOLLOW_UP_DEFAULT_DAYS = 7
FOLLOW_UP_CHOICES = (0, 3, 5, 7, 14)


class NotificationPreference(Base):
    """Per-user delivery choices: in-app on/off and email immediate/digest/off per category."""

    __tablename__ = "notification_preferences"

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    # {"application": {"in_app": true, "email": "immediate"}, ...}; missing categories use defaults.
    categories: Mapped[dict[str, Any]] = mapped_column(
        JSON().with_variant(JSONB, "postgresql"), nullable=False, default=dict
    )
    digest_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=15)
    # Days without an employer reply before a follow-up reminder (RAP-F-033): NULL is the default
    # (FOLLOW_UP_DEFAULT_DAYS), 0 is never.
    follow_up_days: Mapped[int | None] = mapped_column(Integer, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )


class NotificationDigestItem(Base):
    """An email-worthy notification waiting for the user's next digest."""

    __tablename__ = "notification_digest_items"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    kind: Mapped[str] = mapped_column(String(50), nullable=False)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    link_path: Mapped[str | None] = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    sent_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True, index=True
    )


class PushSubscription(Base):
    """A Web Push subscription: `token` is the push endpoint URL, plus the browser keys."""

    __tablename__ = "push_subscriptions"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    token: Mapped[str] = mapped_column(String(512), nullable=False, unique=True)
    platform: Mapped[str] = mapped_column(String(16), nullable=False, default="web")
    p256dh: Mapped[str | None] = mapped_column(String(128), nullable=True)
    auth_secret: Mapped[str | None] = mapped_column(String(64), nullable=True)
    user_agent: Mapped[str | None] = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    last_seen_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
