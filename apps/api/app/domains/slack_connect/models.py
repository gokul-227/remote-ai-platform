"""
Customer Slack app ("Add to Slack" for an organisation), separate from the staff /rap app.

One connection per organisation (company profile). The bot token and the incoming-webhook
URL are stored only encrypted (crypto.py); the rest is what the console and the
organisation's managers see. OAuth states are one-time and stored as SHA-256 hashes.
Slack event ids are kept for a day to drop retried deliveries.
"""

import uuid
from datetime import datetime

from sqlalchemy import JSON, DateTime, ForeignKey, String, Text, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base

# What an organisation can have posted to its channel (all on after connecting).
KINDS = ("run_completed", "approvals", "team_activity")


class SlackConnection(Base):
    __tablename__ = "slack_connections"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    company_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("company_profiles.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
    )
    team_id: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    team_name: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    channel_id: Mapped[str] = mapped_column(String(32), nullable=False, default="")
    channel_name: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    scopes: Mapped[str] = mapped_column(String(300), nullable=False, default="")
    token_encrypted: Mapped[str | None] = mapped_column(Text, nullable=True)
    webhook_encrypted: Mapped[str | None] = mapped_column(Text, nullable=True)
    # active | revoked (disconnected here, uninstalled or tokens revoked in Slack)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="active", index=True)
    kinds: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    installed_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_delivery_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    last_error: Mapped[str | None] = mapped_column(String(120), nullable=True)


class SlackOAuthState(Base):
    __tablename__ = "slack_oauth_states"

    state_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    company_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("company_profiles.id", ondelete="CASCADE"), nullable=False
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class SlackEventReceipt(Base):
    __tablename__ = "slack_event_receipts"

    event_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    team_id: Mapped[str] = mapped_column(String(32), nullable=False, default="")
    received_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False, index=True
    )
