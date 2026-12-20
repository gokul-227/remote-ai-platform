"""Names and emails for the ids staff lists carry, loaded in one query."""

import uuid
from collections.abc import Iterable

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domains.auth.models import User


async def people(db: AsyncSession, ids: Iterable[uuid.UUID | None]) -> dict[uuid.UUID, User]:
    """Users by id; unknown and deleted ids are simply missing."""
    wanted = {i for i in ids if i is not None}
    if not wanted:
        return {}
    rows = await db.execute(select(User).where(User.id.in_(wanted)))
    return {u.id: u for u in rows.scalars().all()}


def name_of(user: User | None) -> str | None:
    """Full name, or the email when the account has no name."""
    return (user.full_name or user.email) if user else None
