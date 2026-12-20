"""
User entity model for authentication and role management.
"""

import enum
import hashlib
import uuid
from datetime import datetime
from typing import TYPE_CHECKING, Optional

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy import Enum as SQLEnum
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base

if TYPE_CHECKING:
    from app.domains.companies.models import CompanyProfile
    from app.domains.engineers.models import EngineerProfile


class UserRole(enum.StrEnum):
    ENGINEER = "ENGINEER"
    COMPANY = "COMPANY"
    ADMIN = "ADMIN"


class User(Base):
    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
        index=True,
    )
    referral_code: Mapped[str | None] = mapped_column(String(24), unique=True, index=True)
    # Subject ("sub") of the user's identity in Supabase Auth.
    auth_subject: Mapped[str | None] = mapped_column(
        String(255),
        unique=True,
        nullable=True,
        index=True,
    )
    email: Mapped[str] = mapped_column(
        String(255),
        unique=True,
        nullable=False,
        index=True,
    )
    full_name: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
    )
    role: Mapped[UserRole] = mapped_column(
        SQLEnum(UserRole, name="user_role_enum", create_type=False),
        nullable=False,
        default=UserRole.ENGINEER,
    )
    # Optional two-step sign-in (TOTP), see app/domains/auth/mfa.py. Off by default.
    mfa_enabled: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false"
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        nullable=False,
    )
    # Access tokens issued at or before this instant are rejected (sign out everywhere).
    sessions_revoked_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    # Shown to signed-in members in the member list and suggestions (migration 101).
    listed_in_directory: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default="true"
    )
    avatar_url: Mapped[str | None] = mapped_column(
        Text,
        nullable=True,
    )
    # Uploaded profile photo (migration 097). When set, avatar_url points at the
    # GET /auth/users/{id}/photo redirect. use_alter: file_nodes also references users.
    avatar_file_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("file_nodes.id", ondelete="SET NULL", use_alter=True, name="fk_users_avatar_file_id"),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    # Relationships (lazy dynamic / optional)
    engineer_profile: Mapped[Optional["EngineerProfile"]] = relationship(
        "EngineerProfile",
        back_populates="user",
        uselist=False,
        cascade="all, delete-orphan",
    )
    company_profile: Mapped[Optional["CompanyProfile"]] = relationship(
        "CompanyProfile",
        back_populates="user",
        uselist=False,
        cascade="all, delete-orphan",
    )

    def __repr__(self) -> str:
        return f"<User id={self.id} email={self.email} role={self.role}>"


class DeletedIdentity(Base):
    """An identity whose account was deleted by its owner.

    Every token for this subject is refused, whenever it was issued: a
    refreshed token postdates the deletion but belongs to the old session, and
    the token's `iat` cannot tell the two apart. Signing up again creates a
    new Supabase user, i.e. a new subject and a fresh account.

    Only a hash of the subject is kept long term. The raw subject (a random
    UUID, no email or name) is held in `pending_subject` just until the
    Supabase user is erased, so a failed erasure can be retried (see
    app/domains/auth/erasure.py).
    """

    __tablename__ = "deleted_identities"

    subject_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    deleted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    pending_subject: Mapped[str | None] = mapped_column(String(64), nullable=True)
    provider_erased_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    provider_attempts: Mapped[int] = mapped_column(
        Integer, default=0, server_default="0", nullable=False
    )
    last_error: Mapped[str | None] = mapped_column(String(64), nullable=True)
    # Which identity provider holds `pending_subject`: "supabase" or "workos".
    provider: Mapped[str] = mapped_column(
        String(32), default="supabase", server_default="supabase", nullable=False
    )


def identity_hash(subject: str, provider: str = "supabase") -> str:
    # Preserve primary tombstones; domain-separate additional provider identities.
    if provider != "supabase":
        import json

        subject = json.dumps([provider, subject], separators=(",", ":"))
    return hashlib.sha256(subject.encode()).hexdigest()


class UserIdentity(Base):
    """A verified sign-in identity from an additional provider linked to a user.

    Supabase stays the primary identity (`users.auth_subject`, never overwritten).
    When another issuer is allow-listed (AUTH_EXTRA_ISSUERS, e.g. WorkOS AuthKit in
    staging), its subject is linked here on first sign-in: to an existing account
    only through a verified matching email, otherwise to a new account. Removing
    the issuer from the allow-list is the rollback; rows stay inert.
    """

    __tablename__ = "user_identities"
    __table_args__ = (
        UniqueConstraint("provider", "subject", name="uq_user_identities_provider_subject"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    provider: Mapped[str] = mapped_column(String(32), nullable=False)
    subject: Mapped[str] = mapped_column(String(255), nullable=False)
    email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    last_seen_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


# ── display names ───────────────────────────────────────────────────────────
# "Member" is the placeholder an account gets when the sign-in provider gave no
# name (e.g. a WorkOS email-code sign-up). Shown to others it reads as if the
# person had no name, so it is replaced: by the provider's first/last name
# when there is one; otherwise the UI asks the member to add their name.

PLACEHOLDER_NAMES = frozenset({"", "member"})


def is_placeholder_name(name: str | None) -> bool:
    return (name or "").strip().lower() in PLACEHOLDER_NAMES


def display_name(user: "User") -> str:
    """The name shown to other people."""
    if not is_placeholder_name(user.full_name):
        return user.full_name.strip()
    return "Name not set"


class UserMfa(Base):
    """A member's authenticator-app secret (encrypted) and hashed one-time backup codes."""

    __tablename__ = "user_mfa"

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    secret_encrypted: Mapped[str] = mapped_column(Text, nullable=False)
    confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    backup_codes: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    last_step: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    failed_attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    locked_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class MfaSession(Base):
    """A sign-in session that passed the two-step check (keyed by a hash of the session id)."""

    __tablename__ = "mfa_sessions"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    session_key: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    verified_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class MemberReferral(Base):
    __tablename__ = "member_referrals"
    __table_args__ = (CheckConstraint("member_id <> inviter_id", name="ck_referral_distinct"),)

    member_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    inviter_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    joined_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
