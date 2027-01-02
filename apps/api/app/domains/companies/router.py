"""
API Router for Company domain.
"""

import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.domains.applications.models import JobApplication
from app.domains.auth.dependencies import get_current_user, get_optional_user, require_role
from app.domains.auth.models import User, UserRole
from app.domains.companies.access import resolve_company_for
from app.domains.companies.models import HIRING_ROLES, CompanyFollow, CompanyProfile
from app.domains.companies.repository import CompanyRepository
from app.domains.companies.schemas import (
    CompanyFollowState,
    CompanyProfileCreate,
    CompanyProfileResponse,
    CompanyProfileUpdate,
    HiringOrganisation,
    HiringSummary,
)
from app.domains.companies.service import CompanyService
from app.domains.companies.team_log import COMPANY_UPDATED, record_team_activity
from app.domains.jobs.models import JobPost

router = APIRouter(prefix="/companies", tags=["Company Profiles"])


async def get_company_service(db: AsyncSession = Depends(get_db)) -> CompanyService:
    repo = CompanyRepository(db)
    return CompanyService(repo)


@router.get("/me", response_model=CompanyProfileResponse, responses={204: {"description": "No organisation for this account and role"}})
async def get_my_company(
    current_user: User = Depends(get_current_user),
    service: CompanyService = Depends(get_company_service),
    allow_missing: bool = False,
) -> CompanyProfileResponse | Response:
    """Get the organisation the user owns, else the first one they are an active member of."""
    company = await resolve_company_for(service.repo.db, current_user)
    if not company:
        if allow_missing:
            return Response(status_code=status.HTTP_204_NO_CONTENT)
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Company profile not found.",
        )
    return CompanyProfileResponse.model_validate(company)


@router.get("/me/hiring-summary", response_model=HiringSummary)
async def my_hiring_summary(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> HiringSummary:
    """Counts for Home: open jobs the member's organisation posted here and applications
    not yet reviewed. Always 200, so members without an organisation get no error."""
    company = await resolve_company_for(db, current_user, HIRING_ROLES)
    if company is None:
        return HiringSummary()
    open_job = (
        (JobPost.company_id == company.id)
        & (JobPost.source == "DIRECT")
        & JobPost.is_active.is_(True)
        & JobPost.is_deleted.is_(False)
        & JobPost.expired_at.is_(None)
    )
    open_jobs = await db.scalar(select(func.count()).select_from(JobPost).where(open_job))
    new_applicants = await db.scalar(
        select(func.count())
        .select_from(JobApplication)
        .join(JobPost, JobPost.id == JobApplication.job_id)
        .where(open_job, JobApplication.status == "SUBMITTED")
    )
    return HiringSummary(
        organisation=HiringOrganisation(id=company.id, name=company.name),
        open_jobs=open_jobs or 0,
        new_applicants=new_applicants or 0,
    )


@router.post("/me", response_model=CompanyProfileResponse, status_code=status.HTTP_201_CREATED)
async def create_my_company(
    data: CompanyProfileCreate,
    current_user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    service: CompanyService = Depends(get_company_service),
) -> CompanyProfileResponse:
    """Create or update company profile for current user."""
    company = await service.create_or_update_profile(current_user.id, data)
    return CompanyProfileResponse.model_validate(company)


@router.put("/me", response_model=CompanyProfileResponse)
async def update_my_company(
    data: CompanyProfileUpdate,
    current_user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    service: CompanyService = Depends(get_company_service),
) -> CompanyProfileResponse:
    """Update the organisation page: its owner, or an admin of the organisation."""
    found = await resolve_company_for(service.repo.db, current_user, {"admin"})
    if found is None:
        company = await service.update_profile(current_user.id, data)
    else:
        company = await service.repo.update(found, data)
    await record_team_activity(service.repo.db, company.id, current_user, COMPANY_UPDATED)
    return CompanyProfileResponse.model_validate(company)


@router.get("/public", response_model=list[CompanyProfileResponse])
async def list_public_companies(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    is_verified: bool | None = Query(None),
    service: CompanyService = Depends(get_company_service),
    current_user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> list[CompanyProfileResponse]:
    """List public company directory, with follower counts (one grouped query, so the
    directory never needs a follow request per card)."""
    results = await service.list_companies(skip=skip, limit=limit, is_verified=is_verified)
    ids = [c.id for c in results]
    counts: dict[uuid.UUID, int] = {}
    mine: set[uuid.UUID] = set()
    if ids:
        rows = await db.execute(
            select(CompanyFollow.company_id, func.count())
            .where(CompanyFollow.company_id.in_(ids))
            .group_by(CompanyFollow.company_id)
        )
        counts = {cid: int(n) for cid, n in rows.all()}
        if current_user is not None:
            mine = set(
                (
                    await db.execute(
                        select(CompanyFollow.company_id).where(
                            CompanyFollow.company_id.in_(ids),
                            CompanyFollow.user_id == current_user.id,
                        )
                    )
                ).scalars()
            )
    out = []
    for c in results:
        item = CompanyProfileResponse.model_validate(c)
        item.follower_count = counts.get(c.id, 0)
        item.is_following = (c.id in mine) if current_user is not None else None
        out.append(item)
    return out


# ── Follows (LinkedIn-style) ─────────────────────────────────────────────────


@router.get(
    "/following",
    response_model=list[CompanyProfileResponse],
    summary="Companies I follow",
)
async def list_followed_companies(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[CompanyProfileResponse]:
    rows = await db.execute(
        select(CompanyProfile)
        .join(CompanyFollow, CompanyFollow.company_id == CompanyProfile.id)
        .where(CompanyFollow.user_id == current_user.id)
        .order_by(CompanyFollow.created_at.desc())
    )
    return [CompanyProfileResponse.model_validate(c) for c in rows.scalars().all()]


async def _follow_state(
    db: AsyncSession, company_id: uuid.UUID, user: User | None
) -> CompanyFollowState:
    followers = (
        await db.scalar(
            select(func.count(CompanyFollow.id)).where(CompanyFollow.company_id == company_id)
        )
        or 0
    )
    following = False
    if user is not None:
        following = (
            await db.scalar(
                select(CompanyFollow.id).where(
                    CompanyFollow.company_id == company_id, CompanyFollow.user_id == user.id
                )
            )
        ) is not None
    return CompanyFollowState(company_id=company_id, following=following, followers=followers)


async def _company_or_404(db: AsyncSession, company_id: uuid.UUID) -> CompanyProfile:
    company = await db.get(CompanyProfile, company_id)
    if company is None or company.is_personal:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Company not found")
    return company


@router.get(
    "/{company_id}/follow",
    response_model=CompanyFollowState,
    summary="Follower count, and whether I follow this company",
)
async def get_follow_state(
    company_id: uuid.UUID,
    current_user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> CompanyFollowState:
    """Readable without signing in, like the company page itself."""
    await _company_or_404(db, company_id)
    return await _follow_state(db, company_id, current_user)


@router.put("/{company_id}/follow", response_model=CompanyFollowState, summary="Follow a company")
async def follow_company(
    company_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> CompanyFollowState:
    """Idempotent: following twice keeps one row."""
    await _company_or_404(db, company_id)
    exists = await db.scalar(
        select(CompanyFollow.id).where(
            CompanyFollow.company_id == company_id, CompanyFollow.user_id == current_user.id
        )
    )
    if exists is None:
        try:
            async with db.begin_nested():
                db.add(CompanyFollow(user_id=current_user.id, company_id=company_id))
        except IntegrityError:
            pass  # a concurrent follow won the race; the pair is unique
    return await _follow_state(db, company_id, current_user)


@router.delete(
    "/{company_id}/follow", response_model=CompanyFollowState, summary="Unfollow a company"
)
async def unfollow_company(
    company_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> CompanyFollowState:
    await _company_or_404(db, company_id)
    await db.execute(
        delete(CompanyFollow).where(
            CompanyFollow.company_id == company_id, CompanyFollow.user_id == current_user.id
        )
    )
    return await _follow_state(db, company_id, current_user)


@router.get("/{company_id}", response_model=CompanyProfileResponse)
async def get_company_by_id(
    company_id: uuid.UUID,
    service: CompanyService = Depends(get_company_service),
    db: AsyncSession = Depends(get_db),
) -> CompanyProfileResponse:
    """Get public company profile by ID. Personal workspaces are private."""
    company = await service.get_by_id(company_id)
    owner = await db.get(User, company.user_id)
    # Personal workspaces are private; a suspended owner's page is hidden like
    # it is in the directory, sitemap and link previews.
    if company.is_personal or owner is None or not owner.is_active:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Company not found")
    return CompanyProfileResponse.model_validate(company)
