"""Paid hiring (D-24…D-26; plans per OD-RAP-01, earlier D-37): employer-side hiring needs Max or Ultra.

Like LinkedIn, finding work, applying, freelancing, browsing people and the network stay free.
Posting and managing jobs, seeing applicants, inviting candidates, matching candidates to a job and
sending contract or task offers need the organisation's Hire plan (`applicant_pipeline`); searching
all candidates needs Ultra (`candidate_search`). Max allows 3 active job posts, Ultra 25 (`active_jobs_limit`). Contracts already signed are never blocked.

The paywall is on only while billing is on (D-25): `BILLING_ENABLED` and `HIRING_PAYWALL_ENABLED`.
Off, every function here allows everything, so hiring works exactly as before.

The plan belongs to the organisation's owner (who pays). Its owner, admins and recruiters use it
within the organisation's seats (D-26); after a downgrade, members beyond the seats (latest first)
lose access until a seat frees up.
"""

import uuid
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.exceptions import PaymentRequired
from app.domains.auth.models import User, UserRole
from app.domains.billing import grants
from app.domains.billing.catalog import LAUNCH_ITEMS

HIRE = "applicant_pipeline"  # Max and Ultra (and the retired Pro Max, Hire and Hire Pro)
HIRE_PRO = "candidate_search"  # Ultra (and the retired Hire Pro)
JOB_LIMIT = "active_jobs_limit"  # Max 3, Ultra 25
UPGRADE_PATH = "/pricing?feature=hiring"


def _plans_with(key: str) -> list[str]:
    """Names of the plans on sale that give `key`, in price order: derived from plans.json
    (through the launch catalogue), never typed here (F070)."""
    names: list[str] = []
    for item in LAUNCH_ITEMS:
        if item["billing_interval"] == "month" and item["grants"].get(key) and item["name"] not in names:
            names.append(item["name"])
    return names


def _either(names: list[str]) -> str:
    return names[0] if len(names) < 2 else f"{', '.join(names[:-1])} or {names[-1]}"


_HIRING_PLANS = _either(_plans_with(HIRE))
_SEARCH_PLAN = _either(_plans_with(HIRE_PRO))
_MOST_JOBS, _MOST_JOBS_PLAN = max(
    ((int(i["grants"].get(JOB_LIMIT) or 0), i["name"]) for i in LAUNCH_ITEMS), default=(0, "")
)

PLAN_REQUIRED = (
    f"Hiring on Remote AI Platform needs {_HIRING_PLANS} for your organisation: posting jobs, "
    "reviewing applicants and sending offers. Choose a plan on the Pricing page."
)
PRO_REQUIRED = (
    f"Searching all candidates is part of {_SEARCH_PLAN}. Choose {_SEARCH_PLAN} on the Pricing page."
)
JOB_LIMIT_REACHED = (
    f"Your plan's active job limit is reached. Close a job, or choose {_MOST_JOBS_PLAN} for up to "
    f"{_MOST_JOBS} active jobs on the Pricing page."
)
NO_SEAT = (
    "Your organisation's plan has no free seat for you. Ask the owner to add seats or remove "
    "a member, then try again."
)


def paywall_on() -> bool:
    return bool(settings.BILLING_ENABLED) and bool(settings.HIRING_PAYWALL_ENABLED)


async def _within_seats(db: AsyncSession, company: Any, user: User) -> bool:
    """The owner always has a seat; members keep theirs in the order they joined."""
    if company.user_id == user.id:
        return True
    from app.domains.billing.team import seat_status
    from app.domains.companies.models import OrganisationMember

    included = int((await seat_status(db, company))["included"])
    members = (
        await db.scalars(
            select(OrganisationMember.user_id)
            .where(
                OrganisationMember.company_id == company.id, OrganisationMember.status == "active"
            )
            .order_by(OrganisationMember.created_at, OrganisationMember.id)
        )
    ).all()
    return user.id in members[:included]


async def has_hiring_plan(db: AsyncSession, company: Any, *, key: str = HIRE) -> bool:
    """True while billing is off, or when the organisation's owner holds the plan benefit."""
    if not paywall_on():
        return True
    return await grants.has_entitlement(db, company.user_id, key)


async def require_hiring(
    db: AsyncSession, user: User, company: Any | None, *, key: str = HIRE, strict: bool = False
) -> None:
    """Refuse (402) employer-side hiring without the plan or a seat. Staff and paywall-off pass.

    `company` is the organisation the caller acts for (from `resolve_company_for`). None means the
    caller has no organisation: endpoints that need one answer that themselves, so this passes,
    unless `strict` (hiring that does not need an organisation, e.g. a contract offer), which
    refuses because the plan belongs to an organisation.
    """
    if not paywall_on() or user.role == UserRole.ADMIN:
        return
    if company is None:
        if strict:
            raise PaymentRequired(PLAN_REQUIRED, UPGRADE_PATH, "HIRE_REQUIRED")
        return
    if not await grants.has_entitlement(db, company.user_id, key):
        if key == HIRE_PRO:
            raise PaymentRequired(PRO_REQUIRED, UPGRADE_PATH, "HIRE_PRO_REQUIRED")
        raise PaymentRequired(PLAN_REQUIRED, UPGRADE_PATH, "HIRE_REQUIRED")
    if not await _within_seats(db, company, user):
        raise PaymentRequired(NO_SEAT, "/settings#team", "NO_SEAT")


async def require_hiring_for(
    db: AsyncSession, user: User, *, key: str = HIRE, strict: bool = False
) -> Any | None:
    """Resolve the caller's hiring organisation and apply `require_hiring`. Returns the organisation."""
    if not paywall_on() or user.role == UserRole.ADMIN:
        return None
    from app.domains.companies.access import resolve_company_for
    from app.domains.companies.models import HIRING_ROLES

    company = await resolve_company_for(db, user, HIRING_ROLES)
    await require_hiring(db, user, company, key=key, strict=strict)
    return company


async def require_job_slot(db: AsyncSession, user: User, company: Any | None) -> None:
    """Refuse (402) a new or re-opened job post beyond the plan's active job limit (D-37).

    Only while the paywall is on; staff pass. A plan without a limit key (the retired Hire and
    Hire Pro) is unlimited, as it was when it was sold."""
    if not paywall_on() or user.role == UserRole.ADMIN or company is None:
        return
    limit = await grants.max_value(db, company.user_id, JOB_LIMIT)
    if limit <= 0:
        return
    from sqlalchemy import func

    from app.domains.jobs.models import JobPost

    active = int(
        await db.scalar(
            select(func.count(JobPost.id)).where(
                JobPost.company_id == company.id,
                JobPost.source == "DIRECT",
                JobPost.is_active.is_(True),
            )
        )
        or 0
    )
    if active >= limit:
        raise PaymentRequired(JOB_LIMIT_REACHED, UPGRADE_PATH, "JOB_LIMIT")


def paid_company_ids() -> Any:
    """Subquery: organisations whose owner holds Hire now. Job listings use it while the paywall is
    on, so an unpaid organisation's posts pause (D-25, "lock everything") and return on payment."""
    from app.domains.billing.models import Entitlement
    from app.domains.companies.models import CompanyProfile

    paid_owners = select(Entitlement.user_id).where(
        Entitlement.key == HIRE, Entitlement.quantity > 0, grants.in_force()
    )
    return select(CompanyProfile.id).where(CompanyProfile.user_id.in_(paid_owners))


async def job_paused(db: AsyncSession, job: Any) -> bool:
    """True when the paywall is on and the job is a direct post of an organisation without Hire.
    Paused posts leave listings, answer 404 to outsiders and take no new applications (D-25)."""
    if not paywall_on() or job.company_id is None:
        return False
    from app.domains.companies.models import CompanyProfile

    owner_id = await db.scalar(
        select(CompanyProfile.user_id).where(CompanyProfile.id == job.company_id)
    )
    return owner_id is None or not await grants.has_entitlement(db, owner_id, HIRE)


async def record_benefit_use(
    db: AsyncSession, user: User, company: Any | None, benefit: str, subject: str | None = None
) -> None:
    """Log use of a paid hiring benefit in the team activity log (D-26). Paywall off: nothing."""
    if not paywall_on() or company is None:
        return
    from app.domains.companies.team_log import HIRING_BENEFIT_USED, record_team_activity

    await record_team_activity(
        db, company.id, user, HIRING_BENEFIT_USED, f"{benefit}: {subject or ''}".rstrip(": ")
    )


async def paid_owner_ids(db: AsyncSession, owner_ids: set[uuid.UUID]) -> set[uuid.UUID]:
    """Which organisation owners hold Hire now (for pausing unpaid organisations' job posts)."""
    if not owner_ids:
        return set()
    from app.domains.billing.models import Entitlement

    rows = await db.scalars(
        select(Entitlement.user_id).where(
            Entitlement.user_id.in_(owner_ids),
            Entitlement.key == HIRE,
            Entitlement.quantity > 0,
            grants.in_force(),
        )
    )
    return set(rows.all())
