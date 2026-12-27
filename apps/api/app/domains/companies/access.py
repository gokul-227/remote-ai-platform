"""
Organisation-level authorization.

`resolve_company_for(db, user, roles)` answers "which organisation is this
user acting for, and may they do this?" in one place, so jobs, applications
and the organisation page all agree. The profile owner always qualifies;
other users qualify through an *active* `organisation_members` row whose
role is in `roles`. Staff (ADMIN) are handled by the callers as before.

A member of several organisations picks the one to act for (RAP-F-021, `X-Organisation-Id`,
app/core/organisation_context.py); a choice they may not act for is refused with 403, never
silently replaced by another organisation.
"""

import uuid
from collections.abc import Iterable

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.organisation_context import active_organisation
from app.domains.auth.models import User
from app.domains.companies.models import CompanyProfile, OrganisationMember


async def role_in(db: AsyncSession, company: CompanyProfile, user_id: uuid.UUID) -> str | None:
    """The user's effective role in the organisation, or None."""
    if company.user_id == user_id:
        return "owner"
    row = await db.scalar(
        select(OrganisationMember.role).where(
            OrganisationMember.company_id == company.id,
            OrganisationMember.user_id == user_id,
            OrganisationMember.status == "active",
        )
    )
    return row


async def resolve_company_for(
    db: AsyncSession, user: User, roles: Iterable[str] | None = None
) -> CompanyProfile | None:
    """The organisation the user chose (and may act for), else the one they own, else the first one
    where they hold one of `roles`."""
    chosen = active_organisation.get()
    if chosen is not None:
        company = await db.get(CompanyProfile, chosen)
        role = await role_in(db, company, user.id) if company and not company.is_personal else None
        if role is None or (roles is not None and role != "owner" and role not in set(roles)):
            raise HTTPException(
                403, "You can't do this for the chosen organisation. Switch organisation and try again."
            )
        return company
    # A personal workspace (private boards) is not an organization for hiring or the company page.
    owned = await db.scalar(
        select(CompanyProfile).where(CompanyProfile.user_id == user.id, CompanyProfile.is_personal.is_(False))
    )
    if owned is not None:
        return owned
    wanted = set(roles) if roles is not None else None
    stmt = (
        select(CompanyProfile)
        .join(OrganisationMember, OrganisationMember.company_id == CompanyProfile.id)
        .where(OrganisationMember.user_id == user.id, OrganisationMember.status == "active")
        .order_by(OrganisationMember.created_at)
    )
    if wanted is not None:
        stmt = stmt.where(OrganisationMember.role.in_(sorted(wanted)))
    return await db.scalar(stmt.limit(1))


async def companies_for(
    db: AsyncSession, user: User, roles: Iterable[str] | None = None
) -> list[CompanyProfile]:
    """Every organisation the user may act for (owned first)."""
    out: list[CompanyProfile] = []
    owned = await db.scalar(
        select(CompanyProfile).where(CompanyProfile.user_id == user.id, CompanyProfile.is_personal.is_(False))
    )
    if owned is not None:
        out.append(owned)
    wanted = set(roles) if roles is not None else None
    stmt = (
        select(CompanyProfile)
        .join(OrganisationMember, OrganisationMember.company_id == CompanyProfile.id)
        .where(OrganisationMember.user_id == user.id, OrganisationMember.status == "active")
        .order_by(OrganisationMember.created_at)
    )
    if wanted is not None:
        stmt = stmt.where(OrganisationMember.role.in_(sorted(wanted)))
    for company in (await db.execute(stmt)).scalars().all():
        if owned is None or company.id != owned.id:
            out.append(company)
    return out


async def member_company_ids(db: AsyncSession, user_id: uuid.UUID) -> set[uuid.UUID]:
    """Organisations the user owns or is an active member of (any role)."""
    owned = set(
        (
            await db.execute(select(CompanyProfile.id).where(CompanyProfile.user_id == user_id))
        ).scalars()
    )
    joined = set(
        (
            await db.execute(
                select(OrganisationMember.company_id).where(
                    OrganisationMember.user_id == user_id, OrganisationMember.status == "active"
                )
            )
        ).scalars()
    )
    return owned | joined


async def followed_company_ids(db: AsyncSession, user_id: uuid.UUID) -> set[uuid.UUID]:
    """Company pages the user follows."""
    from app.domains.companies.models import CompanyFollow

    rows = await db.execute(
        select(CompanyFollow.company_id).where(CompanyFollow.user_id == user_id)
    )
    return set(rows.scalars())
