"""
Contracts domain FastAPI router.

Handles contract creation, negotiation/offering, digital signing,
milestone management, and contract lifecycle status updates.
"""

import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import get_db
from app.core.money import money
from app.domains.auth.dependencies import get_current_user, require_role
from app.domains.auth.models import User, UserRole
from app.domains.auth.staff_access import acts_as_admin
from app.domains.billing.hiring import require_hiring_for
from app.domains.companies.access import resolve_company_for
from app.domains.companies.models import HIRING_ROLES, CompanyProfile
from app.domains.companies.team_log import CONTRACT_OFFERED, record_team_activity
from app.domains.contracts.engagement import activate_workspace, ensure_engagement_complete
from app.domains.contracts.lifecycle import (
    SIGNABLE_CONTRACT_STATUSES,
    TERMINAL_CONTRACT_STATUSES,
    ensure_milestone_transition,
    ensure_terms_editable,
    party_of,
)
from app.domains.contracts.models import MILESTONE_ORDER, Contract, ContractMilestone, from_cents
from app.domains.contracts.schemas import (
    ContractCreate,
    ContractMilestoneCreate,
    ContractMilestoneResponse,
    ContractMilestoneStatusUpdate,
    ContractResponse,
    ContractUpdate,
    UserPartySummary,
)
from app.domains.projects.models import Milestone, Project, ProjectReview
from app.domains.projects.schemas import ProjectReviewOut
from app.services.notifications import notify_user

router = APIRouter(prefix="/contracts", tags=["Contracts"])


def _user_summary(user: User) -> UserPartySummary:
    return UserPartySummary(
        id=user.id,
        full_name=user.full_name,
        email=user.email,
        role=user.role.value if hasattr(user.role, "value") else str(user.role),
    )


def _build_contract_response(
    contract: Contract,
    client: User | None,
    worker: User | None,
    milestones: list[ContractMilestone],
) -> ContractResponse:
    return ContractResponse(
        id=contract.id,
        project_id=contract.project_id,
        client_id=contract.client_id,
        worker_id=contract.worker_id,
        client=_user_summary(client) if client else None,
        worker=_user_summary(worker) if worker else None,
        title=contract.title,
        scope_description=contract.scope_description,
        rate_type=contract.rate_type,
        rate_amount=(
            from_cents(contract.rate_amount_cents, contract.rate_amount)
            if settings.MONEY_READ_CENTS
            else float(contract.rate_amount)
        ),
        currency=contract.currency,
        status=contract.status,
        terms=contract.terms,
        client_signed_at=contract.client_signed_at,
        worker_signed_at=contract.worker_signed_at,
        start_date=contract.start_date,
        end_date=contract.end_date,
        created_at=contract.created_at,
        updated_at=contract.updated_at,
        milestones=[ContractMilestoneResponse.model_validate(m) for m in milestones],
    )


async def _enrich_contract(contract: Contract, db: AsyncSession) -> ContractResponse:
    # Refresh to pick up server-side defaults (created_at/updated_at) right
    # after a flush(); callers that already loaded the contract via SELECT
    # (e.g. list endpoints) should build the response directly instead of
    # going through this per-row helper.
    await db.refresh(contract)
    client = await db.get(User, contract.client_id)
    worker = await db.get(User, contract.worker_id)
    milestones_res = await db.execute(
        select(ContractMilestone)
        .where(ContractMilestone.contract_id == contract.id)
        .order_by(*MILESTONE_ORDER)
    )
    milestones = list(milestones_res.scalars().all())

    return _build_contract_response(contract, client, worker, milestones)


@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
    response_model=ContractResponse,
    summary="Create contract",
)
async def create_contract(
    data: ContractCreate,
    current_user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> ContractResponse:
    """Create a new work contract (Client or Admin)."""
    worker = await db.get(User, data.worker_id)
    if not worker or not worker.is_active:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Worker user not found")

    if data.worker_id == current_user.id:
        raise HTTPException(status_code=422, detail="A contract requires two different parties")
    from app.domains.network.router import _blocked_between

    if await _blocked_between(db, current_user.id, data.worker_id):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You can't send an offer to this person")
    # A contract offer is hiring: with billing on it needs the organisation's Hire plan (D-24).
    await require_hiring_for(db, current_user, strict=True)

    if data.project_id:
        project = await db.get(Project, data.project_id)
        if not project or project.is_deleted:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")
        if not acts_as_admin(current_user):
            company = await db.scalar(
                select(CompanyProfile).where(CompanyProfile.user_id == current_user.id)
            )
            if not company or company.id != project.company_id:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN, detail="Project access required"
                )

    contract = Contract(
        project_id=data.project_id,
        client_id=current_user.id,
        worker_id=data.worker_id,
        title=data.title,
        scope_description=data.scope_description,
        rate_type=data.rate_type,
        rate_amount=data.rate_amount,
        currency=data.currency,
        status="OFFERED",
        terms=data.terms,
        start_date=data.start_date,
        end_date=data.end_date,
    )
    db.add(contract)
    await db.flush()

    # Add initial milestones
    for position, m in enumerate(data.milestones):
        db.add(
            ContractMilestone(
                position=position,
                contract_id=contract.id,
                title=m.title,
                amount=m.amount,
                due_date=m.due_date,
            )
        )
    await db.flush()

    await notify_user(
        db,
        data.worker_id,
        "New contract offer",
        f"{current_user.full_name or 'A client'} sent you an offer for “{contract.title}”.",
        "contract_offer",
    )
    if not acts_as_admin(current_user):
        org = await resolve_company_for(db, current_user, HIRING_ROLES)
        await record_team_activity(
            db, org.id if org else None, current_user, CONTRACT_OFFERED, contract.title, contract.id
        )

    return await _enrich_contract(contract, db)


@router.get("/me", response_model=list[ContractResponse], summary="List my contracts")
async def list_my_contracts(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=200),
) -> list[ContractResponse]:
    """List contracts where current user is Client or Worker."""
    result = await db.execute(
        select(Contract)
        .where(Contract.is_deleted.is_(False),
               or_(Contract.client_id == current_user.id, Contract.worker_id == current_user.id))
        .order_by(Contract.created_at.desc())
        .offset(skip)
        .limit(limit)
    )
    return await contract_summaries(list(result.scalars()), db)


async def contract_summaries(contracts: list[Contract], db: AsyncSession) -> list[ContractResponse]:
    if not contracts:
        return []

    # Batch-fetch related users and milestones instead of one query per
    # contract (previously N+1: a refresh + 2 user gets + a milestone
    # select for every row in the list).
    user_ids = {c.client_id for c in contracts} | {c.worker_id for c in contracts}
    users_res = await db.execute(select(User).where(User.id.in_(user_ids)))
    users_by_id = {u.id: u for u in users_res.scalars().all()}

    contract_ids = [c.id for c in contracts]
    milestones_res = await db.execute(
        select(ContractMilestone)
        .where(ContractMilestone.contract_id.in_(contract_ids))
        .order_by(*MILESTONE_ORDER)
    )
    milestones_by_contract: dict[uuid.UUID, list[ContractMilestone]] = {}
    for m in milestones_res.scalars().all():
        milestones_by_contract.setdefault(m.contract_id, []).append(m)

    return [
        _build_contract_response(
            c,
            users_by_id.get(c.client_id),
            users_by_id.get(c.worker_id),
            milestones_by_contract.get(c.id, []),
        )
        for c in contracts
    ]


@router.get("/{contract_id}", response_model=ContractResponse, summary="Get contract details")
async def get_contract(
    contract_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ContractResponse:
    contract = await db.get(Contract, contract_id)
    if not contract or contract.is_deleted or current_user.id not in (contract.client_id, contract.worker_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Contract not found")
    return await _enrich_contract(contract, db)


@router.patch("/{contract_id}", response_model=ContractResponse, summary="Update contract")
async def update_contract(
    contract_id: uuid.UUID,
    data: ContractUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ContractResponse:
    contract = await db.get(Contract, contract_id)
    if not contract or contract.is_deleted or current_user.id != contract.client_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Contract not found or access denied"
        )
    ensure_terms_editable(contract)

    if data.title is not None:
        contract.title = data.title
    if data.scope_description is not None:
        contract.scope_description = data.scope_description
    if data.rate_type is not None:
        contract.rate_type = data.rate_type
    if data.rate_amount is not None:
        contract.rate_amount = money(data.rate_amount)
    if data.terms is not None:
        contract.terms = data.terms
    if data.start_date is not None:
        contract.start_date = data.start_date
    if data.end_date is not None:
        contract.end_date = data.end_date

    await db.flush()
    return await _enrich_contract(contract, db)


@router.post(
    "/{contract_id}/sign", response_model=ContractResponse, summary="Digital sign contract"
)
async def sign_contract(
    contract_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ContractResponse:
    """Digitally sign contract. Transitions status to ACTIVE when both parties sign."""
    contract = await db.scalar(
        select(Contract).where(Contract.id == contract_id).with_for_update()
    )
    if not contract or contract.is_deleted or current_user.id not in (contract.client_id, contract.worker_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Contract not found")
    if contract.status not in SIGNABLE_CONTRACT_STATUSES:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"A {contract.status.lower()} contract cannot be signed",
        )

    # Signing twice is a no-op, so a retried request never moves the
    # timestamp the other party relied on.
    now = datetime.now(UTC)
    if current_user.id == contract.client_id and contract.client_signed_at is None:
        contract.client_signed_at = now
    if current_user.id == contract.worker_id and contract.worker_signed_at is None:
        contract.worker_signed_at = now

    # If both signed, activate contract
    if contract.client_signed_at and contract.worker_signed_at:
        await activate_workspace(db, contract)
        contract.status = "ACTIVE"
        recipient = (
            contract.worker_id if current_user.id == contract.client_id else contract.client_id
        )
        await notify_user(
            db,
            recipient,
            "Contract signed",
            f"Both sides signed “{contract.title}”. The contract is now active.",
            "contract_active",
        )
    else:
        # The professional already has the offer notification; the client hears when they sign first.
        if contract.status != "SIGNED" and current_user.id == contract.worker_id:
            await notify_user(
                db,
                contract.client_id,
                "Your signature is needed",
                f"{current_user.full_name or 'The professional'} signed “{contract.title}”. Sign it to start.",
                "contract_offer",
            )
        contract.status = "SIGNED"

    await db.flush()
    return await _enrich_contract(contract, db)


@router.post(
    "/{contract_id}/terminate", response_model=ContractResponse, summary="Terminate contract"
)
async def terminate_contract(
    contract_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ContractResponse:
    contract = await db.scalar(
        select(Contract).where(Contract.id == contract_id).with_for_update()
    )
    if not contract or contract.is_deleted or current_user.id not in (contract.client_id, contract.worker_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Contract not found")
    if contract.status in TERMINAL_CONTRACT_STATUSES:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Contract is already {contract.status.lower()}",
        )

    contract.status = "TERMINATED"
    await db.flush()

    recipient = contract.worker_id if current_user.id == contract.client_id else contract.client_id
    await notify_user(
        db,
        recipient,
        "Contract ended",
        f"“{contract.title}” was ended.",
        "contract_terminated",
    )

    return await _enrich_contract(contract, db)


@router.post(
    "/{contract_id}/milestones",
    status_code=status.HTTP_201_CREATED,
    response_model=ContractMilestoneResponse,
    summary="Add milestone",
)
async def add_milestone(
    contract_id: uuid.UUID,
    data: ContractMilestoneCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ContractMilestoneResponse:
    contract = await db.get(Contract, contract_id)
    if not contract or contract.is_deleted or current_user.id not in (contract.client_id, contract.worker_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Contract not found")
    if current_user.id != contract.client_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="Only the client can add milestones"
        )
    ensure_terms_editable(contract)

    milestone = ContractMilestone(
        contract_id=contract_id,
        title=data.title,
        amount=data.amount,
        due_date=data.due_date,
    )
    db.add(milestone)
    await db.flush()
    await db.refresh(milestone)
    return ContractMilestoneResponse.model_validate(milestone)


@router.patch(
    "/{contract_id}/milestones/{milestone_id}/status",
    response_model=ContractMilestoneResponse,
    summary="Update contract milestone status",
)
async def update_contract_milestone_status(
    contract_id: uuid.UUID,
    milestone_id: uuid.UUID,
    data: ContractMilestoneStatusUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ContractMilestoneResponse:
    contract = await db.get(Contract, contract_id)
    if not contract or contract.is_deleted or current_user.id not in (contract.client_id, contract.worker_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Contract not found")

    milestone = await db.get(ContractMilestone, milestone_id)
    if not milestone or milestone.contract_id != contract_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Contract milestone not found"
        )

    if milestone.status == data.status:
        # Idempotent retry of a transition that already happened.
        return ContractMilestoneResponse.model_validate(milestone)
    ensure_milestone_transition(
        contract, milestone.status, data.status, party_of(contract, current_user.id)
    )

    milestone.status = data.status

    # Synchronize linked project milestone if present
    linked_project_milestone = await db.scalar(
        select(Milestone).where(Milestone.contract_milestone_id == milestone.id)
    )
    if linked_project_milestone:
        status_map = {
            "PENDING": "TODO",
            "IN_PROGRESS": "IN_PROGRESS",
            "DELIVERED": "IN_REVIEW",
            "APPROVED": "COMPLETED",
            "PAID": "COMPLETED",
        }
        linked_project_milestone.status = status_map.get(
            data.status, linked_project_milestone.status
        )

    await db.flush()
    await db.refresh(milestone)

    recipient = contract.worker_id if current_user.id == contract.client_id else contract.client_id
    label = data.status.lower().replace("_", " ")
    await notify_user(
        db,
        recipient,
        f"Milestone {label}",
        f"“{milestone.title}” is now {label}.",
        "milestone_update",
    )

    return ContractMilestoneResponse.model_validate(milestone)


@router.post("/{contract_id}/complete", response_model=ContractResponse)
async def complete_contract(
    contract_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ContractResponse:
    """Client closes approved work; this records completion, never settlement."""
    contract = await db.scalar(
        select(Contract).where(Contract.id == contract_id).with_for_update()
    )
    if not contract or contract.is_deleted or party_of(contract, current_user.id) is None:
        raise HTTPException(404, "Contract not found")
    if current_user.id != contract.client_id:
        raise HTTPException(403, "Only the client can complete the contract")
    if contract.status == "COMPLETED":
        return await _enrich_contract(contract, db)
    await ensure_engagement_complete(db, contract)
    contract.status = "COMPLETED"
    await notify_user(db, contract.worker_id, "Contract completed",
                      f"“{contract.title}” is complete.", "contract_completed")
    await db.flush()
    return await _enrich_contract(contract, db)


class ContractReviewIn(BaseModel):
    rating: int = Field(ge=1, le=5)
    comment: str = Field(min_length=1, max_length=10000)


@router.get("/{contract_id}/reviews", response_model=list[ProjectReviewOut])
async def list_contract_reviews(
    contract_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[ProjectReviewOut]:
    """The reviews the two parties left each other on this contract."""
    from app.domains.trust.eligibility import counting_review_ids

    contract = await db.get(Contract, contract_id)
    if not contract or contract.is_deleted or party_of(contract, current_user.id) is None:
        raise HTTPException(404, "Contract not found")
    reviews = (
        await db.execute(
            select(ProjectReview)
            .where(ProjectReview.contract_id == contract.id)
            .order_by(ProjectReview.created_at.desc())
        )
    ).scalars().all()
    counting = await counting_review_ids(db, reviews)
    return [
        ProjectReviewOut.model_validate(r).model_copy(update={"counts_toward_trust": r.id in counting})
        for r in reviews
    ]


@router.post(
    "/{contract_id}/reviews", status_code=status.HTTP_201_CREATED, response_model=ProjectReviewOut
)
async def review_contract(
    contract_id: uuid.UUID,
    data: ContractReviewIn,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ProjectReviewOut:
    """Each party reviews the other once the contract is finished.

    A contract linked to a project is reviewed on that project instead, so nobody reviews twice.
    """
    contract = await db.get(Contract, contract_id)
    if not contract or contract.is_deleted or party_of(contract, current_user.id) is None:
        raise HTTPException(404, "Contract not found")
    if contract.status != "COMPLETED":
        raise HTTPException(409, "Reviews open once the contract is finished")
    if contract.project_id is not None:
        raise HTTPException(409, "Review this work on its project")
    reviewee_id = contract.worker_id if current_user.id == contract.client_id else contract.client_id
    existing = await db.scalar(
        select(ProjectReview).where(
            ProjectReview.contract_id == contract.id, ProjectReview.reviewer_id == current_user.id
        )
    )
    if existing:
        raise HTTPException(409, "You have already reviewed this contract")
    review = ProjectReview(
        contract_id=contract.id,
        reviewer_id=current_user.id,
        reviewee_id=reviewee_id,
        rating=data.rating,
        comment=data.comment.strip(),
    )
    db.add(review)
    await db.flush()
    await notify_user(
        db,
        reviewee_id,
        "New review",
        f"{current_user.full_name or 'Your contract partner'} left you a {review.rating}/5 review for “{contract.title}”.",
        "project_review",
    )
    from app.domains.trust.eligibility import counting_review_ids

    counts = review.id in await counting_review_ids(db, [review])
    return ProjectReviewOut.model_validate(review).model_copy(update={"counts_toward_trust": counts})
