import uuid
from datetime import UTC, datetime
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from fastapi.encoders import jsonable_encoder
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import false, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.agents.quality_engine import QualityEngineAgent
from app.core.config import settings
from app.core.database import get_db
from app.core.money import MONEY_MAX
from app.core.schemas import HttpUrlListIn
from app.domains.analytics.service import emit_analytics_event, emit_first_value
from app.domains.auth.dependencies import get_current_user, require_role
from app.domains.auth.models import User, UserRole
from app.domains.auth.staff_access import acts_as_admin, staff_bypass
from app.domains.billing.hiring import require_hiring_for
from app.domains.companies.models import CompanyProfile
from app.domains.contracts.lifecycle import ensure_milestone_transition, party_of
from app.domains.contracts.models import Contract, ContractMilestone
from app.domains.engineers.models import EngineerProfile
from app.domains.marketplace.models import AIReport, ProjectTask
from app.domains.network.router import user_summaries
from app.domains.projects import ai_prompts
from app.domains.projects.models import (
    Milestone,
    PaymentTransaction,
    Project,
    ProjectActivity,
    ProjectMember,
    ProjectReview,
    Sprint,
    TaskAssignmentOffer,
    TaskComment,
    TaskDependency,
    TaskSubItem,
    TaskWatcher,
    WorkLedgerEntry,
    WorkSubmission,
)
from app.domains.projects.numbering import (
    KEY_PATTERN,
    ensure_key,
    ensure_numbers,
    free_key,
    lock_keys,
    next_number,
)
from app.domains.projects.schemas import (
    AIReportOut,
    ClientWorkOut,
    LedgerOut,
    MilestoneOut,
    MyAssignedTaskOut,
    MyTaskOfferOut,
    PaymentTransactionOut,
    ProjectActivityOut,
    ProjectDetailOut,
    ProjectOut,
    ProjectPlanOut,
    ProjectReviewOut,
    ProjectTaskOut,
    ReputationOut,
    SprintCompletedOut,
    SprintOut,
    SubmissionReviewOut,
    TaskAssignmentOfferOut,
    TaskCommentOut,
    TaskDependencyOut,
    TaskOfferWithProjectOut,
    WatchOut,
    WorkLedgerEntryOut,
    WorkSubmissionOut,
)
from app.services.ai.prompts import PromptTemplate
from app.services.ai.service import AIService
from app.services.notifications import notify_user
from app.services.payments import get_payment_provider
from app.services.payments.gate import require_marketplace_payments_enabled

router = APIRouter(prefix="/projects", tags=["Projects"])

PROJECT_STATUSES = {"CREATED", "PLANNING", "ACTIVE", "REVIEW", "COMPLETED", "CANCELLED"}
TASK_STATUSES = {"TODO", "IN_PROGRESS", "BLOCKED", "REVIEW", "COMPLETED"}
OFFER_STATUSES = {"OFFERED", "ACCEPTED", "DECLINED", "CANCELLED"}
SUBMISSION_STATUSES = {"SUBMITTED", "CHANGES_REQUESTED", "APPROVED"}


class ProjectCreate(BaseModel):
    title: str = Field(min_length=1, max_length=255)
    description: str = Field(min_length=1)
    technologies: list[str] = Field(default_factory=list)
    timeline: str | None = None
    budget: float | None = Field(default=None, ge=0, le=MONEY_MAX, allow_inf_nan=False)
    company_id: uuid.UUID | None = None
    member_ids: list[uuid.UUID] = Field(default_factory=list)


class ProjectStatusUpdate(BaseModel):
    status: str


Limit = Annotated[int, Field(ge=1, le=100)]


class WipLimits(BaseModel):
    """Most items wanted in each board column, or null for no limit. Blocked items count as To do."""

    model_config = ConfigDict(extra="forbid")

    TODO: Limit | None = None
    IN_PROGRESS: Limit | None = None
    REVIEW: Limit | None = None
    COMPLETED: Limit | None = None


class ProjectSettingsUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    # 2 to 10 capital letters and digits, starting with a letter.
    key: str = Field(default="", pattern=KEY_PATTERN)
    # Only the columns sent change; null removes every limit.
    wip_limits: WipLimits | None = None

    @field_validator("key", mode="before")
    @classmethod
    def _capitals(cls, value: Any) -> Any:
        return value.strip().upper() if isinstance(value, str) else value


class MilestoneCreate(BaseModel):
    project_id: uuid.UUID
    title: str = Field(min_length=1, max_length=255)
    description: str | None = None
    position: int = Field(default=0, ge=0)
    amount: float | None = Field(default=None, ge=0, le=MONEY_MAX, allow_inf_nan=False)
    due_date: datetime | None = None
    contract_milestone_id: uuid.UUID | None = None


class MilestoneStatusUpdate(BaseModel):
    status: str = Field(pattern="^(TODO|IN_PROGRESS|IN_REVIEW|DONE|COMPLETED)$")


ItemType = Literal["TASK", "BUG", "STORY", "EPIC"]
Priority = Literal["LOW", "MEDIUM", "HIGH", "URGENT", "CRITICAL"]


def _clean_labels(labels: list[str] | None) -> list[str] | None:
    if labels is None:
        return None
    out: list[str] = []
    for raw in labels:
        label = raw.strip().lower()
        if not label:
            continue
        if len(label) > 40:
            raise ValueError("labels are at most 40 characters")
        if label not in out:
            out.append(label)
    if len(out) > 10:
        raise ValueError("at most 10 labels")
    return out


class TaskCreate(BaseModel):
    project_id: uuid.UUID
    title: str = Field(min_length=1, max_length=255)
    description: str | None = None
    milestone: str | None = None
    required_skills: list[str] = Field(default_factory=list)
    assigned_user_id: uuid.UUID | None = None
    priority: Priority = "MEDIUM"
    item_type: ItemType = "TASK"
    labels: list[str] = Field(default_factory=list)
    deadline: datetime | None = None
    estimated_hours: float | None = Field(default=None, ge=0, allow_inf_nan=False)
    story_points: int | None = Field(default=None, ge=0, le=100)
    # Create straight into an open sprint or board column.
    sprint_id: uuid.UUID | None = None
    status: Literal["TODO", "IN_PROGRESS", "BLOCKED", "REVIEW"] = "TODO"

    _labels = field_validator("labels")(lambda cls, v: _clean_labels(v))


class TaskUpdate(BaseModel):
    # When sent, the edit is refused if someone else changed the item first.
    expected_version: int | None = None
    title: str | None = Field(default=None, min_length=1, max_length=255)
    description: str | None = None
    status: str | None = None
    assigned_user_id: uuid.UUID | None = None
    priority: Priority | None = None
    item_type: ItemType | None = None
    labels: list[str] | None = None
    deadline: datetime | None = None
    estimated_hours: float | None = Field(default=None, ge=0, allow_inf_nan=False)
    story_points: int | None = Field(default=None, ge=0, le=100)
    # A sprint of the same project, or null to move the item to the backlog.
    sprint_id: uuid.UUID | None = None
    # The epic (a name shared by its items), or null for none.
    milestone: str | None = Field(default=None, max_length=255)

    _labels = field_validator("labels")(lambda cls, v: _clean_labels(v))


class SprintCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    goal: str | None = Field(default=None, max_length=2000)
    starts_on: datetime | None = None
    ends_on: datetime | None = None


class TaskDependencyCreate(BaseModel):
    depends_on_task_id: uuid.UUID


class TaskOfferCreate(BaseModel):
    candidate_id: uuid.UUID


class TaskOfferResponse(BaseModel):
    status: str


class WorkSubmissionCreate(BaseModel):
    summary: str = Field(min_length=1, max_length=20000)
    artifact_urls: HttpUrlListIn = Field(default_factory=list, max_length=20)


class WorkSubmissionReview(BaseModel):
    status: str
    review_note: str | None = Field(default=None, max_length=20000)


class WorkLedgerEntryCreate(BaseModel):
    duration_minutes: int = Field(gt=0, le=1440)
    description: str = Field(min_length=1, max_length=10000)
    submission_id: uuid.UUID | None = None


class WorkLedgerVoid(BaseModel):
    reason: str = Field(min_length=1, max_length=1000)


class EscrowCreate(BaseModel):
    amount: float = Field(gt=0, le=1_000_000)
    currency: str = Field(default="USD", min_length=3, max_length=3)
    task_id: uuid.UUID | None = None
    payee_id: uuid.UUID


class ProjectReviewCreate(BaseModel):
    reviewee_id: uuid.UUID
    rating: int = Field(ge=1, le=5)
    comment: str = Field(min_length=1, max_length=10000)


class CommentCreate(BaseModel):
    content: str = Field(min_length=1, max_length=10000)


async def get_project(project_id: uuid.UUID, db: AsyncSession) -> Project:
    project = await db.get(Project, project_id)
    if not project or project.is_deleted:
        raise HTTPException(status_code=404, detail="Project not found")
    return project


async def _owns_project(db: AsyncSession, user: User, project: Project) -> bool:
    """True when `user`'s organisation owns `project` (the client side)."""
    company = await db.scalar(select(CompanyProfile).where(CompanyProfile.user_id == user.id))
    return bool(company and company.id == project.company_id)


def accessible_project_ids(user: User):
    """SQL equivalent of can_access for collections, before pagination."""
    query = select(Project.id).where(Project.is_deleted.is_(False))
    if not acts_as_admin(user):
        owned = select(CompanyProfile.id).where(CompanyProfile.user_id == user.id)
        joined = select(ProjectMember.project_id).where(ProjectMember.user_id == user.id)
        query = query.where(Project.company_id.in_(owned) | Project.id.in_(joined))
    return query


async def can_access(project: Project, user: User, db: AsyncSession) -> bool:
    if project.is_deleted:
        return False
    company = await db.scalar(select(CompanyProfile).where(CompanyProfile.user_id == user.id))
    if company and company.id == project.company_id:
        return True
    if await db.scalar(
        select(ProjectMember).where(
            ProjectMember.project_id == project.id, ProjectMember.user_id == user.id
        )
    ):
        return True
    # Staff reach a member's project only with a global staff role, and it is audited (OD-2).
    return await staff_bypass(db, user, "project", project.id)


async def require_project_access(project_id: uuid.UUID, user: User, db: AsyncSession) -> Project:
    project = await get_project(project_id, db)
    if project.is_deleted:
        raise HTTPException(404, "Project not found")
    if not await can_access(project, user, db):
        raise HTTPException(status_code=403, detail="Project access required")
    return project


async def require_project_owner(project_id: uuid.UUID, user: User, db: AsyncSession) -> Project:
    """Client-side actions (approve, void, pay, offer, plan): the owning organisation or an admin only.
    Project members such as the assigned professional get 403 here."""
    project = await require_project_access(project_id, user, db)
    if not acts_as_admin(user) and not await _owns_project(db, user, project):
        raise HTTPException(status_code=403, detail="Only the client organisation can do this")
    return project


async def record_activity(
    db: AsyncSession,
    project_id: uuid.UUID,
    actor_id: uuid.UUID,
    action: str,
    payload: dict[str, Any] | None = None,
) -> None:
    db.add(
        ProjectActivity(
            project_id=project_id, actor_id=actor_id, action=action, payload=payload or {}
        )
    )
    from app.domains.slack_connect import service as slack_connect

    await slack_connect.on_project_activity(db, project_id, action)


@router.get("", response_model=list[ProjectOut])
async def list_projects(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
):
    if acts_as_admin(current_user):
        query = select(Project).order_by(Project.created_at.desc())
    else:
        # Projects the member's organisation owns, plus projects they're a member of.
        company = await db.scalar(
            select(CompanyProfile).where(CompanyProfile.user_id == current_user.id)
        )
        member_of = select(ProjectMember.project_id).where(ProjectMember.user_id == current_user.id)
        owned = Project.company_id == company.id if company else false()
        query = select(Project).where(or_(owned, Project.id.in_(member_of))).order_by(Project.created_at.desc())
    result = await db.execute(query.where(Project.is_deleted.is_(False)).offset(skip).limit(limit))
    return result.scalars().all()


@router.post("", status_code=status.HTTP_201_CREATED, response_model=ProjectOut)
async def create_project(
    data: ProjectCreate,
    current_user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    company = await db.scalar(
        select(CompanyProfile).where(CompanyProfile.user_id == current_user.id)
    )
    if not company and current_user.role != UserRole.ADMIN:
        # A member without an organization gets a private personal workspace for their boards;
        # nothing is published (it never appears in the directory, search or sitemap).
        first = (current_user.full_name or "").split(" ")[0].strip() or "My"
        company = CompanyProfile(
            user_id=current_user.id,
            name=f"{first}'s workspace"[:255],
            is_personal=True,
            hiring_status=None,
            tech_stack=[],
        )
        db.add(company)
        await db.flush()
    company_id = company.id if company else data.company_id
    if not company_id:
        raise HTTPException(
            status_code=422, detail="company_id is required for admin project creation"
        )
    project = Project(
        company_id=company_id,
        title=data.title,
        key=await free_key(db, company_id, data.title),
        description=data.description,
        technologies=data.technologies,
        timeline=data.timeline,
        budget=data.budget,
    )
    db.add(project)
    await db.flush()
    for member_id in dict.fromkeys(data.member_ids):
        if member_id == current_user.id:
            continue
        await _require_addable(db, current_user, member_id)
        db.add(ProjectMember(project_id=project.id, user_id=member_id))
    await record_activity(db, project.id, current_user.id, "PROJECT_CREATED")
    await emit_analytics_event(db, "project_created", current_user.id)
    await emit_first_value(db, current_user.id, "project_created", current_user.created_at)
    return project


async def _require_addable(db: AsyncSession, current_user: User, member_id: uuid.UUID) -> User:
    """Same rule as channels and meetings: only active people you are connected with (and who
    have not blocked you), or have a contract with, can be added without their consent."""
    from app.domains.meetings.router import may_invite

    member = await db.get(User, member_id)
    if member is None or not member.is_active or not (
        await may_invite(db, current_user.id, member_id, None)
        or await _contract_between(db, current_user.id, member_id)
    ):
        raise HTTPException(
            status_code=422,
            detail="You can only add people you are connected with or have a contract with",
        )
    return member


class MemberAdd(BaseModel):
    user_id: uuid.UUID


class MemberOut(BaseModel):
    user_id: uuid.UUID
    role: str


@router.post("/{project_id}/members", status_code=status.HTTP_201_CREATED, response_model=MemberOut)
async def add_member(
    project_id: uuid.UUID,
    data: MemberAdd,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> MemberOut:
    """The owner adds a connection (or contract party) to the board; they are told."""
    project = await require_project_owner(project_id, current_user, db)
    owner_id = await db.scalar(select(CompanyProfile.user_id).where(CompanyProfile.id == project.company_id))
    existing = await db.get(ProjectMember, (project.id, data.user_id))
    if data.user_id == owner_id or existing is not None:
        raise HTTPException(status_code=409, detail="Already on this project")
    member = await _require_addable(db, current_user, data.user_id)
    db.add(ProjectMember(project_id=project.id, user_id=member.id))
    await record_activity(db, project.id, current_user.id, "MEMBER_ADDED", {"user_id": str(member.id)})
    await notify_user(
        db,
        member.id,
        "Added to a project",
        f"{current_user.full_name or 'A member'} added you to “{project.title}”.",
        "project",
        link=f"projects/{project.id}",
    )
    return MemberOut(user_id=member.id, role="MEMBER")


@router.delete("/{project_id}/members/{user_id}", status_code=204)
async def remove_member(
    project_id: uuid.UUID,
    user_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    """The owner removes someone, or a member leaves. People on the board through a contract
    stay while the contract does."""
    project = await require_project_access(project_id, current_user, db)
    if user_id != current_user.id and not acts_as_admin(current_user) and not await _owns_project(
        db, current_user, project
    ):
        raise HTTPException(status_code=403, detail="Only the project owner can remove people")
    row = await db.get(ProjectMember, (project.id, user_id))
    if row is None:
        raise HTTPException(status_code=404, detail="Not on this project")
    if row.role == "WORKER":
        raise HTTPException(status_code=409, detail="This person works on the project under a contract")
    await db.delete(row)
    await record_activity(
        db, project.id, current_user.id, "MEMBER_LEFT" if user_id == current_user.id else "MEMBER_REMOVED",
        {"user_id": str(user_id)},
    )


async def _contract_between(db: AsyncSession, me: uuid.UUID, other: uuid.UUID) -> bool:
    """A live or completed contract between the two people is a working relationship."""
    from app.domains.contracts.models import Contract
    from app.domains.network.router import _blocked_between

    if await _blocked_between(db, me, other):
        return False
    found = await db.scalar(
        select(Contract.id).where(
            Contract.is_deleted.is_(False),
            Contract.status != "TERMINATED",
            or_(
                (Contract.client_id == me) & (Contract.worker_id == other),
                (Contract.client_id == other) & (Contract.worker_id == me),
            ),
        ).limit(1)
    )
    return found is not None


@router.get("/task-offers", response_model=list[TaskOfferWithProjectOut])
async def list_task_offers(
    current_user: User = Depends(require_role(UserRole.ENGINEER)),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(TaskAssignmentOffer, ProjectTask, Project)
        .join(ProjectTask, TaskAssignmentOffer.task_id == ProjectTask.id)
        .join(Project, ProjectTask.project_id == Project.id)
        .where(TaskAssignmentOffer.candidate_user_id == current_user.id, Project.is_deleted.is_(False))
        .order_by(TaskAssignmentOffer.created_at.desc())
    )
    return [
        {"offer": offer, "task": task, "project": project} for offer, task, project in result.all()
    ]


@router.get("/my-offers", response_model=list[MyTaskOfferOut])
async def list_my_task_offers(
    current_user: User = Depends(require_role(UserRole.ENGINEER)),
    db: AsyncSession = Depends(get_db),
):
    """List all task assignment offers received by the current engineer."""
    result = await db.execute(
        select(TaskAssignmentOffer, ProjectTask, Project)
        .join(ProjectTask, TaskAssignmentOffer.task_id == ProjectTask.id)
        .join(Project, ProjectTask.project_id == Project.id)
        .where(TaskAssignmentOffer.candidate_user_id == current_user.id, Project.is_deleted.is_(False))
        .order_by(TaskAssignmentOffer.created_at.desc())
    )
    items = []
    for offer, task, project in result.all():
        items.append(
            {
                "offer": offer,
                "task": task,
                "project_id": str(project.id),
                "project_title": project.title,
            }
        )
    return items


@router.get("/client-work", response_model=ClientWorkOut)
async def list_client_work(
    current_user: User = Depends(require_role(UserRole.COMPANY)),
    db: AsyncSession = Depends(get_db),
):
    """Offers my organisation sent, and the newest version of every piece of work handed in to it."""
    mine = Project.company_id.in_(select(CompanyProfile.id).where(CompanyProfile.user_id == current_user.id))
    offers = (
        await db.execute(
            select(TaskAssignmentOffer, ProjectTask, Project)
            .join(ProjectTask, TaskAssignmentOffer.task_id == ProjectTask.id)
            .join(Project, ProjectTask.project_id == Project.id)
            .where(mine, Project.is_deleted.is_(False))
            .order_by(TaskAssignmentOffer.created_at.desc())
            .limit(200)
        )
    ).all()
    newest = (
        select(WorkSubmission.task_id, func.max(WorkSubmission.version).label("version"))
        .group_by(WorkSubmission.task_id)
        .subquery()
    )
    handed_in = (
        await db.execute(
            select(WorkSubmission, ProjectTask, Project)
            .join(
                newest,
                (newest.c.task_id == WorkSubmission.task_id) & (newest.c.version == WorkSubmission.version),
            )
            .join(ProjectTask, WorkSubmission.task_id == ProjectTask.id)
            .join(Project, ProjectTask.project_id == Project.id)
            .where(mine, Project.is_deleted.is_(False), WorkSubmission.submitted_by_id != current_user.id)
            .order_by(WorkSubmission.created_at.desc())
            .limit(200)
        )
    ).all()
    people = await user_summaries(
        db, {o.candidate_user_id for o, _, _ in offers} | {s.submitted_by_id for s, _, _ in handed_in}
    )

    def row(task: ProjectTask, project: Project, person_id: uuid.UUID) -> dict[str, Any]:
        return {
            "task": task,
            "project_id": str(project.id),
            "project_title": project.title,
            "person": people.get(person_id),
        }

    return {
        "offers": [{"offer": o, **row(t, p, o.candidate_user_id)} for o, t, p in offers],
        "submissions": [{"submission": s, **row(t, p, s.submitted_by_id)} for s, t, p in handed_in],
    }


@router.get("/my-tasks", response_model=list[MyAssignedTaskOut])
async def list_my_assigned_tasks(
    current_user: User = Depends(require_role(UserRole.ENGINEER)),
    db: AsyncSession = Depends(get_db),
):
    """List all tasks assigned to the current engineer across all projects."""
    result = await db.execute(
        select(ProjectTask, Project)
        .join(Project, ProjectTask.project_id == Project.id)
        .where(
            ProjectTask.assigned_user_id == current_user.id,
            Project.is_deleted.is_(False),
            # Old assignments survive removal for history, not continued access.
            (Project.id.in_(select(ProjectMember.project_id).where(ProjectMember.user_id == current_user.id)))
            | (Project.company_id.in_(select(CompanyProfile.id).where(CompanyProfile.user_id == current_user.id))),
        )
        .order_by(ProjectTask.created_at.desc())
    )
    rows = result.all()

    # Batch-fetch the latest submission per task in one query instead of
    # one query per task (previously N+1 across the whole list).
    task_ids = [task.id for task, _ in rows]
    latest_by_task: dict[uuid.UUID, WorkSubmission] = {}
    if task_ids:
        submissions_res = await db.execute(
            select(WorkSubmission)
            .where(WorkSubmission.task_id.in_(task_ids))
            .order_by(WorkSubmission.task_id, WorkSubmission.version.desc())
        )
        for submission in submissions_res.scalars().all():
            # First row seen per task_id is the highest version, since rows
            # are ordered by (task_id, version desc).
            if submission.task_id not in latest_by_task:
                latest_by_task[submission.task_id] = submission

    items = []
    for task, project in rows:
        items.append(
            {
                "task": task,
                "project_id": str(project.id),
                "project_title": project.title,
                "latest_submission": latest_by_task.get(task.id),
            }
        )
    return items


@router.get("/reputation/{user_id}", response_model=ReputationOut)
async def get_reputation(
    user_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    from app.domains.trust.eligibility import counting_review_ids

    received = (
        (
            await db.execute(
                select(ProjectReview)
                .where(ProjectReview.reviewee_id == user_id)
                .order_by(ProjectReview.created_at.desc())
            )
        )
        .scalars()
        .all()
    )
    # Averages, counts and the score use contract-linked reviews only (OD-1); the rest
    # are still listed, flagged as not counting.
    counting = await counting_review_ids(db, received)
    reviews = [review for review in received if review.id in counting]
    tasks = (
        (await db.execute(select(ProjectTask).where(ProjectTask.assigned_user_id == user_id)))
        .scalars()
        .all()
    )
    completed = sum(task.status == "COMPLETED" for task in tasks)
    average = round(sum(review.rating for review in reviews) / len(reviews), 2) if reviews else None
    factors = []
    if average is not None:
        factors.append(f"Average rating {average}/5 from {len(reviews)} contract-linked review(s)")
    if tasks:
        factors.append(f"Completed {completed} of {len(tasks)} assigned task(s)")
    return {
        "user_id": user_id,
        "average_rating": average,
        "rating_count": len(reviews),
        "trust_score": round(average * 20, 1) if average is not None else None,
        "completion_rate": round(completed / len(tasks) * 100, 1) if tasks else None,
        "factors": factors,
        # Ratings and comments are public reputation; which project and who reviewed are only
        # shown to the person reviewed (other members could otherwise map private projects).
        "reviews": [
            _reputation_review(review, own=user_id == current_user.id, counts=review.id in counting)
            for review in received
        ],
    }


def _reputation_review(review: ProjectReview, *, own: bool, counts: bool) -> dict[str, Any]:
    item: dict[str, Any] = {
        "id": review.id,
        "counts_toward_trust": counts,
        "reviewee_id": review.reviewee_id,
        "rating": review.rating,
        "comment": review.comment,
        "created_at": review.created_at,
    }
    if own:
        item["project_id"] = review.project_id
        item["contract_id"] = review.contract_id
        item["reviewer_id"] = review.reviewer_id
    return item


@router.get("/{project_id}", response_model=ProjectDetailOut)
async def project_detail(
    project_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    project = await require_project_access(project_id, current_user, db)
    await ensure_key(db, project)
    await ensure_numbers(db, project.id)
    tasks = (
        (
            await db.execute(
                select(ProjectTask)
                .where(ProjectTask.project_id == project.id)
                .order_by(ProjectTask.created_at, ProjectTask.number, ProjectTask.id)
            )
        )
        .scalars()
        .all()
    )
    task_ids = [task.id for task in tasks]
    dependencies = (
        (await db.execute(select(TaskDependency).where(TaskDependency.task_id.in_(task_ids),
                                                        TaskDependency.depends_on_task_id.in_(task_ids))))
        .scalars()
        .all()
        if task_ids
        else []
    )
    milestones = (
        (
            await db.execute(
                select(Milestone)
                .where(Milestone.project_id == project.id)
                .order_by(Milestone.position.asc())
            )
        )
        .scalars()
        .all()
    )
    submissions = (
        (
            await db.execute(
                select(WorkSubmission)
                .join(ProjectTask, WorkSubmission.task_id == ProjectTask.id)
                .where(ProjectTask.project_id == project.id)
                .order_by(WorkSubmission.created_at.desc())
            )
        )
        .scalars()
        .all()
    )
    latest_plan = await db.scalar(
        select(AIReport)
        .where(AIReport.project_id == project.id, AIReport.report_type == "PROJECT_PLAN")
        .order_by(AIReport.created_at.desc())
    )
    comments = (
        (
            await db.execute(
                select(TaskComment)
                .where(TaskComment.task_id.in_(task_ids))
                .order_by(TaskComment.created_at.asc())
            )
        )
        .scalars()
        .all()
        if task_ids
        else []
    )
    member_ids = (
        await db.execute(select(ProjectMember.user_id).where(ProjectMember.project_id == project.id))
    ).scalars().all()
    owner_id = await db.scalar(select(CompanyProfile.user_id).where(CompanyProfile.id == project.company_id))
    members = set(member_ids)
    if owner_id:
        members.add(owner_id)
    actors = await db.scalars(
        select(ProjectActivity.actor_id).where(ProjectActivity.project_id == project.id).distinct()
    )
    people_ids = (
        members | set(actors)
        | {t.assigned_user_id for t in tasks if t.assigned_user_id}
        | {c.author_id for c in comments}
    )
    return {
        "project": project,
        "milestones": milestones,
        "tasks": tasks,
        "dependencies": dependencies,
        "submissions": submissions,
        "comments": comments,
        # Public-safe display info (name, avatar, headline) for members,
        # assignees and commenters, keyed by user id.
        "people": {str(k): v for k, v in (await user_summaries(db, people_ids)).items()},
        "member_ids": list(members),
        "owner_id": owner_id,
        "can_delete": acts_as_admin(current_user) or current_user.id == owner_id,
        "plan": latest_plan.payload if latest_plan else None,
    }


@router.delete("/tasks/{task_id}", status_code=204)
async def delete_task(
    task_id: uuid.UUID, current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> None:
    from app.domains.projects.planning import task_for

    task = await task_for(task_id, current_user, db, write=True)
    await require_project_owner(task.project_id, current_user, db)
    task.deleted_at = datetime.now(UTC)
    await record_activity(db, task.project_id, current_user.id, "TASK_DELETED", {"task_id": str(task.id)})


@router.delete("/{project_id}", status_code=204)
async def delete_project(
    project_id: uuid.UUID, current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> None:
    project = await require_project_owner(project_id, current_user, db)
    project.is_deleted = True
    project.deleted_at = datetime.now(UTC)


@router.patch("/{project_id}/status", response_model=ProjectOut)
async def update_project_status(
    project_id: uuid.UUID,
    data: ProjectStatusUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    # The client organisation decides when its project is active, completed or cancelled;
    # members (including the professionals doing the work) cannot mark it COMPLETED.
    project = await require_project_owner(project_id, current_user, db)
    if data.status not in PROJECT_STATUSES:
        raise HTTPException(status_code=422, detail="Invalid project status")
    project.status = data.status
    await record_activity(
        db, project.id, current_user.id, "PROJECT_STATUS_UPDATED", {"status": data.status}
    )
    return project


@router.patch("/{project_id}/settings", response_model=ProjectOut)
async def update_project_settings(
    project_id: uuid.UUID,
    data: ProjectSettingsUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Change the project key or the board's column limits. Open to anyone who can edit the project."""
    from app.domains.projects.planning import lock_project

    project = await require_project_access(project_id, current_user, db)
    changed: dict[str, Any] = {}
    if data.key and data.key != project.key:
        if data.key in await lock_keys(db, project.company_id):
            raise HTTPException(409, f"Another project in this organisation already uses the key {data.key}")
        project.key = changed["key"] = data.key
        await db.flush()
    if "wip_limits" in data.model_fields_set:
        await lock_project(db, project.id)
        await db.refresh(project, ["wip_limits"])
        sent = data.wip_limits.model_dump(exclude_unset=True) if data.wip_limits else None
        limits = {} if sent is None else {**(project.wip_limits or {}), **sent}
        limits = {column: limit for column, limit in limits.items() if limit is not None}
        if limits != (project.wip_limits or {}):
            project.wip_limits = limits or None
            changed["wip_limits"] = limits
    if changed:
        await record_activity(db, project.id, current_user.id, "PROJECT_SETTINGS_UPDATED", changed)
    return project


@router.post("/milestones", status_code=status.HTTP_201_CREATED, response_model=MilestoneOut)
async def create_milestone(
    data: MilestoneCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    project = await require_project_access(data.project_id, current_user, db)
    if data.contract_milestone_id:
        # Without this check, any project member (an engineer just added to
        # the project counts) could link this project's Milestone to an
        # arbitrary ContractMilestone UUID belonging to a completely
        # unrelated company's contract -- update_milestone_status below
        # would then let them flip that other company's contract milestone
        # to APPROVED/PAID with no relationship to it at all (IDOR).
        contract_milestone = await db.get(ContractMilestone, data.contract_milestone_id)
        contract = (
            await db.get(Contract, contract_milestone.contract_id)
            if contract_milestone
            else None
        )
        contract_ok = False
        if contract:
            if contract.project_id:
                # Contract explicitly tied to a project: must be *this* one.
                contract_ok = contract.project_id == project.id
            else:
                # Contract not tied to any project (a common, legitimate
                # pattern -- contracts can be created standalone and linked
                # to a project's milestones after the fact): fall back to
                # verifying it belongs to the same company as this project,
                # which is the actual tenant boundary that matters here.
                client_company = await db.scalar(
                    select(CompanyProfile).where(CompanyProfile.user_id == contract.client_id)
                )
                contract_ok = bool(client_company and client_company.id == project.company_id)
        if not contract_milestone or not contract_ok:
            raise HTTPException(
                status_code=422,
                detail="contract_milestone_id must belong to a contract for this project's company",
            )
    milestone = Milestone(**data.model_dump())
    db.add(milestone)
    await db.flush()
    await record_activity(
        db, project.id, current_user.id, "MILESTONE_CREATED", {"title": milestone.title}
    )
    return milestone


@router.get("/{project_id}/milestones", response_model=list[MilestoneOut])
async def list_milestones(
    project_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await require_project_access(project_id, current_user, db)
    return (
        (
            await db.execute(
                select(Milestone)
                .where(Milestone.project_id == project_id)
                .order_by(Milestone.position.asc())
            )
        )
        .scalars()
        .all()
    )


@router.patch("/milestones/{milestone_id}/status", response_model=MilestoneOut)
async def update_milestone_status(
    milestone_id: uuid.UUID,
    data: MilestoneStatusUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    milestone = await db.get(Milestone, milestone_id)
    if not milestone:
        raise HTTPException(status_code=404, detail="Milestone not found")
    project = await require_project_access(milestone.project_id, current_user, db)

    # DONE/COMPLETED synchronizes a *linked* ContractMilestone to APPROVED
    # (see status_map below) -- the equivalent contracts endpoint
    # (PATCH /contracts/{id}/milestones/{id}/status) restricts APPROVED to
    # the client/admin specifically so a worker can't self-approve their own
    # paid deliverable. Enforce the same split here when a contract is
    # actually linked, rather than letting any project member (including
    # the assigned worker) flip the linked contract's approval themselves.
    # Milestones with no contract link are unaffected -- any member may
    # still update their own project's plain task-tracking status.
    if (
        milestone.contract_milestone_id
        and data.status in {"DONE", "COMPLETED"}
        and not acts_as_admin(current_user)
        and not await _owns_project(db, current_user, project)
    ):
        raise HTTPException(
            status_code=403,
            detail="Only the client company or an admin can approve/complete a milestone",
        )

    # Synchronize a linked ContractMilestone, validating the move against the
    # contract's own lifecycle first so the board cannot approve work on an
    # unsigned contract or skip delivery. Validate before mutating anything
    # so both milestones always stay consistent.
    contract_milestone = (
        await db.get(ContractMilestone, milestone.contract_milestone_id)
        if milestone.contract_milestone_id
        else None
    )
    if contract_milestone:
        status_map = {
            "TODO": "PENDING",
            "IN_PROGRESS": "IN_PROGRESS",
            "IN_REVIEW": "DELIVERED",
            "DONE": "APPROVED",
            "COMPLETED": "APPROVED",
        }
        target = status_map.get(data.status, contract_milestone.status)
        if target != contract_milestone.status:
            contract = await db.get(Contract, contract_milestone.contract_id)
            if contract is None:
                raise HTTPException(status_code=409, detail="Linked contract no longer exists")
            ensure_milestone_transition(
                contract, contract_milestone.status, target, party_of(contract, current_user.id)
            )
            contract_milestone.status = target

    milestone.status = data.status

    await record_activity(
        db,
        project.id,
        current_user.id,
        "MILESTONE_STATUS_UPDATED",
        {"milestone_id": str(milestone.id), "status": data.status},
    )
    await db.flush()
    return milestone


@router.post("/tasks", status_code=status.HTTP_201_CREATED, response_model=ProjectTaskOut)
async def create_task(
    data: TaskCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    project = await require_project_access(data.project_id, current_user, db)
    if data.assigned_user_id is not None:
        assignee = await db.get(User, data.assigned_user_id)
        if assignee is None or not assignee.is_active or not await can_access(project, assignee, db):
            raise HTTPException(status_code=422, detail="Assignee must be a member of this project")
    if data.sprint_id is not None:
        await _open_sprint(db, data.sprint_id, project)
    task = ProjectTask(**data.model_dump(), number=await next_number(db, project.id))
    db.add(task)
    await db.flush()
    await _watch(db, task.id, current_user.id)
    await record_activity(db, project.id, current_user.id, "TASK_CREATED", {"task_id": str(task.id), "title": task.title})
    await _tell_assignee(db, task, project, current_user)
    return task


@router.get("/{project_id}/tasks", response_model=list[ProjectTaskOut])
async def list_project_tasks(
    project_id: uuid.UUID,
    response: Response,
    status_filter: str | None = Query(None, alias="status"),
    assignee: str | None = Query(None, description="'me', 'none' or a user id"),
    priority: str | None = None,
    item_type: str | None = None,
    label: str | None = None,
    q: str | None = Query(None, max_length=100),
    sprint: str | None = Query(None, description="'backlog' or a sprint id"),
    skip: int = Query(0, ge=0),
    limit: int = Query(500, ge=1, le=500),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await require_project_access(project_id, current_user, db)
    await ensure_numbers(db, project_id)
    query = select(ProjectTask).where(ProjectTask.project_id == project_id)
    if status_filter:
        query = query.where(ProjectTask.status == status_filter)
    if assignee == "me":
        query = query.where(ProjectTask.assigned_user_id == current_user.id)
    elif assignee == "none":
        query = query.where(ProjectTask.assigned_user_id.is_(None))
    elif assignee:
        try:
            query = query.where(ProjectTask.assigned_user_id == uuid.UUID(assignee))
        except ValueError as exc:
            raise HTTPException(status_code=422, detail="assignee must be 'me', 'none' or a user id") from exc
    if priority:
        query = query.where(ProjectTask.priority == priority)
    if sprint == "backlog":
        query = query.where(ProjectTask.sprint_id.is_(None))
    elif sprint:
        try:
            query = query.where(ProjectTask.sprint_id == uuid.UUID(sprint))
        except ValueError as exc:
            raise HTTPException(status_code=422, detail="sprint must be 'backlog' or a sprint id") from exc
    if item_type:
        query = query.where(ProjectTask.item_type == item_type)
    if q:
        pattern = f"%{q.strip().lower()}%"
        query = query.where(
            or_(func.lower(ProjectTask.title).like(pattern), func.lower(ProjectTask.description).like(pattern))
        )
    rows = list((await db.execute(query.order_by(ProjectTask.created_at, ProjectTask.number, ProjectTask.id))).scalars().all())
    # Labels are a JSON list; filter in Python so SQLite and PostgreSQL agree.
    if label:
        wanted = label.strip().lower()
        rows = [t for t in rows if wanted in (t.labels or [])]
    response.headers["X-Total-Count"] = str(len(rows))
    return rows[skip : skip + limit]


@router.post("/tasks/{task_id}/ledger", status_code=status.HTTP_201_CREATED, response_model=WorkLedgerEntryOut)
async def record_work_ledger_entry(
    task_id: uuid.UUID,
    data: WorkLedgerEntryCreate,
    current_user: User = Depends(require_role(UserRole.ENGINEER)),
    db: AsyncSession = Depends(get_db),
):
    task = await db.get(ProjectTask, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    if task.assigned_user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Only the assigned worker can record effort")
    project = await require_project_access(task.project_id, current_user, db)
    if data.submission_id:
        submission = await db.get(WorkSubmission, data.submission_id)
        if (
            not submission
            or submission.task_id != task.id
            or submission.submitted_by_id != current_user.id
        ):
            raise HTTPException(
                status_code=422, detail="Submission must belong to this task and worker"
            )
    entry = WorkLedgerEntry(
        project_id=project.id,
        task_id=task.id,
        worker_id=current_user.id,
        submission_id=data.submission_id,
        duration_minutes=data.duration_minutes,
        description=data.description,
    )
    db.add(entry)
    await db.flush()
    await record_activity(
        db,
        project.id,
        current_user.id,
        "WORK_EFFORT_RECORDED",
        {
            "task_id": str(task.id),
            "entry_id": str(entry.id),
            "duration_minutes": entry.duration_minutes,
        },
    )
    return entry


@router.get("/{project_id}/ledger", response_model=LedgerOut)
async def list_project_ledger(
    project_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    project = await require_project_access(project_id, current_user, db)
    entries = (
        (
            await db.execute(
                select(WorkLedgerEntry)
                .where(WorkLedgerEntry.project_id == project.id)
                .order_by(WorkLedgerEntry.created_at.desc())
            )
        )
        .scalars()
        .all()
    )
    active_entries = [entry for entry in entries if entry.status == "RECORDED"]
    by_worker: dict[str, int] = {}
    for entry in active_entries:
        key = str(entry.worker_id)
        by_worker[key] = by_worker.get(key, 0) + entry.duration_minutes
    return {
        "entries": entries,
        "total_minutes": sum(entry.duration_minutes for entry in active_entries),
        "by_worker_minutes": by_worker,
    }


@router.patch("/ledger/{entry_id}/void", response_model=WorkLedgerEntryOut)
async def void_work_ledger_entry(
    entry_id: uuid.UUID,
    data: WorkLedgerVoid,
    current_user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    entry = await db.get(WorkLedgerEntry, entry_id)
    if not entry:
        raise HTTPException(status_code=404, detail="Ledger entry not found")
    project = await require_project_owner(entry.project_id, current_user, db)
    if entry.status != "RECORDED":
        raise HTTPException(status_code=409, detail="Ledger entry is already voided")
    entry.status = "VOID"
    entry.voided_by_id = current_user.id
    entry.void_reason = data.reason
    entry.voided_at = datetime.utcnow()
    await db.flush()
    await record_activity(
        db,
        project.id,
        current_user.id,
        "WORK_EFFORT_VOIDED",
        {"entry_id": str(entry.id), "reason": data.reason},
    )
    return entry


@router.get("/{project_id}/payments", response_model=list[PaymentTransactionOut])
async def list_project_payments(
    project_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    project = await require_project_access(project_id, current_user, db)
    payments = (
        (
            await db.execute(
                select(PaymentTransaction)
                .where(PaymentTransaction.project_id == project.id)
                .order_by(PaymentTransaction.created_at.desc())
            )
        )
        .scalars()
        .all()
    )
    return payments


@router.post("/{project_id}/reviews", status_code=status.HTTP_201_CREATED, response_model=ProjectReviewOut)
async def create_project_review(
    project_id: uuid.UUID,
    data: ProjectReviewCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    project = await require_project_access(project_id, current_user, db)
    if project.status != "COMPLETED":
        raise HTTPException(
            status_code=409, detail="Reviews are available after project completion"
        )
    if data.reviewee_id == current_user.id:
        raise HTTPException(status_code=422, detail="Users cannot review themselves")
    reviewee = await db.get(User, data.reviewee_id)
    if not reviewee or reviewee.role == UserRole.ADMIN:
        raise HTTPException(status_code=404, detail="Review recipient not found")
    if await _owns_project(db, reviewee, project):
        pass  # the client organisation
    elif not await db.scalar(
        select(ProjectMember).where(
            ProjectMember.project_id == project.id, ProjectMember.user_id == reviewee.id
        )
    ):
        raise HTTPException(status_code=403, detail="Review recipient is not part of this project")
    existing = await db.scalar(
        select(ProjectReview).where(
            ProjectReview.project_id == project.id,
            ProjectReview.reviewer_id == current_user.id,
            ProjectReview.reviewee_id == reviewee.id,
        )
    )
    if existing:
        raise HTTPException(
            status_code=409, detail="You have already reviewed this project participant"
        )
    review = ProjectReview(
        project_id=project.id,
        reviewer_id=current_user.id,
        reviewee_id=reviewee.id,
        rating=data.rating,
        comment=data.comment,
    )
    db.add(review)
    await db.flush()
    await record_activity(
        db,
        project.id,
        current_user.id,
        "PROJECT_REVIEW_CREATED",
        {"review_id": str(review.id), "reviewee_id": str(reviewee.id), "rating": review.rating},
    )
    await notify_user(
        db,
        reviewee.id,
        "New project review",
        f"{current_user.full_name} left you a {review.rating}/5 project review.",
        "project_review",
    )
    from app.domains.trust.eligibility import counting_review_ids

    counts = review.id in await counting_review_ids(db, [review])
    return ProjectReviewOut.model_validate(review).model_copy(update={"counts_toward_trust": counts})


@router.get("/{project_id}/reviews", response_model=list[ProjectReviewOut])
async def list_project_reviews(
    project_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    from app.domains.trust.eligibility import counting_review_ids

    await require_project_access(project_id, current_user, db)
    reviews = (
        (
            await db.execute(
                select(ProjectReview)
                .where(ProjectReview.project_id == project_id)
                .order_by(ProjectReview.created_at.desc())
            )
        )
        .scalars()
        .all()
    )
    counting = await counting_review_ids(db, reviews)
    return [
        ProjectReviewOut.model_validate(review).model_copy(
            update={"counts_toward_trust": review.id in counting}
        )
        for review in reviews
    ]


@router.post(
    "/{project_id}/payments/escrow",
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_marketplace_payments_enabled)],
)
async def create_sandbox_escrow(
    project_id: uuid.UUID,
    data: EscrowCreate,
    current_user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    project = await require_project_owner(project_id, current_user, db)
    if data.task_id:
        task = await db.get(ProjectTask, data.task_id)
        if not task or task.project_id != project.id:
            raise HTTPException(status_code=422, detail="Task must belong to the project")
    payee = await db.get(User, data.payee_id)
    if not payee or payee.role == UserRole.ADMIN:
        raise HTTPException(status_code=422, detail="Payee must be a member")
    existing = await db.scalar(
        select(PaymentTransaction).where(
            PaymentTransaction.project_id == project.id,
            PaymentTransaction.task_id == data.task_id,
            PaymentTransaction.payee_id == data.payee_id,
            PaymentTransaction.status == "ESCROWED",
        )
    )
    if existing:
        raise HTTPException(
            status_code=409, detail="An active escrow already exists for this task and payee"
        )
    provider = get_payment_provider()
    authorization = await provider.authorize(data.amount, data.currency.upper())
    held = await provider.hold(authorization.reference, data.amount, data.currency.upper())
    payment = PaymentTransaction(
        project_id=project.id,
        task_id=data.task_id,
        payer_id=current_user.id,
        payee_id=data.payee_id,
        amount=data.amount,
        currency=data.currency.upper(),
        status=held.status,
        provider=settings.PAYMENT_PROVIDER.upper(),
        provider_reference=held.reference,
    )
    db.add(payment)
    await db.flush()
    await record_activity(
        db,
        project.id,
        current_user.id,
        "PAYMENT_ESCROWED",
        {"payment_id": str(payment.id), "amount": float(payment.amount), "currency": payment.currency},
    )
    return {
        "id": str(payment.id),
        "project_id": str(payment.project_id),
        "task_id": str(payment.task_id) if payment.task_id else None,
        "payer_id": str(payment.payer_id),
        "payee_id": str(payment.payee_id),
        "amount": float(payment.amount),
        "currency": payment.currency,
        "status": payment.status,
        "provider": payment.provider,
        "provider_reference": payment.provider_reference,
        "client_secret": authorization.client_secret,
    }


@router.patch(
    "/payments/{payment_id}/release",
    dependencies=[Depends(require_marketplace_payments_enabled)],
    response_model=PaymentTransactionOut)
async def release_sandbox_payment(
    payment_id: uuid.UUID,
    current_user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    payment = await db.get(PaymentTransaction, payment_id)
    if not payment:
        raise HTTPException(status_code=404, detail="Payment not found")
    project = await require_project_owner(payment.project_id, current_user, db)
    if payment.status != "ESCROWED":
        raise HTTPException(status_code=409, detail="Payment is not currently escrowed")
    result = await get_payment_provider().release(payment.provider_reference)
    payment.status = result.status
    payment.released_at = datetime.utcnow()
    await db.flush()
    await record_activity(
        db,
        project.id,
        current_user.id,
        "PAYMENT_RELEASED",
        {"payment_id": str(payment.id), "amount": float(payment.amount), "currency": payment.currency},
    )
    await notify_user(
        db,
        payment.payee_id,
        "Payment released",
        f"Payment of {payment.amount:.2f} {payment.currency} was released.",
        "payment_update",
    )
    return payment


@router.patch("/payments/{payment_id}/refund", response_model=PaymentTransactionOut)
async def refund_sandbox_payment(
    payment_id: uuid.UUID,
    current_user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    payment = await db.get(PaymentTransaction, payment_id)
    if not payment:
        raise HTTPException(status_code=404, detail="Payment not found")
    project = await require_project_owner(payment.project_id, current_user, db)
    if payment.status != "ESCROWED":
        raise HTTPException(status_code=409, detail="Only escrowed payments can be refunded")
    result = await get_payment_provider().refund(payment.provider_reference)
    payment.status = result.status
    await db.flush()
    await record_activity(
        db,
        project.id,
        current_user.id,
        "PAYMENT_REFUNDED",
        {"payment_id": str(payment.id), "amount": float(payment.amount), "currency": payment.currency},
    )
    await notify_user(
        db,
        payment.payee_id,
        "Payment refunded",
        f"Payment of {payment.amount:.2f} {payment.currency} was refunded.",
        "payment_update",
    )
    return payment


@router.post("/tasks/{task_id}/offers", status_code=status.HTTP_201_CREATED, response_model=TaskAssignmentOfferOut)
async def create_task_offer(
    task_id: uuid.UUID,
    data: TaskOfferCreate,
    current_user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    task = await db.get(ProjectTask, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    project = await require_project_owner(task.project_id, current_user, db)
    # Offering a task to a candidate is hiring: Hire plan with billing on (D-24).
    await require_hiring_for(db, current_user, strict=True)
    profile = await db.scalar(
        select(EngineerProfile).where(
            (EngineerProfile.id == data.candidate_id)
            | (EngineerProfile.user_id == data.candidate_id)
        )
    )
    if not profile or not profile.is_public:
        raise HTTPException(status_code=404, detail="Public professional profile not found")
    required = {skill.strip().lower() for skill in (task.required_skills or []) if skill.strip()}
    available = {skill.strip().lower() for skill in (profile.skills or []) if skill.strip()}
    matched = sorted(required & available)
    if required and not matched:
        raise HTTPException(status_code=422, detail="This professional does not match the task skills")
    active_offer = await db.scalar(
        select(TaskAssignmentOffer).where(
            TaskAssignmentOffer.task_id == task.id,
            TaskAssignmentOffer.candidate_user_id == profile.user_id,
            TaskAssignmentOffer.status == "OFFERED",
        )
    )
    if active_offer:
        return active_offer
    offer = TaskAssignmentOffer(
        task_id=task.id,
        candidate_user_id=profile.user_id,
        offered_by_id=current_user.id,
        match_score=(len(matched) / len(required) * 100) if required else 100,
        matched_skills=matched,
    )
    db.add(offer)
    await db.flush()
    await record_activity(
        db,
        project.id,
        current_user.id,
        "TASK_OFFERED",
        {
            "task_id": str(task.id),
            "candidate_user_id": str(profile.user_id),
            "match_score": offer.match_score,
        },
    )
    await notify_user(
        db,
        profile.user_id,
        "New task offer",
        f"You have been invited to work on {task.title}.",
        "task_offer",
    )
    return offer


@router.patch("/task-offers/{offer_id}", response_model=TaskAssignmentOfferOut)
async def respond_to_task_offer(
    offer_id: uuid.UUID,
    data: TaskOfferResponse,
    current_user: User = Depends(require_role(UserRole.ENGINEER)),
    db: AsyncSession = Depends(get_db),
):
    offer = await db.get(TaskAssignmentOffer, offer_id)
    if not offer or offer.candidate_user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Task offer not found")
    if offer.status != "OFFERED":
        raise HTTPException(status_code=409, detail="Task offer is no longer active")
    if data.status not in {"ACCEPTED", "DECLINED"}:
        raise HTTPException(status_code=422, detail="Offer response must be ACCEPTED or DECLINED")
    task = await db.get(ProjectTask, offer.task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    # An offered candidate is not a project member until accepting this offer.
    project = await get_project(task.project_id, db)
    offer.status = data.status
    offer.responded_at = datetime.utcnow()
    if data.status == "ACCEPTED":
        task.assigned_user_id = current_user.id
        if not await db.scalar(
            select(ProjectMember).where(
                ProjectMember.project_id == project.id, ProjectMember.user_id == current_user.id
            )
        ):
            db.add(ProjectMember(project_id=project.id, user_id=current_user.id, role="WORKER"))
        other_offers = (
            (
                await db.execute(
                    select(TaskAssignmentOffer).where(
                        TaskAssignmentOffer.task_id == task.id,
                        TaskAssignmentOffer.status == "OFFERED",
                        TaskAssignmentOffer.id != offer.id,
                    )
                )
            )
            .scalars()
            .all()
        )
        for other in other_offers:
            other.status = "CANCELLED"
        await record_activity(
            db,
            project.id,
            current_user.id,
            "TASK_OFFER_ACCEPTED",
            {"task_id": str(task.id), "offer_id": str(offer.id)},
        )
        if offer.offered_by_id != current_user.id:
            await notify_user(
                db,
                offer.offered_by_id,
                "Task offer accepted",
                f"{current_user.full_name} accepted the offer for {task.title}.",
                "task_offer_update",
            )
    else:
        await record_activity(
            db,
            project.id,
            current_user.id,
            "TASK_OFFER_DECLINED",
            {"task_id": str(task.id), "offer_id": str(offer.id)},
        )
    await db.flush()
    return offer


@router.patch("/task-offers/{offer_id}/cancel", response_model=TaskAssignmentOfferOut)
async def cancel_task_offer(
    offer_id: uuid.UUID,
    current_user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    offer = await db.get(TaskAssignmentOffer, offer_id)
    if not offer:
        raise HTTPException(status_code=404, detail="Task offer not found")
    task = await db.get(ProjectTask, offer.task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    project = await require_project_owner(task.project_id, current_user, db)
    if offer.status != "OFFERED":
        raise HTTPException(status_code=409, detail="Task offer is no longer active")
    offer.status = "CANCELLED"
    offer.responded_at = datetime.utcnow()
    await record_activity(
        db,
        project.id,
        current_user.id,
        "TASK_OFFER_CANCELLED",
        {"task_id": str(task.id), "offer_id": str(offer.id)},
    )
    return offer


@router.post("/tasks/{task_id}/submissions", status_code=status.HTTP_201_CREATED, response_model=WorkSubmissionOut)
async def submit_task_work(
    task_id: uuid.UUID,
    data: WorkSubmissionCreate,
    current_user: User = Depends(require_role(UserRole.ENGINEER)),
    db: AsyncSession = Depends(get_db),
):
    task = await db.get(ProjectTask, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    if task.assigned_user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Only the assigned worker can submit work")
    project = await require_project_access(task.project_id, current_user, db)
    if task.status == "COMPLETED" or project.status in {"COMPLETED", "CANCELLED"}:
        raise HTTPException(409, "This work item is already closed")
    latest = await db.scalar(
        select(WorkSubmission)
        .where(WorkSubmission.task_id == task.id)
        .order_by(WorkSubmission.version.desc())
    )
    if latest and latest.status not in {"CHANGES_REQUESTED"}:
        raise HTTPException(
            status_code=409, detail="A submission is already awaiting review or approved"
        )
    submission = WorkSubmission(
        task_id=task.id,
        submitted_by_id=current_user.id,
        version=(latest.version + 1) if latest else 1,
        summary=data.summary,
        artifact_urls=data.artifact_urls,
    )
    db.add(submission)
    task.status = "REVIEW"
    await db.flush()
    await record_activity(
        db,
        project.id,
        current_user.id,
        "WORK_SUBMITTED",
        {
            "task_id": str(task.id),
            "submission_id": str(submission.id),
            "version": submission.version,
        },
    )
    company = await db.scalar(select(CompanyProfile).where(CompanyProfile.id == project.company_id))
    if company and company.user_id != current_user.id:
        await notify_user(
            db,
            company.user_id,
            "Work submitted",
            f"New work was submitted for {task.title}.",
            "work_submission",
        )
    return submission


@router.get("/tasks/{task_id}/submissions", response_model=list[WorkSubmissionOut])
async def list_task_submissions(
    task_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    task = await db.get(ProjectTask, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    await require_project_access(task.project_id, current_user, db)
    return (
        (
            await db.execute(
                select(WorkSubmission)
                .where(WorkSubmission.task_id == task.id)
                .order_by(WorkSubmission.version.desc())
            )
        )
        .scalars()
        .all()
    )


@router.patch("/submissions/{submission_id}/review", response_model=WorkSubmissionOut)
async def review_task_submission(
    submission_id: uuid.UUID,
    data: WorkSubmissionReview,
    current_user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    submission = await db.get(WorkSubmission, submission_id)
    if not submission:
        raise HTTPException(status_code=404, detail="Submission not found")
    task = await db.get(ProjectTask, submission.task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    project = await require_project_owner(task.project_id, current_user, db)
    from app.domains.projects.planning import task_for
    task = await task_for(task.id, current_user, db, write=True)
    await db.refresh(submission)
    if data.status not in {"APPROVED", "CHANGES_REQUESTED"}:
        raise HTTPException(
            status_code=422, detail="Review status must be APPROVED or CHANGES_REQUESTED"
        )
    if submission.status != "SUBMITTED":
        raise HTTPException(status_code=409, detail="Submission is no longer reviewable")
    if data.status == "APPROVED":
        await ensure_sub_items_complete(db, task.id)
        dependencies = (
            (await db.execute(select(TaskDependency).where(TaskDependency.task_id == task.id)))
            .scalars()
            .all()
        )
        prerequisite_ids = [dependency.depends_on_task_id for dependency in dependencies]
        if prerequisite_ids and await db.scalar(
            select(ProjectTask.id).where(
                ProjectTask.id.in_(prerequisite_ids), ProjectTask.status != "COMPLETED"
            )
        ):
            raise HTTPException(
                status_code=409, detail="Complete dependencies before approving this submission"
            )
        task.status = "COMPLETED"
        task.completed_at = datetime.utcnow()
    else:
        task.status = "IN_PROGRESS"
    task.version += 1
    if task.status != "COMPLETED":
        task.completed_at = None
    submission.status = data.status
    submission.review_note = data.review_note
    submission.reviewed_by_id = current_user.id
    submission.reviewed_at = datetime.utcnow()
    await db.flush()
    await record_activity(
        db,
        project.id,
        current_user.id,
        f"WORK_{data.status}",
        {"task_id": str(task.id), "submission_id": str(submission.id)},
    )
    if task.assigned_user_id and task.assigned_user_id != current_user.id:
        await notify_user(
            db,
            task.assigned_user_id,
            f"Work {data.status.lower().replace('_', ' ')}",
            f"Your submission for {task.title} was reviewed.",
            "work_review",
        )
    return submission


@router.post("/submissions/{submission_id}/ai-review", response_model=SubmissionReviewOut)
async def ai_review_submission(
    submission_id: uuid.UUID,
    current_user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    submission = await db.get(WorkSubmission, submission_id)
    if not submission:
        raise HTTPException(status_code=404, detail="Submission not found")
    task = await db.get(ProjectTask, submission.task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    project = await require_project_owner(task.project_id, current_user, db)

    agent = QualityEngineAgent()
    artifacts_str = (
        f"\nArtifacts: {', '.join(submission.artifact_urls)}" if submission.artifact_urls else ""
    )
    review = await agent.evaluate_submission(
        task_title=task.title,
        task_description=task.description or "",
        submission_content=f"{submission.summary}{artifacts_str}",
        requirements=task.required_skills or [],
    )

    submission.quality_score = float(review.get("overall_score", 0.0))
    submission.ai_feedback = review.get("summary")
    await db.flush()
    await record_activity(
        db,
        project.id,
        current_user.id,
        "AI_WORK_REVIEWED",
        {
            "task_id": str(task.id),
            "submission_id": str(submission.id),
            "quality_score": submission.quality_score,
            "verdict": review.get("verdict"),
            "grade": review.get("grade"),
        },
    )
    return {"submission": submission, "review": review}


@router.patch("/tasks/{task_id}", response_model=ProjectTaskOut)
async def update_task(
    task_id: uuid.UUID,
    data: TaskUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    from app.domains.projects.planning import task_for
    task = await task_for(task_id, current_user, db, write=True)
    project = await require_project_access(task.project_id, current_user, db)
    updates = data.model_dump(exclude_unset=True)
    expected_version = updates.pop("expected_version", None)
    if expected_version is not None and expected_version != task.version:
        raise HTTPException(
            status_code=409, detail="This work item was changed by someone else; reload and try again"
        )
    owner = acts_as_admin(current_user) or await _owns_project(db, current_user, project)
    if "assigned_user_id" in updates and not owner:
        raise HTTPException(403, "Only the client can change task assignment")
    if updates.get("status") and updates["status"] != task.status:
        latest_submission = await db.scalar(select(WorkSubmission).where(
            WorkSubmission.task_id == task.id
        ).order_by(WorkSubmission.version.desc()))
        if latest_submission is not None:
            raise HTTPException(409, "Use submission and review actions to change submitted work")
    if updates.get("assigned_user_id") is not None:
        assignee = await db.get(User, updates["assigned_user_id"])
        if assignee is None or not assignee.is_active or not await can_access(project, assignee, db):
            raise HTTPException(status_code=422, detail="Assignee must be a member of this project")
    if any(updates.get(key, True) is None for key in ("title", "status", "priority", "item_type", "labels")):
        raise HTTPException(422, "Required task fields cannot be null")
    if task.sprint_id and "sprint_id" in updates and updates["sprint_id"] != task.sprint_id:
        previous = await db.get(Sprint, task.sprint_id)
        if previous and previous.status == "COMPLETED":
            raise HTTPException(409, "Completed sprint scope is closed")
    if updates.get("sprint_id") is not None:
        await _open_sprint(db, updates["sprint_id"], project)
    if updates.get("status") and updates["status"] not in TASK_STATUSES:
        raise HTTPException(status_code=422, detail="Invalid task status")
    if updates.get("status") == "COMPLETED":
        await ensure_sub_items_complete(db, task.id)
        dependencies = (
            (await db.execute(select(TaskDependency).where(TaskDependency.task_id == task.id)))
            .scalars()
            .all()
        )
        prerequisite_ids = [dependency.depends_on_task_id for dependency in dependencies]
        if prerequisite_ids:
            incomplete = (
                (
                    await db.execute(
                        select(ProjectTask).where(
                            ProjectTask.id.in_(prerequisite_ids), ProjectTask.status != "COMPLETED"
                        )
                    )
                )
                .scalars()
                .all()
            )
            if incomplete:
                raise HTTPException(status_code=409, detail="Complete dependencies first")
    newly_assigned = "assigned_user_id" in updates and updates["assigned_user_id"] != task.assigned_user_id
    for key, value in updates.items():
        setattr(task, key, value)
    if "status" in updates:
        task.completed_at = datetime.now(UTC) if task.status == "COMPLETED" else None
    task.version += 1
    await record_activity(
        db, project.id, current_user.id, "TASK_UPDATED", {"task_id": str(task.id), **jsonable_encoder(updates)}
    )
    await _notify_watchers(
        db, task, current_user, "Work item updated", f"“{task.title}” changed: {', '.join(sorted(updates)) or 'details'}."
    )
    await _watch(db, task.id, current_user.id)
    if newly_assigned:
        await _tell_assignee(db, task, project, current_user)
    return task


async def _open_sprint(db: AsyncSession, sprint_id: uuid.UUID, project: Project) -> None:
    """Items may only join a sprint of their own project that has not finished."""
    sprint = await db.get(Sprint, sprint_id)
    if sprint is None or sprint.project_id != project.id:
        raise HTTPException(status_code=422, detail="Sprint must belong to this project")
    if sprint.status == "COMPLETED":
        raise HTTPException(status_code=409, detail="That sprint is already completed")


async def _watch(db: AsyncSession, task_id: uuid.UUID, user_id: uuid.UUID) -> None:
    """Make `user_id` a watcher (idempotent): people who create, update or comment watch the item."""
    exists = await db.scalar(
        select(TaskWatcher.id).where(TaskWatcher.task_id == task_id, TaskWatcher.user_id == user_id)
    )
    if exists is None:
        db.add(TaskWatcher(task_id=task_id, user_id=user_id))
        await db.flush()


async def _tell_assignee(db: AsyncSession, task: ProjectTask, project: Project, actor: User) -> None:
    """Someone given a work item by another member hears about it and follows it from then on."""
    if task.assigned_user_id is None or task.assigned_user_id == actor.id:
        return
    who = actor.full_name or "A teammate"
    await notify_user(db, task.assigned_user_id, "You have a new task", f"{who} gave you “{task.title}” on {project.title}.", "project",
        link=f"projects/{project.id}?item={task.id}",
    )
    await _watch(db, task.id, task.assigned_user_id)


async def _notify_watchers(db: AsyncSession, task: ProjectTask, actor: User, title: str, body: str) -> None:
    ids = (await db.execute(select(TaskWatcher.user_id).where(TaskWatcher.task_id == task.id))).scalars().all()
    for watcher_id in ids:
        if watcher_id != actor.id:
            await notify_user(db, watcher_id, title, body, "project", link=f"projects/{task.project_id}?item={task.id}")


async def _depends_on(db: AsyncSession, start: uuid.UUID, target: uuid.UUID) -> bool:
    """True when `start` already (transitively) depends on `target`."""
    seen: set[uuid.UUID] = set()
    frontier = [start]
    while frontier:
        rows = await db.execute(
            select(TaskDependency.depends_on_task_id).where(TaskDependency.task_id.in_(frontier))
        )
        nxt = []
        for dep in rows.scalars():
            if dep == target:
                return True
            if dep not in seen:
                seen.add(dep)
                nxt.append(dep)
        frontier = nxt
    return False


@router.post("/{project_id}/sprints", status_code=status.HTTP_201_CREATED, response_model=SprintOut)
async def create_sprint(
    project_id: uuid.UUID,
    data: SprintCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    project = await require_project_access(project_id, current_user, db)
    if data.starts_on and data.ends_on and data.ends_on <= data.starts_on:
        raise HTTPException(status_code=422, detail="A sprint must end after it starts")
    sprint = Sprint(project_id=project.id, name=data.name.strip(), goal=data.goal, starts_on=data.starts_on, ends_on=data.ends_on)
    db.add(sprint)
    await db.flush()
    await record_activity(db, project.id, current_user.id, "SPRINT_CREATED", {"sprint_id": str(sprint.id), "name": sprint.name})
    return sprint


@router.get("/{project_id}/sprints", response_model=list[SprintOut])
async def list_sprints(
    project_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await require_project_access(project_id, current_user, db)
    rows = await db.execute(
        select(Sprint).where(Sprint.project_id == project_id).order_by(Sprint.created_at, Sprint.id)
    )
    return rows.scalars().all()


async def _sprint_for(db: AsyncSession, sprint_id: uuid.UUID, user: User) -> tuple[Sprint, Project]:
    sprint = await db.get(Sprint, sprint_id)
    if sprint is None:
        raise HTTPException(status_code=404, detail="Sprint not found")
    project = await require_project_access(sprint.project_id, user, db)
    from app.domains.projects.planning import lock_project
    await lock_project(db, project.id)
    await db.refresh(sprint)
    return sprint, project


@router.post("/sprints/{sprint_id}/start", response_model=SprintOut)
async def start_sprint(
    sprint_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    sprint, project = await _sprint_for(db, sprint_id, current_user)
    if sprint.status != "PLANNED":
        raise HTTPException(status_code=409, detail="Only a planned sprint can start")
    active = await db.scalar(
        select(Sprint.id).where(Sprint.project_id == project.id, Sprint.status == "ACTIVE")
    )
    if active is not None:
        raise HTTPException(status_code=409, detail="Complete the active sprint first")
    sprint.status = "ACTIVE"
    sprint.starts_on = sprint.starts_on or datetime.now(UTC)
    await record_activity(db, project.id, current_user.id, "SPRINT_STARTED", {"sprint_id": str(sprint.id)})
    return sprint


@router.post("/sprints/{sprint_id}/complete", response_model=SprintCompletedOut)
async def complete_sprint(
    sprint_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Close the sprint; unfinished items go back to the backlog."""
    sprint, project = await _sprint_for(db, sprint_id, current_user)
    if sprint.status != "ACTIVE":
        raise HTTPException(status_code=409, detail="Only the active sprint can be completed")
    unfinished = (
        await db.execute(
            select(ProjectTask).where(ProjectTask.sprint_id == sprint.id, ProjectTask.status != "COMPLETED")
        )
    ).scalars().all()
    for task in unfinished:
        task.sprint_id = None
        task.version += 1
    sprint.status = "COMPLETED"
    sprint.completed_at = datetime.now(UTC)
    await record_activity(
        db, project.id, current_user.id, "SPRINT_COMPLETED",
        {"sprint_id": str(sprint.id), "returned_to_backlog": len(unfinished)},
    )
    return {"sprint": sprint, "returned_to_backlog": len(unfinished)}


@router.get("/tasks/{task_id}/watch", response_model=WatchOut)
async def watch_state(
    task_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Whether the signed-in member is notified about changes to this item."""
    task = await db.get(ProjectTask, task_id)
    if task is None:
        raise HTTPException(status_code=404, detail="Task not found")
    await require_project_access(task.project_id, current_user, db)
    found = await db.scalar(
        select(TaskWatcher.id).where(TaskWatcher.task_id == task.id, TaskWatcher.user_id == current_user.id)
    )
    return {"task_id": str(task.id), "watching": found is not None}


@router.post("/tasks/{task_id}/watch", status_code=status.HTTP_200_OK, response_model=WatchOut)
async def watch_task(
    task_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    task = await db.get(ProjectTask, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    await require_project_access(task.project_id, current_user, db)
    exists = await db.scalar(
        select(TaskWatcher).where(TaskWatcher.task_id == task.id, TaskWatcher.user_id == current_user.id)
    )
    if not exists:
        db.add(TaskWatcher(task_id=task.id, user_id=current_user.id))
        await db.flush()
    return {"task_id": str(task.id), "watching": True}


@router.delete("/tasks/{task_id}/watch", status_code=status.HTTP_200_OK, response_model=WatchOut)
async def unwatch_task(
    task_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    task = await db.get(ProjectTask, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    await require_project_access(task.project_id, current_user, db)
    row = await db.scalar(
        select(TaskWatcher).where(TaskWatcher.task_id == task.id, TaskWatcher.user_id == current_user.id)
    )
    if row:
        await db.delete(row)
    return {"task_id": str(task.id), "watching": False}


@router.post("/tasks/{task_id}/dependencies", status_code=status.HTTP_201_CREATED, response_model=TaskDependencyOut)
async def add_task_dependency(
    task_id: uuid.UUID,
    data: TaskDependencyCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    task = await db.get(ProjectTask, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    project = await require_project_access(task.project_id, current_user, db)
    if data.depends_on_task_id == task.id:
        raise HTTPException(status_code=422, detail="A task cannot depend on itself")
    prerequisite = await db.get(ProjectTask, data.depends_on_task_id)
    if not prerequisite or prerequisite.project_id != project.id:
        raise HTTPException(
            status_code=422, detail="Dependency must be another task in the same project"
        )
    existing = await db.scalar(
        select(TaskDependency).where(
            TaskDependency.task_id == task.id, TaskDependency.depends_on_task_id == prerequisite.id
        )
    )
    if existing:
        return existing
    if await _depends_on(db, prerequisite.id, task.id):
        raise HTTPException(status_code=409, detail="That dependency would create a cycle")
    dependency = TaskDependency(task_id=task.id, depends_on_task_id=prerequisite.id)
    db.add(dependency)
    await db.flush()
    await record_activity(
        db,
        project.id,
        current_user.id,
        "TASK_DEPENDENCY_ADDED",
        {"task_id": str(task.id), "depends_on_task_id": str(prerequisite.id)},
    )
    return dependency


@router.post("/tasks/{task_id}/comments", status_code=status.HTTP_201_CREATED, response_model=TaskCommentOut)
async def add_task_comment(
    task_id: uuid.UUID,
    data: CommentCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    task = await db.get(ProjectTask, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    project = await require_project_access(task.project_id, current_user, db)
    comment = TaskComment(task_id=task.id, author_id=current_user.id, content=data.content)
    db.add(comment)
    await db.flush()
    await record_activity(
        db, project.id, current_user.id, "TASK_COMMENTED", {"task_id": str(task.id)}
    )
    await _notify_watchers(
        db, task, current_user, "New comment", f"{current_user.full_name or 'Someone'} commented on “{task.title}”."
    )
    await _watch(db, task.id, current_user.id)
    return comment


@router.post("/{project_id}/plan", response_model=ProjectPlanOut)
async def generate_project_plan(
    project_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    project = await require_project_access(project_id, current_user, db)
    project.status = "PLANNING"
    response = await AIService().run(
        ai_prompts.PROJECT_PLAN,
        f"Project title: {project.title}\nDescription: {project.description}\nTechnologies: {project.technologies}\nTimeline: {project.timeline}",
    )
    plan = response.data
    if not plan:
        raise HTTPException(status_code=503, detail="AI provider is not configured")
    report = AIReport(
        project_id=project.id,
        user_id=current_user.id,
        report_type="PROJECT_PLAN",
        payload=plan,
        content=plan.get("summary"),
    )
    db.add(report)
    await record_activity(db, project.id, current_user.id, "AI_PLAN_GENERATED")
    return {"project": project, "plan": plan, "report": report}


@router.post("/{project_id}/approve-plan", response_model=ProjectOut)
async def approve_project_plan(
    project_id: uuid.UUID,
    current_user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    project = await require_project_owner(project_id, current_user, db)
    latest_plan = await db.scalar(
        select(AIReport)
        .where(AIReport.project_id == project.id, AIReport.report_type == "PROJECT_PLAN")
        .order_by(AIReport.created_at.desc())
    )
    if not latest_plan:
        raise HTTPException(status_code=409, detail="Generate a project plan before approving it")
    if project.status == "ACTIVE":
        return project

    plan = latest_plan.payload or {}
    milestones = (
        (await db.execute(select(Milestone).where(Milestone.project_id == project.id)))
        .scalars()
        .all()
    )
    tasks = (
        (await db.execute(select(ProjectTask).where(ProjectTask.project_id == project.id)))
        .scalars()
        .all()
    )
    if not milestones and not tasks:
        for item in plan.get("milestones", []):
            db.add(
                Milestone(
                    project_id=project.id,
                    title=item.get("title", "Milestone"),
                    description=item.get("description"),
                    position=item.get("position", 0),
                )
            )
        first = await next_number(db, project.id)
        for number, item in enumerate(plan.get("tasks", []), first):
            db.add(
                ProjectTask(
                    project_id=project.id,
                    title=item.get("title", "Task"),
                    description=item.get("description"),
                    milestone=item.get("milestone"),
                    required_skills=item.get("required_skills", []),
                    priority=item.get("priority", "MEDIUM"),
                    estimated_hours=item.get("estimated_hours"),
                    number=number,
                )
            )
    project.status = "ACTIVE"
    await record_activity(db, project.id, current_user.id, "PROJECT_PLAN_APPROVED")
    await db.flush()
    return project


@router.get("/{project_id}/ai-report", response_model=list[AIReportOut])
async def list_ai_reports(
    project_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await require_project_access(project_id, current_user, db)
    return (
        (
            await db.execute(
                select(AIReport)
                .where(AIReport.project_id == project_id)
                .order_by(AIReport.created_at.desc())
            )
        )
        .scalars()
        .all()
    )


async def create_ai_report(
    project: Project,
    current_user: User,
    db: AsyncSession,
    report_type: str,
    prompt: str,
    template: PromptTemplate,
) -> AIReport:
    response = await AIService().run(template, prompt)
    if not response.data:
        raise HTTPException(status_code=503, detail="AI provider is not configured")
    report = AIReport(
        project_id=project.id,
        user_id=current_user.id,
        report_type=report_type,
        payload=response.data,
        content=response.data.get("summary"),
    )
    db.add(report)
    await db.flush()
    await record_activity(db, project.id, current_user.id, f"AI_{report_type}_GENERATED")
    return report


@router.post("/{project_id}/ai/progress-summary", response_model=AIReportOut)
async def generate_progress_summary(
    project_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    project = await require_project_access(project_id, current_user, db)
    tasks = (
        (await db.execute(select(ProjectTask).where(ProjectTask.project_id == project.id)))
        .scalars()
        .all()
    )
    report = await create_ai_report(
        project,
        current_user,
        db,
        "PROGRESS_SUMMARY",
        f"Project: {project.title}\nTasks: {[{'title': t.title, 'status': t.status, 'deadline': str(t.deadline)} for t in tasks]}",
        ai_prompts.PROGRESS_SUMMARY,
    )
    return report


@router.post("/{project_id}/ai/risk-analysis", response_model=AIReportOut)
async def generate_risk_analysis(
    project_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    project = await require_project_access(project_id, current_user, db)
    tasks = (
        (await db.execute(select(ProjectTask).where(ProjectTask.project_id == project.id)))
        .scalars()
        .all()
    )
    report = await create_ai_report(
        project,
        current_user,
        db,
        "RISK_ANALYSIS",
        f"Project: {project.title}\nTasks: {[{'title': t.title, 'status': t.status, 'deadline': str(t.deadline)} for t in tasks]}",
        ai_prompts.RISK_ANALYSIS,
    )
    return report


@router.post("/{project_id}/ai/documentation", response_model=AIReportOut)
async def generate_documentation(
    project_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    project = await require_project_access(project_id, current_user, db)
    report = await create_ai_report(
        project,
        current_user,
        db,
        "DOCUMENTATION",
        f"Project: {project.title}\nDescription: {project.description}\nTechnologies: {project.technologies}",
        ai_prompts.DOCUMENTATION,
    )
    return report


@router.get("/{project_id}/activity", response_model=list[ProjectActivityOut])
async def list_project_activity(
    project_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=200),
):
    await require_project_access(project_id, current_user, db)
    return (
        (
            await db.execute(
                select(ProjectActivity)
                .where(ProjectActivity.project_id == project_id)
                .order_by(ProjectActivity.created_at.desc())
                .offset(skip)
                .limit(limit)
            )
        )
        .scalars()
        .all()
    )



async def ensure_sub_items_complete(db: AsyncSession, task_id: uuid.UUID) -> None:
    if await db.scalar(select(TaskSubItem.id).where(
        TaskSubItem.task_id == task_id, TaskSubItem.completed.is_(False)
    )):
        raise HTTPException(409, "Complete all sub-items first")


# Keep planning under the existing /projects mount; main.py needs no change.
from app.domains.projects.planning import router as planning_router  # noqa: E402

router.include_router(planning_router)

# The workspace bundle's response model uses models from the collaboration domains,
# which import this module; mount it last so those imports resolve.
from app.domains.projects.workspace import router as workspace_router  # noqa: E402

router.include_router(workspace_router)
