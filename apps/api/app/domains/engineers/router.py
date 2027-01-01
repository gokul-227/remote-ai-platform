"""
API Router for Engineer Profile domain.
"""

import uuid
from typing import Literal

from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    File,
    HTTPException,
    Query,
    Request,
    Response,
    UploadFile,
    status,
)
from fastapi.responses import RedirectResponse
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import ALLOWED_RESUME_TYPES
from app.domains.applications.models import JobApplication
from app.domains.auth.dependencies import get_current_user, get_optional_user, require_role
from app.domains.auth.models import User, UserRole
from app.domains.auth.staff_access import staff_bypass
from app.domains.companies.models import CompanyProfile
from app.domains.engineers.images import check_own_image, redirect_to
from app.domains.engineers.models import EngineerProfile
from app.domains.engineers.repository import EngineerRepository
from app.domains.engineers.schemas import (
    RESUME_UPLOAD_MESSAGES,
    EngineerProfileCreate,
    EngineerProfileResponse,
    EngineerProfileUpdate,
    EngineerPublicProfileResponse,
    EngineerSearchQuery,
    ImageChoice,
    ResumeUploadResponse,
)
from app.domains.engineers.service import EngineerService
from app.domains.jobs.models import JobPost
from app.domains.network.models import Connection

router = APIRouter(prefix="/engineers", tags=["Engineer Profiles"])


async def get_engineer_service(db: AsyncSession = Depends(get_db)) -> EngineerService:
    repo = EngineerRepository(db)
    return EngineerService(repo)


@router.get("", response_model=list[EngineerPublicProfileResponse])
async def list_engineers(
    response: Response,
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    service: EngineerService = Depends(get_engineer_service),
) -> list[EngineerPublicProfileResponse]:
    """List public engineer profiles for company dashboards."""
    params = EngineerSearchQuery(skip=skip, limit=limit)
    response.headers["X-Total-Count"] = str(await service.count_engineers(params))
    results = await service.search_engineers(params)
    return [EngineerPublicProfileResponse.model_validate(profile) for profile in results]


@router.get("/me", response_model=EngineerProfileResponse)
async def get_my_profile(
    current_user: User = Depends(get_current_user),
    service: EngineerService = Depends(get_engineer_service),
) -> EngineerProfileResponse:
    """Get profile of currently logged-in engineer."""
    profile = await service.get_by_user_id(current_user.id)
    if not profile:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Profile not found. Please create a profile.",
        )
    return service.to_response(profile)


@router.post("/me", response_model=EngineerProfileResponse, status_code=status.HTTP_201_CREATED)
async def create_my_profile(
    request: Request,
    data: EngineerProfileCreate,
    current_user: User = Depends(require_role(UserRole.ENGINEER, UserRole.ADMIN)),
    service: EngineerService = Depends(get_engineer_service),
) -> EngineerProfileResponse:
    """Create or replace a profile. If-None-Match: * requires a new profile."""
    from app.domains.analytics.service import emit_analytics_event
    from app.domains.engineers.models import EngineerProfile

    # Serialize POSTs on the account row, which exists even when the profile does
    # not. A second setup tab must check its precondition after the first commits.
    await service.repo.db.scalar(
        select(User.id).where(User.id == current_user.id).with_for_update()
    )
    existed = await service.repo.db.scalar(
        select(EngineerProfile.id).where(EngineerProfile.user_id == current_user.id)
    )
    if existed is not None and request.headers.get("if-none-match", "").strip() == "*":
        raise HTTPException(
            status_code=status.HTTP_412_PRECONDITION_FAILED,
            detail="Your profile already exists. Reload to review it before saving.",
        )
    profile = await service.create_or_update_profile(current_user.id, data)
    if existed is None:
        await emit_analytics_event(service.repo.db, "onboarding_completed", current_user.id)
    return service.to_response(profile)


@router.put("/me", response_model=EngineerProfileResponse)
async def update_my_profile(
    data: EngineerProfileUpdate,
    current_user: User = Depends(require_role(UserRole.ENGINEER, UserRole.ADMIN)),
    service: EngineerService = Depends(get_engineer_service),
) -> EngineerProfileResponse:
    """Update profile fields for current engineer."""
    profile = await service.update_profile(current_user.id, data)
    return service.to_response(profile)


@router.post("/me/ai-enhance", response_model=EngineerProfileResponse)
async def enhance_my_profile(
    current_user: User = Depends(get_current_user),
    service: EngineerService = Depends(get_engineer_service),
) -> EngineerProfileResponse:
    """Analyze the saved profile through the provider-neutral AI service."""
    profile = await service.enhance_profile(current_user.id)
    return service.to_response(profile)


@router.put("/me/cover", response_model=EngineerProfileResponse)
async def set_my_cover(
    data: ImageChoice,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    service: EngineerService = Depends(get_engineer_service),
) -> EngineerProfileResponse:
    """Choose one of your own uploaded images as your profile cover, or remove it."""
    profile = await service.get_by_user_id(current_user.id)
    if not profile:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Create your profile first."
        )
    if data.file_id is not None:
        await check_own_image(db, data.file_id, current_user.id)
    profile.cover_file_id = data.file_id
    await db.commit()
    await db.refresh(profile)
    return service.to_response(profile)


@router.get(
    "/{profile_id}/cover",
    response_class=RedirectResponse,
    status_code=status.HTTP_302_FOUND,
    summary="A public profile's cover image (redirects to a short-lived signed link)",
)
async def profile_cover(
    profile_id: uuid.UUID, db: AsyncSession = Depends(get_db)
) -> RedirectResponse:
    """No sign-in: served only while the profile is public and its owner active."""
    profile = await db.get(EngineerProfile, profile_id)
    owner = await db.get(User, profile.user_id) if profile else None
    if not profile or not profile.is_public or not owner or not owner.is_active:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Image not found")
    return await redirect_to(db, profile.cover_file_id, profile.user_id)


@router.post("/me/resume", response_model=ResumeUploadResponse)
async def upload_resume(
    background: BackgroundTasks,
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    service: EngineerService = Depends(get_engineer_service),
) -> ResumeUploadResponse:
    """Upload resume PDF document to S3/MinIO for current engineer."""
    filename = (file.filename or "").lower()
    if not filename or not (filename.endswith(".pdf") or filename.endswith(".docx")):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File format not supported. Upload PDF or DOCX.",
        )
    if file.content_type not in ALLOWED_RESUME_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Unsupported content type"
        )
    try:
        resume_url, parse_status = await service.upload_resume(
            current_user.id, file, background=background
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    return ResumeUploadResponse(
        resume_url=resume_url,
        ai_parse_status=parse_status,
        message=RESUME_UPLOAD_MESSAGES[parse_status],
    )


@router.get("/search", response_model=list[EngineerPublicProfileResponse])
async def search_engineers(
    response: Response,
    query: str | None = Query(None, description="Keywords search"),
    skills: list[str] | None = Query(None, description="Match any listed skill"),
    min_years_exp: int | None = Query(None, ge=0),
    primary_role: str | None = Query(None),
    location: str | None = Query(None),
    is_open_to_work: bool | None = Query(
        None, description="Only members open to opportunities (opt-in)"
    ),
    sort: Literal["recent", "rate", "experience"] = Query("recent"),
    timezone_region: str | None = Query(None, max_length=50),
    max_rate: float | None = Query(None, gt=0, allow_inf_nan=False),
    available_now: bool = Query(False),
    rate_band: Literal["listed", "30", "60", "100"] | None = Query(None),
    levels: str | None = Query(
        None, pattern=r"^(Entry|Intermediate|Expert)(,(Entry|Intermediate|Expert)){0,2}$"
    ),
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    service: EngineerService = Depends(get_engineer_service),
) -> list[EngineerPublicProfileResponse]:
    """Search public engineer profiles (for companies & admins)."""
    search_params = EngineerSearchQuery(
        sort=sort,
        timezone_region=timezone_region,
        max_rate=max_rate,
        available_now=available_now,
        rate_band=rate_band,
        levels=levels,
        query=query,
        skills=[skill.strip() for skill in skills or [] if skill.strip()] or None,
        min_years_exp=min_years_exp,
        primary_role=primary_role,
        location=location,
        is_open_to_work=is_open_to_work,
        skip=skip,
        limit=limit,
    )
    response.headers["X-Total-Count"] = str(await service.count_engineers(search_params))
    results = await service.search_engineers(search_params)
    return [EngineerPublicProfileResponse.model_validate(p) for p in results]


@router.get("/{profile_id}", response_model=EngineerProfileResponse | EngineerPublicProfileResponse)
async def get_engineer_by_id(
    profile_id: uuid.UUID,
    current_user: User | None = Depends(get_optional_user),
    service: EngineerService = Depends(get_engineer_service),
    db: AsyncSession = Depends(get_db),
) -> EngineerProfileResponse | EngineerPublicProfileResponse:
    """Get public engineer profile by ID.

    The profile itself is visible to anonymous callers (public directory
    browsing), but resume_url/parsed_resume_data are private -- only the
    profile owner or an admin may see them, matching EngineerPublicProfileResponse's
    use everywhere else (list/search). Any other caller, authenticated or not,
    must never be able to harvest another engineer's resume data this way.
    """
    profile = await service.get_by_id(profile_id)
    if not profile:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Engineer profile not found"
        )
    is_owner_or_admin = current_user is not None and (
        current_user.id == profile.user_id
        or await staff_bypass(db, current_user, "engineer_profile", profile.id)
    )
    if is_owner_or_admin:
        return service.to_response(profile).model_copy(
            update={"connection_count": await _connection_count(db, profile.user_id)}
        )
    # A suspended member's profile is hidden everywhere else (directory, sitemap,
    # previews, cover image); a direct link must not keep serving it either.
    if profile.user is None or not profile.user.is_active:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Engineer profile not found")
    # A hidden profile answers 404 (not 403) so its existence isn't revealed,
    # except to a company the engineer chose to apply to.
    if not profile.is_public and not (
        current_user is not None
        and await _engineer_applied_to_company(db, profile.user_id, current_user.id)
    ):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Engineer profile not found"
        )
    return EngineerPublicProfileResponse.model_validate(profile).model_copy(
        update={"connection_count": await _connection_count(db, profile.user_id)}
    )


async def _connection_count(db: AsyncSession, user_id: uuid.UUID) -> int:
    """Accepted connections in either direction, in one COUNT query."""
    count = await db.scalar(
        select(func.count(Connection.id)).where(
            Connection.status == "ACCEPTED",
            or_(Connection.sender_id == user_id, Connection.receiver_id == user_id),
        )
    )
    return int(count or 0)


async def _engineer_applied_to_company(
    db: AsyncSession, engineer_user_id: uuid.UUID, company_user_id: uuid.UUID
) -> bool:
    application_id = await db.scalar(
        select(JobApplication.id)
        .join(JobPost, JobPost.id == JobApplication.job_id)
        .join(CompanyProfile, CompanyProfile.id == JobPost.company_id)
        .where(
            JobApplication.user_id == engineer_user_id,
            CompanyProfile.user_id == company_user_id,
        )
        .limit(1)
    )
    return application_id is not None
