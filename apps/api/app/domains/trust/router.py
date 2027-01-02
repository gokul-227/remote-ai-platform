"""
Trust & Reputation domain FastAPI router.

Exposes endpoints for calculating explainable trust scores, submitting peer reviews,
and managing verification badges.
"""

import uuid

from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy import case, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit_event
from app.core.database import get_db
from app.domains.admin.people import name_of, people
from app.domains.auth.dependencies import get_current_user, get_optional_user, require_role
from app.domains.auth.models import User, UserRole
from app.domains.auth.staff_access import acts_as_admin
from app.domains.companies.models import CompanyProfile
from app.domains.engineers.models import EngineerProfile
from app.domains.engineers.router import _engineer_applied_to_company
from app.domains.projects.models import ProjectMember, ProjectReview
from app.domains.projects.router import require_project_access
from app.domains.trust.eligibility import counting_review_ids
from app.domains.trust.models import ACCOUNT_CHECKS, UserVerification, current_proof
from app.domains.trust.schemas import (
    ProjectReviewResponse,
    ReviewCreate,
    ReviewerSummary,
    StaffVerificationResponse,
    TrustScoreResponse,
    VerificationCreate,
    VerificationPublicResponse,
    VerificationResponse,
    VerificationReviewUpdate,
)
from app.domains.trust.service import TrustService
from app.services.notifications import notify_user

router = APIRouter(prefix="/trust", tags=["Trust & Reputation"])

PROOF_BY_PROVIDER = {
    "github": "GITHUB", "GitHubOAuth": "GITHUB",
    "linkedin": "LINKEDIN", "linkedin_oidc": "LINKEDIN", "LinkedInOAuth": "LINKEDIN",
}


def _reviewer_summary(user: User) -> ReviewerSummary:
    return ReviewerSummary(
        id=user.id,
        full_name=user.full_name,
        role=user.role.value if hasattr(user.role, "value") else str(user.role),
    )


async def _visible_user_or_404(db: AsyncSession, user_id: uuid.UUID, viewer: User | None) -> User:
    """The person whose trust data is requested, if this viewer may see it.

    Same rule as the profile page: yourself and admins always; nobody else while
    the account is suspended; organisations publicly; a professional only while their profile is public, or to an
    organisation they applied to. Otherwise 404, so hidden people can't be
    confirmed to exist.
    """
    target = await db.get(User, user_id)
    if target is not None:
        if viewer is not None and (viewer.id == target.id or acts_as_admin(viewer)):
            return target
        if not target.is_active:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
        if await db.scalar(select(CompanyProfile.id).where(CompanyProfile.user_id == target.id)):
            return target  # organisations are public
        is_public = await db.scalar(select(EngineerProfile.is_public).where(EngineerProfile.user_id == target.id))
        if is_public:
            return target
        if viewer is not None and await _engineer_applied_to_company(db, target.id, viewer.id):
            return target
    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")


@router.get(
    "/scores/{user_id}", response_model=TrustScoreResponse, summary="Get explainable trust score"
)
async def get_user_trust_score(
    user_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User | None = Depends(get_optional_user),
) -> TrustScoreResponse:
    """Explainable trust score of a user this caller may see."""
    await _visible_user_or_404(db, user_id, current_user)

    score_record = await TrustService.calculate_trust_score(user_id, db)
    return TrustScoreResponse.model_validate(score_record)


@router.get(
    "/reviews/{user_id}", response_model=list[ProjectReviewResponse], summary="List user reviews"
)
async def get_user_reviews(
    user_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User | None = Depends(get_optional_user),
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=200),
) -> list[ProjectReviewResponse]:
    """Project reviews received by a user this caller may see."""
    await _visible_user_or_404(db, user_id, current_user)
    result = await db.execute(
        select(ProjectReview)
        .where(ProjectReview.reviewee_id == user_id)
        .order_by(ProjectReview.created_at.desc())
        .offset(skip)
        .limit(limit)
    )
    reviews = result.scalars().all()
    counting = await counting_review_ids(db, reviews)

    # Enrich reviewer info
    reviewer_ids = list({r.reviewer_id for r in reviews})
    reviewers_res = await db.execute(select(User).where(User.id.in_(reviewer_ids)))
    reviewers = {u.id: u for u in reviewers_res.scalars().all()}

    return [
        ProjectReviewResponse(
            id=r.id,
            project_id=r.project_id,
            contract_id=r.contract_id,
            reviewer_id=r.reviewer_id,
            reviewee_id=r.reviewee_id,
            reviewer=_reviewer_summary(reviewers[r.reviewer_id])
            if r.reviewer_id in reviewers
            else None,
            rating=r.rating,
            comment=r.comment,
            created_at=r.created_at,
            counts_toward_trust=r.id in counting,
        )
        for r in reviews
    ]


@router.post(
    "/reviews",
    status_code=status.HTTP_201_CREATED,
    response_model=ProjectReviewResponse,
    summary="Submit project review",
)
async def submit_review(
    data: ReviewCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ProjectReviewResponse:
    """Submit a peer review for a completed project or engagement.

    Reviews feed directly into TrustService.calculate_trust_score, so this endpoint
    must only accept reviews from someone who actually participated in the project,
    about someone who was actually on the other side of it — otherwise any
    authenticated user could inflate or deflate an arbitrary user's trust score.
    These checks mirror POST /projects/{project_id}/reviews.
    """
    if data.reviewee_id == current_user.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Cannot review yourself"
        )

    # current_user must actually be a participant of the project (company owner,
    # admin, or a project member) — not just any authenticated user.
    project = await require_project_access(data.project_id, current_user, db)

    if project.status != "COMPLETED":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Reviews are available after project completion",
        )

    reviewee = await db.get(User, data.reviewee_id)
    if not reviewee:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Reviewee user not found")

    # The reviewee must also actually be part of this project, not an arbitrary user.
    reviewee_company = await db.scalar(
        select(CompanyProfile).where(
            CompanyProfile.user_id == reviewee.id, CompanyProfile.id == project.company_id
        )
    )
    if reviewee_company:
        pass  # the client organisation
    elif not await db.scalar(
        select(ProjectMember).where(
            ProjectMember.project_id == project.id, ProjectMember.user_id == reviewee.id
        )
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Review recipient is not part of this project",
        )

    # Check for duplicate review
    existing = await db.scalar(
        select(ProjectReview).where(
            ProjectReview.project_id == data.project_id,
            ProjectReview.reviewer_id == current_user.id,
            ProjectReview.reviewee_id == data.reviewee_id,
        )
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You have already reviewed this user for this project",
        )

    review = ProjectReview(
        project_id=data.project_id,
        reviewer_id=current_user.id,
        reviewee_id=data.reviewee_id,
        rating=data.rating,
        comment=data.comment,
    )
    db.add(review)
    await db.flush()

    # Recalculate trust score
    await TrustService.calculate_trust_score(data.reviewee_id, db)

    await notify_user(
        db,
        data.reviewee_id,
        "New project review",
        f"{current_user.full_name} left you a {data.rating}-star review.",
        "project_review",
    )

    return ProjectReviewResponse(
        id=review.id,
        project_id=review.project_id,
        reviewer_id=review.reviewer_id,
        reviewee_id=review.reviewee_id,
        reviewer=_reviewer_summary(current_user),
        rating=review.rating,
        comment=review.comment,
        created_at=review.created_at,
        counts_toward_trust=review.id in await counting_review_ids(db, [review]),
    )


async def _signed_in_with(request: Request) -> str | None:
    """GITHUB or LINKEDIN when this very session was opened with that account."""
    identity = request.state.auth_identity
    provider = identity.sign_in_provider
    if not provider and identity.provider == "workos":
        from app.domains.auth.workos_client import sign_in_proofs

        provider = await sign_in_proofs.get_json(request.state.auth_token_fingerprint)
    return PROOF_BY_PROVIDER.get(provider or "")


@router.get(
    "/verifications",
    response_model=list[StaffVerificationResponse],
    summary="Admin verification queue",
)
async def list_verification_queue(
    response: Response,
    status_filter: str = Query(
        "SELF_REPORTED", alias="status", pattern="^(SELF_REPORTED|PENDING|VERIFIED|REJECTED|WAITING|ALL)$"
    ),
    limit: int = Query(100, ge=1, le=200),
    current_user: User = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> list[StaffVerificationResponse]:
    """Verification requests awaiting (or past) admin review. Waiting ones come first, oldest first.

    `WAITING` is everything staff must decide; GitHub and LinkedIn checks are left out because
    they complete at sign-in. `ALL` adds those and past outcomes.
    """
    undecided = UserVerification.status.in_(("SELF_REPORTED", "PENDING"))
    # Account checks complete themselves at sign-in (see /verifications/complete).
    waiting = undecided & UserVerification.verification_type.notin_(ACCOUNT_CHECKS)
    query = select(UserVerification)
    if status_filter == "WAITING":
        query = query.where(waiting)
    elif status_filter != "ALL":
        query = query.where(UserVerification.status == status_filter)
    total = await db.scalar(select(func.count()).select_from(query.subquery()))
    response.headers["X-Total-Count"] = str(total or 0)
    query = query.order_by(case((waiting, 0), else_=1), UserVerification.created_at.asc()).limit(limit)
    rows = (await db.execute(query)).scalars().all()
    who = await people(db, [i for v in rows for i in (v.user_id, v.reviewed_by_id)])
    out = []
    for v in rows:
        item = StaffVerificationResponse.model_validate(v)
        user = who.get(v.user_id)
        item.user_name, item.user_email = name_of(user), user.email if user else None
        item.reviewed_by_name = name_of(who.get(v.reviewed_by_id)) if v.reviewed_by_id else None
        out.append(item)
    return out


@router.get(
    "/verifications/{user_id}",
    response_model=list[VerificationResponse] | list[VerificationPublicResponse],
    summary="List user verifications",
)
async def get_verifications(
    user_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User | None = Depends(get_optional_user),
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=200),
) -> list[VerificationResponse] | list[VerificationPublicResponse]:
    """The person themselves and admins see every request with staff notes;
    everyone else sees verified badges only."""
    await _visible_user_or_404(db, user_id, current_user)
    full = current_user is not None and (current_user.id == user_id or acts_as_admin(current_user))
    query = select(UserVerification).where(UserVerification.user_id == user_id, current_proof())
    if not full:
        query = query.where(UserVerification.status == "VERIFIED")
    result = await db.execute(query.order_by(UserVerification.created_at.desc()).offset(skip).limit(limit))
    verifications = result.scalars().all()
    if full:
        return [VerificationResponse.model_validate(v) for v in verifications]
    return [VerificationPublicResponse.model_validate(v) for v in verifications]


@router.post(
    "/verifications",
    status_code=status.HTTP_201_CREATED,
    response_model=VerificationResponse,
    summary="Add verification badge",
)
async def create_verification(
    data: VerificationCreate,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> VerificationResponse:
    """Submit a credential for verification.

    This only records the user's own claim — no evidence is checked here, so
    the badge starts as SELF_REPORTED. It becomes VERIFIED only once an admin
    reviews it via PATCH /verifications/{id}/review; see that endpoint and
    TrustService.calculate_trust_score, which only awards verification points
    for status == "VERIFIED".
    """
    from app.core.rate_limiter import check_bucket
    from app.domains.auth.service import _workos_verified_identity

    kind = data.verification_type
    identity = request.state.auth_identity
    allowed, _, _ = await check_bucket("trust-proof", str(current_user.id), 10, 3600)
    if not allowed:
        raise HTTPException(429, "Try again in an hour.")
    proven = await _signed_in_with(request) == kind
    if kind == "EMAIL":
        confirmed = identity.confirmed_email
        if identity.verify_email_with_provider:
            identity, _ = await _workos_verified_identity(identity)
            confirmed = identity.email_verified
        if not confirmed or not identity.email or identity.email.lower() != current_user.email.lower():
            raise HTTPException(409, "Confirm your email with your sign-in provider, then sign in again.")
        proven = True
    if kind in {"EMAIL", "GITHUB", "LINKEDIN"}:
        await db.scalar(select(User.id).where(User.id == current_user.id).with_for_update())
        badge = await db.scalar(select(UserVerification).where(
            UserVerification.user_id == current_user.id,
            UserVerification.verification_type == kind,
        ).order_by(UserVerification.created_at.desc()).limit(1).with_for_update())
        if badge is not None and not proven:
            if badge.status in ("SELF_REPORTED", "PENDING"):
                raise HTTPException(409, "Sign in with this provider once. The check then completes by itself.")
            raise HTTPException(409, "Sign in with this provider or contact support.")
    if proven:
        if badge is None:
            badge = UserVerification(user_id=current_user.id, verification_type=kind)
            db.add(badge)
        elif badge.status == "REJECTED":
            raise HTTPException(409, "Contact support to review this decision.")
        elif badge.status == "VERIFIED" and await db.scalar(
            select(UserVerification.id).where(UserVerification.id == badge.id, current_proof())
        ):
            return VerificationResponse.model_validate(badge)
        badge.status = "VERIFIED"
        badge.verified_at = func.now()
        badge.verifier_notes = "Confirmed by sign-in provider"
        await db.flush()
        await db.refresh(badge)
        await record_audit_event(db, "trust.verification.verified", "user_verification",
                                 str(badge.id), current_user.id, "SYSTEM", {"verification_type": kind})
        await TrustService.calculate_trust_score(current_user.id, db)
        return VerificationResponse.model_validate(badge)

    verification = UserVerification(
        user_id=current_user.id,
        verification_type=data.verification_type,
        status="SELF_REPORTED",
        verifier_notes=data.verifier_notes,
    )
    db.add(verification)
    await db.flush()
    await db.refresh(verification)

    return VerificationResponse.model_validate(verification)


@router.post(
    "/verifications/complete",
    response_model=list[VerificationResponse],
    summary="Complete my waiting account check with this sign-in",
)
async def complete_verification(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[VerificationResponse]:
    """Called after every sign-in with an outside account. Confirms the member's own waiting
    GitHub or LinkedIn request when this session proves it; it never adds a badge nobody
    asked for and never overrides a staff decision."""
    kind = await _signed_in_with(request)
    if kind is None:
        return []
    badge = await db.scalar(select(UserVerification).where(
        UserVerification.user_id == current_user.id,
        UserVerification.verification_type == kind,
    ).order_by(UserVerification.created_at.desc()).limit(1).with_for_update())
    if badge is None or badge.status not in ("SELF_REPORTED", "PENDING"):
        return []
    badge.status = "VERIFIED"
    badge.verified_at = func.now()
    badge.verifier_notes = "Confirmed by sign-in provider"
    await db.flush()
    await db.refresh(badge)
    await record_audit_event(db, "trust.verification.verified", "user_verification",
                             str(badge.id), current_user.id, "SYSTEM", {"verification_type": kind})
    await TrustService.calculate_trust_score(current_user.id, db)
    return [VerificationResponse.model_validate(badge)]


@router.patch(
    "/verifications/{verification_id}/review",
    response_model=VerificationResponse,
    summary="Admin: verify or reject a submitted credential",
    dependencies=[Depends(require_role(UserRole.ADMIN))],
)
async def review_verification(
    verification_id: uuid.UUID,
    data: VerificationReviewUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> VerificationResponse:
    """Move a SELF_REPORTED/PENDING credential to VERIFIED or REJECTED.

    This is the only path that produces a "VERIFIED" badge — it requires
    actual admin review, backed by an audit event, rather than the user's
    own submission.
    """
    verification = await db.get(UserVerification, verification_id)
    if not verification:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Verification not found")

    verification.status = data.status
    verification.verifier_notes = data.verifier_notes or verification.verifier_notes
    verification.reviewed_by_id = current_user.id
    verification.verified_at = func.now() if data.status == "VERIFIED" else None
    await db.flush()
    await db.refresh(verification)

    await record_audit_event(
        db,
        action=f"trust.verification.{data.status.lower()}",
        resource_type="user_verification",
        resource_id=str(verification.id),
        actor_id=current_user.id,
        actor_role=current_user.role.value if hasattr(current_user.role, "value") else str(current_user.role),
        payload={
            "user_id": str(verification.user_id),
            "verification_type": verification.verification_type,
            "reason": data.verifier_notes,
        },
    )

    # Recalculate trust score now that verification status may have changed
    await TrustService.calculate_trust_score(verification.user_id, db)

    await notify_user(
        db,
        verification.user_id,
        "Verification reviewed",
        f"Your {verification.verification_type.replace('_', ' ').lower()} check was {data.status.lower()}.",
        "verification_review",
    )

    return VerificationResponse.model_validate(verification)


@router.get("/company-proofs")
async def company_proofs(
    current_user: User = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    from app.domains.companies.domain_verification import badge_domain

    companies = await db.scalars(select(CompanyProfile).where(
        CompanyProfile.verified_domain.is_not(None)
    ).order_by(CompanyProfile.domain_verified_at.desc()))
    return [
        {"id": c.id, "name": c.name, "domain": c.verified_domain, "method": c.domain_method,
         "confirmed": c.domain_verified_at, "active": bool(badge_domain(c))}
        for c in companies
    ]


@router.delete("/company-proofs/{company_id}", status_code=204)
async def revoke_company_proof(
    company_id: uuid.UUID,
    reason: str = Body(embed=True, min_length=3, max_length=500),
    current_user: User = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> None:
    from sqlalchemy import update

    from app.domains.companies.models import CompanyDomainCheck

    company = await db.get(CompanyProfile, company_id, with_for_update=True)
    if not company or not company.verified_domain:
        raise HTTPException(404, "Refresh the list of company checks.")
    await record_audit_event(db, "company.domain.revoked", "company", str(company.id),
                             current_user.id, "ADMIN", {"method": company.domain_method, "reason": reason})
    company.verified_domain = company.domain_method = company.domain_verified_at = None
    await db.execute(update(CompanyDomainCheck).where(
        CompanyDomainCheck.company_id == company.id, CompanyDomainCheck.used_at.is_(None)
    ).values(used_at=func.now()))
