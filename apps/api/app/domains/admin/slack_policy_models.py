"""Staff policies for Slack owner notifications (app/services/slack_events.py)."""

import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class SlackEventPolicy(Base):
    """One row per event a staff member changed; no row means the defaults."""

    __tablename__ = "slack_event_policies"

    event: Mapped[str] = mapped_column(String(60), primary_key=True)
    enabled: Mapped[bool | None] = mapped_column(Boolean, nullable=True)  # None = default (on)
    threshold: Mapped[int | None] = mapped_column(Integer, nullable=True)  # None = env default
    reason: Mapped[str] = mapped_column(String(500), nullable=False)
    updated_by: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )


class StaffDevice(Base):
    """Devices a staff account has used, so a sign-in from a new one is announced in
    #security. Only a hash of the account and the version-less browser string is kept."""

    __tablename__ = "staff_devices"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    fingerprint: Mapped[str] = mapped_column(String(64), nullable=False)
    label: Mapped[str] = mapped_column(String(60), nullable=False, default="")
    first_seen_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    __table_args__ = (UniqueConstraint("user_id", "fingerprint", name="uq_staff_devices_user_fp"),)
