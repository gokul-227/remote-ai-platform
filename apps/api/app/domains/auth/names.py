"""Display-name backfill from WorkOS profiles.

Only placeholder names are replaced, and only when a verified WorkOS profile
supplies a name. A name the member typed is never overwritten; email addresses
are never used to infer public names.
"""

from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.logging import get_logger
from app.domains.auth import workos_client
from app.domains.auth.models import User, UserIdentity, is_placeholder_name

logger = get_logger(__name__)
BATCH = 200


def _derived(user: User) -> bool:
    return is_placeholder_name(user.full_name)


async def backfill_workos_names(db: AsyncSession, limit: int = BATCH) -> dict[str, Any]:
    if not workos_client.is_configured():
        return {"skipped": "workos not configured"}
    rows = (
        await db.execute(
            select(User, UserIdentity.subject)
            .join(UserIdentity, UserIdentity.user_id == User.id)
            .where(UserIdentity.provider == "workos")
            .order_by(User.created_at.desc())
        )
    ).all()
    checked = updated = 0
    for user, subject in rows:
        if checked >= limit:
            break
        if not _derived(user):
            continue
        checked += 1
        try:
            profile = await workos_client.get_user(subject)
        except workos_client.PROVIDER_ERRORS as exc:  # the next run retries
            logger.info("WorkOS profile lookup failed", error=type(exc).__name__)
            continue
        name = " ".join(
            str(profile.get(k) or "").strip() for k in ("first_name", "last_name")
        ).strip()
        if name and name != user.full_name:
            user.full_name = name[:255]
            updated += 1
    await db.commit()
    return {"checked": checked, "updated": updated}
