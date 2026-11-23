"""Weekly job-application allowance (owner decision, monetize v2).

The first BILLING_FREE_APPLICATIONS_WEEKLY applications in a rolling 7 days
are free. Beyond that, Premium (the `premium_badge` or `unlimited_applications`
grant) removes the limit, or one Apply pack credit (`application_credits`) is
spent per application. Invitations from an organisation and proposals on
freelance projects (which use proposal credits) never count. Only enforced
while BILLING_ENABLED, since otherwise nothing could be bought.
"""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.exceptions import PaymentRequired
from app.domains.applications.models import JobApplication
from app.domains.billing import grants
from app.domains.jobs.models import JobPost

UPGRADE_PATH = "/pricing?feature=applications"
UNLIMITED_KEYS = ("unlimited_applications", "premium_badge")


async def applications_this_week(db: AsyncSession, user_id: uuid.UUID) -> int:
    since = datetime.now(UTC) - timedelta(days=7)
    return int(
        await db.scalar(
            select(func.count(JobApplication.id))
            .join(JobPost, JobPost.id == JobApplication.job_id)
            .where(
                JobApplication.user_id == user_id,
                JobApplication.created_at >= since,
                JobApplication.invite_expires_at.is_(None),
                or_(JobPost.job_type.is_(None), func.lower(JobPost.job_type) != "freelance"),
            )
        )
        or 0
    )


async def _unlimited(db: AsyncSession, user_id: uuid.UUID) -> bool:
    for key in UNLIMITED_KEYS:
        if await grants.has_entitlement(db, user_id, key):
            return True
    return False


async def application_status(db: AsyncSession, user_id: uuid.UUID) -> dict[str, Any]:
    """What the remaining-count indicator shows."""
    free = settings.BILLING_FREE_APPLICATIONS_WEEKLY
    used = await applications_this_week(db, user_id)
    enforced = bool(settings.BILLING_ENABLED)
    unlimited = (not enforced) or await _unlimited(db, user_id)
    packs = await grants.balance(db, user_id, "application_credits") if enforced else 0
    free_left = max(free - used, 0)
    return {
        "enforced": enforced,
        "free_weekly": free,
        "used_this_week": used,
        "free_remaining": free_left,
        "pack_credits": packs,
        "unlimited": unlimited,
        "remaining": None if unlimited else free_left + packs,
        "upgrade_url": UPGRADE_PATH,
    }


async def spend_application(db: AsyncSession, user_id: uuid.UUID) -> str:
    """Admit one job application or raise 402. Returns how it was paid:
    "free", "premium" or "pack"."""
    if not settings.BILLING_ENABLED:
        return "free"
    free = settings.BILLING_FREE_APPLICATIONS_WEEKLY
    if await applications_this_week(db, user_id) < free:
        return "free"
    if await _unlimited(db, user_id):
        return "premium"
    if await grants.consume(db, user_id, "application_credits", 1):
        return "pack"
    raise PaymentRequired(
        f"You've used your {free} free applications for this week. Upgrade to Premium for "
        "unlimited applications, or add an Apply pack (20 more applications).",
        UPGRADE_PATH,
        "APPLICATION_LIMIT",
    )
