"""
Organisation members and roles.

    GET    /organisations/memberships/me               organisations I belong to (and pending invitations)
    GET    /organisations/{company_id}/members         members (any active member or owner)
    POST   /organisations/{company_id}/members         invite by email with a role (owner/admin);
                                                       same answer whether or not the email has an account
    PATCH  /organisations/{company_id}/members/{id}    change role (owner/admin; owner role is implicit)
    DELETE /organisations/{company_id}/members/{id}    remove or withdraw (owner/admin, or the member themself)
    POST   /organisations/invitations/{id}/accept      invited user accepts
    POST   /organisations/invitations/{id}/decline     invited user declines

Authorization is server-side through `companies.access`; the owner is the
profile's user and cannot be removed or demoted here.
"""

import uuid
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, EmailStr, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit_event
from app.core.config import settings
from app.core.database import get_db
from app.domains.admin.models import AuditEvent
from app.domains.auth.dependencies import get_current_user
from app.domains.auth.models import User
from app.domains.billing.team import SEAT_STATUSES, require_seat, seat_status
from app.domains.companies.access import role_in
from app.domains.companies.models import MANAGING_ROLES, CompanyProfile, OrganisationMember
from app.domains.companies.schemas import CompanyProfileResponse
from app.domains.companies.team_log import WORK_ACTIONS
from app.services.notifications.service import notify_user

router = APIRouter(prefix="/organisations", tags=["Organisation Members"])

ASSIGNABLE_ROLES = ("admin", "recruiter", "member")
TEAM_ACTIONS = (
    "team.invited",
    "team.role_changed",
    "team.removed",
    "team.left",
    "team.accepted",
    "team.declined",
    *WORK_ACTIONS,
)


class SeatsOut(BaseModel):
    enforced: bool
    used: int
    free: int
    paid: int
    included: int
    available: int


class InviteIn(BaseModel):
    email: EmailStr
    role: str = Field(default="member", pattern="^(admin|recruiter|member)$")


class RoleIn(BaseModel):
    role: str = Field(pattern="^(admin|recruiter|member)$")


class MemberOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    user_id: uuid.UUID
    role: str
    status: str
    full_name: str = ""
    email: str = ""
    created_at: datetime


class MembershipOut(BaseModel):
    membership_id: uuid.UUID | None
    role: str
    status: str
    organisation: CompanyProfileResponse


class TeamAuditOut(BaseModel):
    id: uuid.UUID
    action: str
    actor_name: str
    member_name: str
    previous_role: str | None = None
    role: str | None = None
    # Work done for the organisation (D-21): the job or contract title; the company page has none.
    subject: str | None = None
    created_at: datetime


class TeamAuditPage(BaseModel):
    events: list[TeamAuditOut]
    total: int
    has_more: bool


async def _audit_team(
    db: AsyncSession,
    company_id: uuid.UUID,
    actor: User,
    action: str,
    member: OrganisationMember,
    target: User | None,
    previous_role: str | None = None,
) -> None:
    # Snapshot names and roles only; no email addresses, IPs, tokens or global admin metadata.
    await record_audit_event(
        db,
        action,
        "organisation_team",
        str(company_id),
        actor.id,
        str(actor.role),
        {
            "actor_name": actor.full_name or "Member",
            "member_name": target.full_name if target and target.full_name else "Member",
            "member_id": str(member.id),
            "role": member.role,
            "previous_role": previous_role,
        },
    )


@router.get("/{company_id}/audit", response_model=TeamAuditPage)
async def team_audit(
    company_id: uuid.UUID,
    skip: int = Query(0, ge=0, le=10000),
    limit: int = Query(25, ge=1, le=100),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> TeamAuditPage:
    company = await _company(db, company_id)
    await _require(db, company, user, MANAGING_ROLES)
    filters = (
        AuditEvent.resource_type == "organisation_team",
        AuditEvent.resource_id == str(company.id),
        AuditEvent.action.in_(TEAM_ACTIONS),
    )
    total = int(await db.scalar(select(func.count()).select_from(AuditEvent).where(*filters)) or 0)
    rows = (
        await db.scalars(
            select(AuditEvent)
            .where(*filters)
            .order_by(AuditEvent.created_at.desc(), AuditEvent.id.desc())
            .offset(skip)
            .limit(limit)
        )
    ).all()
    return TeamAuditPage(
        events=[
            TeamAuditOut(
                id=e.id,
                action=e.action,
                actor_name=(e.payload or {}).get("actor_name", "Member"),
                member_name=(e.payload or {}).get("member_name", "Member"),
                previous_role=(e.payload or {}).get("previous_role"),
                role=(e.payload or {}).get("role"),
                subject=(e.payload or {}).get("subject"),
                created_at=e.created_at,
            )
            for e in rows
        ],
        total=total,
        has_more=skip + len(rows) < total,
    )


async def _company(db: AsyncSession, company_id: uuid.UUID) -> CompanyProfile:
    company = await db.get(CompanyProfile, company_id)
    if company is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Organisation not found")
    return company


async def _require(
    db: AsyncSession, company: CompanyProfile, user: User, roles: frozenset[str] | None
) -> str:
    role = await role_in(db, company, user.id)
    if role is None:
        # Not a member: do not reveal whether the organisation exists.
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Organisation not found")
    if roles is not None and role not in roles:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Your organisation role does not allow this")
    return role


def _member_out(m: OrganisationMember, u: User | None) -> MemberOut:
    return MemberOut(
        id=m.id,
        user_id=m.user_id,
        role=m.role,
        status=m.status,
        full_name=u.full_name if u else "",
        email=u.email if u else "",
        created_at=m.created_at,
    )


@router.get("/memberships/me", response_model=list[MembershipOut])
async def my_memberships(
    user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> list[MembershipOut]:
    out: list[MembershipOut] = []
    owned = await db.scalar(select(CompanyProfile).where(CompanyProfile.user_id == user.id))
    if owned is not None:
        out.append(
            MembershipOut(
                membership_id=None,
                role="owner",
                status="active",
                organisation=CompanyProfileResponse.model_validate(owned),
            )
        )
    rows = (
        await db.execute(
            select(OrganisationMember, CompanyProfile)
            .join(CompanyProfile, CompanyProfile.id == OrganisationMember.company_id)
            .where(OrganisationMember.user_id == user.id)
            .order_by(OrganisationMember.created_at)
        )
    ).all()
    for m, c in rows:
        out.append(
            MembershipOut(
                membership_id=m.id,
                role=m.role,
                status=m.status,
                organisation=CompanyProfileResponse.model_validate(c),
            )
        )
    return out


@router.get("/{company_id}/members", response_model=list[MemberOut])
async def list_members(
    company_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[MemberOut]:
    company = await _company(db, company_id)
    await _require(db, company, user, None)
    owner = await db.get(User, company.user_id)
    out = [
        MemberOut(
            id=company.id,  # the owner has no membership row; the profile id is a stable handle
            user_id=company.user_id,
            role="owner",
            status="active",
            full_name=owner.full_name if owner else "",
            email=owner.email if owner else "",
            created_at=company.created_at,
        )
    ]
    rows = (
        await db.execute(
            select(OrganisationMember, User)
            .join(User, User.id == OrganisationMember.user_id)
            .where(OrganisationMember.company_id == company.id)
            .order_by(OrganisationMember.created_at)
        )
    ).all()
    out.extend(_member_out(m, u) for m, u in rows)
    return out


INVITE_ANSWER = "If they have an account, they'll get an invitation."


class InviteOut(BaseModel):
    detail: str = INVITE_ANSWER


async def _limit_invites(db: AsyncSession, company: CompanyProfile, actor: User) -> None:
    """Cap invitations per organisation per rolling 24 hours, counting every attempt."""
    since = datetime.now(UTC) - timedelta(days=1)
    sent = await db.scalar(
        select(func.count())
        .select_from(AuditEvent)
        .where(
            AuditEvent.resource_type == "organisation_team",
            AuditEvent.resource_id == str(company.id),
            AuditEvent.action == "team.invite_requested",
            AuditEvent.created_at >= since,
        )
    )
    if (sent or 0) >= settings.ORG_INVITES_PER_DAY:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            "Your organization has sent a lot of invitations today. Try again tomorrow.",
        )
    # Not part of the team history (TEAM_ACTIONS); no email address is stored.
    await record_audit_event(
        db,
        "team.invite_requested",
        "organisation_team",
        str(company.id),
        actor.id,
        str(actor.role),
        {"actor_name": actor.full_name or "Member"},
    )


@router.post("/{company_id}/members", response_model=InviteOut, status_code=status.HTTP_202_ACCEPTED)
async def invite_member(
    company_id: uuid.UUID,
    body: InviteIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> InviteOut:
    """Invite a platform member by email.

    The answer is the same whether or not the address has an account, so the
    endpoint cannot be used to learn who is registered.
    """
    company = await _company(db, company_id)
    await _require(db, company, user, MANAGING_ROLES)
    await _limit_invites(db, company, user)
    target = await db.scalar(select(User).where(User.email == body.email.strip().lower()))
    if target is None or not target.is_active:
        # Same checks and answer as a real invitation: seats are checked as for a new invitee.
        await require_seat(db, company)
        return InviteOut()
    if target.id == company.user_id:
        raise HTTPException(status.HTTP_409_CONFLICT, "That person already owns this organisation")
    existing = await db.scalar(
        select(OrganisationMember).where(
            OrganisationMember.company_id == company.id, OrganisationMember.user_id == target.id
        )
    )
    if existing is not None and existing.status == "active":
        raise HTTPException(status.HTTP_409_CONFLICT, "Already a member")
    if existing is None or existing.status not in SEAT_STATUSES:
        # Paid team seats (only while billing is on): invites beyond the seats are refused.
        await require_seat(db, company)
    if existing is not None:
        existing.role = body.role
        existing.invited_by_id = user.id
        member = existing
    else:
        member = OrganisationMember(
            company_id=company.id,
            user_id=target.id,
            role=body.role,
            status="invited",
            invited_by_id=user.id,
        )
        db.add(member)
    await db.flush()
    await notify_user(
        db,
        target.id,
        "Organisation invitation",
        f"{company.name} invited you to join as {body.role}.",
        "organisation_invite",
        email_event_key=f"org-invite:{member.id}:{uuid.uuid4()}",
        email_link="#coprofile",
    )
    await db.flush()
    await db.refresh(member)
    await _audit_team(db, company.id, user, "team.invited", member, target)
    return InviteOut()


@router.patch("/{company_id}/members/{member_id}", response_model=MemberOut)
async def change_role(
    company_id: uuid.UUID,
    member_id: uuid.UUID,
    body: RoleIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> MemberOut:
    company = await _company(db, company_id)
    await _require(db, company, user, MANAGING_ROLES)
    member = await db.get(OrganisationMember, member_id)
    if member is None or member.company_id != company.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Member not found")
    previous_role = member.role
    member.role = body.role
    await db.flush()
    target = await db.get(User, member.user_id)
    if previous_role != body.role:
        await _audit_team(db, company.id, user, "team.role_changed", member, target, previous_role)
    return _member_out(member, target)


@router.delete("/{company_id}/members/{member_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_member(
    company_id: uuid.UUID,
    member_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    company = await _company(db, company_id)
    member = await db.get(OrganisationMember, member_id)
    if member is None or member.company_id != company.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Member not found")
    if (
        member.user_id != user.id
    ):  # leaving is always allowed; removing others needs a managing role
        await _require(db, company, user, MANAGING_ROLES)
    target = await db.get(User, member.user_id)
    await _audit_team(
        db,
        company.id,
        user,
        "team.left" if member.user_id == user.id else "team.removed",
        member,
        target,
    )
    await db.delete(member)
    await db.flush()


async def _invitation(db: AsyncSession, member_id: uuid.UUID, user: User) -> OrganisationMember:
    member = await db.get(OrganisationMember, member_id)
    if member is None or member.user_id != user.id or member.status != "invited":
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Invitation not found")
    return member


@router.post("/invitations/{member_id}/accept", response_model=MemberOut)
async def accept_invitation(
    member_id: uuid.UUID, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> MemberOut:
    member = await _invitation(db, member_id, user)
    member.status = "active"
    await db.flush()
    await _audit_team(db, member.company_id, user, "team.accepted", member, user)
    return _member_out(member, user)


@router.post("/invitations/{member_id}/decline", status_code=status.HTTP_204_NO_CONTENT)
async def decline_invitation(
    member_id: uuid.UUID, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> None:
    member = await _invitation(db, member_id, user)
    await _audit_team(db, member.company_id, user, "team.declined", member, user)
    await db.delete(member)
    await db.flush()


@router.get("/{company_id}/seats", response_model=SeatsOut)
async def seats(
    company_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, int | bool]:
    """Team seats used and included (free seats plus paid Extra team seats)."""
    company = await _company(db, company_id)
    await _require(db, company, user, MANAGING_ROLES)
    return await seat_status(db, company)
