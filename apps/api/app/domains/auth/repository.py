"""
Repository pattern implementation for User persistence.
"""

import re
import uuid
from collections.abc import Sequence

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.logging import get_logger
from app.domains.auth.models import MemberReferral, User, UserRole
from app.domains.auth.schemas import UserCreate, UserUpdate

logger = get_logger(__name__)


class UserRepository:
    def __init__(self, db: AsyncSession, referral: str | None = None):
        self.referral = referral
        self.referred = False
        self.db = db

    async def get_by_id(self, user_id: uuid.UUID) -> User | None:
        stmt = select(User).where(User.id == user_id)
        result = await self.db.execute(stmt)
        return result.scalar_one_or_none()

    async def get_by_email(self, email: str) -> User | None:
        stmt = select(User).where(func.lower(User.email) == func.lower(email))
        result = await self.db.execute(stmt)
        return result.scalar_one_or_none()

    async def get_by_auth_subject(self, subject: str) -> User | None:
        stmt = select(User).where(User.auth_subject == subject)
        result = await self.db.execute(stmt)
        return result.scalar_one_or_none()

    async def create(self, data: UserCreate) -> User:
        user = User(
            auth_subject=data.auth_subject,
            email=data.email,
            full_name=data.full_name,
            role=data.role,
            avatar_url=data.avatar_url,
            is_active=data.is_active,
        )
        self.db.add(user)
        await self.db.flush()
        await self.db.refresh(user)
        if self.referral and re.fullmatch(r"[a-zA-Z0-9_-]{24}", self.referral):
            inviter = await self.db.scalar(
                select(User.id).where(User.referral_code == self.referral, User.is_active.is_(True))
            )
            if inviter and inviter != user.id:
                self.db.add(MemberReferral(member_id=user.id, inviter_id=inviter))
                await self.db.flush()
                self.referred = True
                from app.domains.analytics.service import emit_analytics_event

                await emit_analytics_event(self.db, "referral_attributed", user.id, {"channel": "invite_link"})
        await self._announce_signup()
        return user

    async def _announce_signup(self) -> None:
        """#signups: hourly aggregate spike alerts only."""
        from datetime import UTC, datetime, timedelta

        from app.core.config import settings
        from app.services import slack, slack_events

        if not slack.enabled():
            return
        try:
            since = datetime.now(UTC) - timedelta(hours=1)
            recent = await self.db.scalar(
                select(func.count()).select_from(User).where(User.created_at >= since)
            )
            limit = slack_events.threshold("growth.signup_spike") or settings.SLACK_SIGNUP_SPIKE_PER_HOUR
            if (recent or 0) > limit:
                slack.notify(
                    "signups",
                    f":chart_with_upwards_trend: Sign-up spike: {recent} in the last hour "
                    f"(threshold {limit})",
                    event="growth.signup_spike",
                    dedup_key=f"signup-spike:{datetime.now(UTC):%Y%m%d%H}",
                )
                slack.notify(
                    "security",
                    f":warning: Sign-up spike ({recent}/h) - check for automated account creation",
                    event="security.signup_spike",
                    dedup_key=f"signup-spike:{datetime.now(UTC):%Y%m%d%H}",
                )
        except Exception:  # noqa: BLE001 - an alert must never fail a sign-up
            logger.exception("Sign-up alert failed")

    async def update(self, user: User, data: UserUpdate) -> User:
        update_dict = data.model_dump(exclude_unset=True)
        for field, value in update_dict.items():
            setattr(user, field, value)
        await self.db.flush()
        await self.db.refresh(user)
        return user

    async def list_users(
        self,
        skip: int = 0,
        limit: int = 50,
        role: UserRole | None = None,
        is_active: bool | None = None,
        q: str | None = None,
    ) -> Sequence[User]:
        stmt = self._matching_users(role, is_active, q)
        stmt = stmt.offset(skip).limit(limit).order_by(User.created_at.desc(), User.id)
        result = await self.db.execute(stmt)
        return result.scalars().all()

    async def count(
        self,
        role: UserRole | None = None,
        is_active: bool | None = None,
        q: str | None = None,
    ) -> int:
        stmt = self._matching_users(role, is_active, q).with_only_columns(func.count(User.id))
        result = await self.db.execute(stmt)
        return result.scalar_one() or 0

    @staticmethod
    def _matching_users(role: UserRole | None, is_active: bool | None, q: str | None):
        stmt = select(User)
        if q:
            pattern = f"%{q.strip().lower()}%"
            stmt = stmt.where(
                or_(func.lower(User.email).like(pattern), func.lower(User.full_name).like(pattern))
            )
        if role is not None:
            stmt = stmt.where(User.role == role)
        if is_active is not None:
            stmt = stmt.where(User.is_active == is_active)
        return stmt
