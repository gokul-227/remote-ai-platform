"""Response models for the projects API (A-15).

Generated from the SQLAlchemy columns, one model per table, so responses keep exactly the fields they
had when routes returned ORM rows (see `app.core.schemas.OrmOut`).
"""

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, SerializerFunctionWrapHandler, model_serializer

from app.core.schemas import OrmOut
from app.domains.network.schemas import MemberSummary


class ProjectOut(OrmOut):
    id: uuid.UUID | None = None
    company_id: uuid.UUID | None = None
    contract_id: uuid.UUID | None = None
    title: str | None = None
    key: str | None = None
    description: str | None = None
    status: str | None = None
    wip_limits: dict[str, int] | None = None
    technologies: Any | None = None
    timeline: str | None = None
    budget: float | None = None
    is_deleted: bool | None = None
    deleted_at: datetime | None = None
    created_at: datetime | None = None


class MilestoneOut(OrmOut):
    id: uuid.UUID | None = None
    project_id: uuid.UUID | None = None
    contract_milestone_id: uuid.UUID | None = None
    title: str | None = None
    description: str | None = None
    position: int | None = None
    status: str | None = None
    due_date: datetime | None = None
    amount: float | None = None


class TaskCommentOut(OrmOut):
    id: uuid.UUID | None = None
    task_id: uuid.UUID | None = None
    author_id: uuid.UUID | None = None
    content: str | None = None
    created_at: datetime | None = None


class TaskDependencyOut(OrmOut):
    id: uuid.UUID | None = None
    task_id: uuid.UUID | None = None
    depends_on_task_id: uuid.UUID | None = None
    created_at: datetime | None = None


class TaskAssignmentOfferOut(OrmOut):
    id: uuid.UUID | None = None
    task_id: uuid.UUID | None = None
    candidate_user_id: uuid.UUID | None = None
    offered_by_id: uuid.UUID | None = None
    status: str | None = None
    match_score: float | None = None
    matched_skills: Any | None = None
    created_at: datetime | None = None
    responded_at: datetime | None = None


class WorkSubmissionOut(OrmOut):
    id: uuid.UUID | None = None
    task_id: uuid.UUID | None = None
    submitted_by_id: uuid.UUID | None = None
    version: int | None = None
    status: str | None = None
    summary: str | None = None
    artifact_urls: Any | None = None
    review_note: str | None = None
    quality_score: float | None = None
    ai_feedback: str | None = None
    reviewed_by_id: uuid.UUID | None = None
    created_at: datetime | None = None
    reviewed_at: datetime | None = None


class WorkLedgerEntryOut(OrmOut):
    id: uuid.UUID | None = None
    project_id: uuid.UUID | None = None
    task_id: uuid.UUID | None = None
    worker_id: uuid.UUID | None = None
    submission_id: uuid.UUID | None = None
    duration_minutes: int | None = None
    description: str | None = None
    status: str | None = None
    voided_by_id: uuid.UUID | None = None
    void_reason: str | None = None
    created_at: datetime | None = None
    voided_at: datetime | None = None


class PaymentTransactionOut(OrmOut):
    id: uuid.UUID | None = None
    project_id: uuid.UUID | None = None
    task_id: uuid.UUID | None = None
    payer_id: uuid.UUID | None = None
    payee_id: uuid.UUID | None = None
    amount: float | None = None
    currency: str | None = None
    status: str | None = None
    provider: str | None = None
    provider_reference: str | None = None
    idempotency_key: str | None = None
    created_at: datetime | None = None
    released_at: datetime | None = None


class ProjectReviewOut(OrmOut):
    id: uuid.UUID | None = None
    project_id: uuid.UUID | None = None
    contract_id: uuid.UUID | None = None
    reviewer_id: uuid.UUID | None = None
    reviewee_id: uuid.UUID | None = None
    rating: int | None = None
    comment: str | None = None
    created_at: datetime | None = None
    # False: not linked to a signed contract or platform hire, so not in the trust score.
    counts_toward_trust: bool = False


class ProjectActivityOut(OrmOut):
    id: uuid.UUID | None = None
    project_id: uuid.UUID | None = None
    actor_id: uuid.UUID | None = None
    action: str | None = None
    payload: Any | None = None
    created_at: datetime | None = None


class SprintOut(OrmOut):
    id: uuid.UUID | None = None
    project_id: uuid.UUID | None = None
    name: str | None = None
    goal: str | None = None
    status: str | None = None
    starts_on: datetime | None = None
    ends_on: datetime | None = None
    completed_at: datetime | None = None
    created_at: datetime | None = None


class TaskSubItemOut(OrmOut):
    id: uuid.UUID | None = None
    task_id: uuid.UUID | None = None
    title: str | None = None
    completed: bool | None = None
    version: int | None = None


class ProjectTaskOut(OrmOut):
    deleted_at: datetime | None = None
    id: uuid.UUID | None = None
    project_id: uuid.UUID | None = None
    title: str | None = None
    description: str | None = None
    milestone: str | None = None
    required_skills: Any | None = None
    status: str | None = None
    assigned_user_id: uuid.UUID | None = None
    priority: str | None = None
    item_type: str | None = None
    labels: Any | None = None
    sprint_id: uuid.UUID | None = None
    version: int | None = None
    deadline: datetime | None = None
    estimated_hours: float | None = None
    story_points: int | None = None
    number: int | None = None
    completed_at: datetime | None = None
    created_at: datetime | None = None


class AIReportOut(OrmOut):
    id: uuid.UUID | None = None
    user_id: uuid.UUID | None = None
    job_id: uuid.UUID | None = None
    project_id: uuid.UUID | None = None
    report_type: str | None = None
    payload: Any | None = None
    content: str | None = None
    created_at: datetime | None = None


# ── Composite reads ──────────────────────────────────────────────────────────


class TaskOfferWithProjectOut(BaseModel):
    offer: TaskAssignmentOfferOut
    task: ProjectTaskOut
    project: ProjectOut


class MyTaskOfferOut(BaseModel):
    offer: TaskAssignmentOfferOut
    task: ProjectTaskOut
    project_id: str
    project_title: str


class MyAssignedTaskOut(BaseModel):
    task: ProjectTaskOut
    project_id: str
    project_title: str
    latest_submission: WorkSubmissionOut | None = None


class WorkPersonOut(BaseModel):
    """Public-safe details of the professional an offer or a piece of work belongs to."""

    id: uuid.UUID
    full_name: str | None = None
    avatar_url: str | None = None
    headline: str | None = None


class SentTaskOfferOut(MyTaskOfferOut):
    person: WorkPersonOut | None = None


class WorkToCheckOut(BaseModel):
    submission: WorkSubmissionOut
    task: ProjectTaskOut
    project_id: str
    project_title: str
    person: WorkPersonOut | None = None


class ClientWorkOut(BaseModel):
    """The client side of task work: offers sent out, and work handed in by others."""

    offers: list[SentTaskOfferOut]
    submissions: list[WorkToCheckOut]


class ReputationReviewOut(BaseModel):
    """Rating and comment are public; project and reviewer only for the person reviewed."""

    id: uuid.UUID
    reviewee_id: uuid.UUID
    rating: int
    comment: str | None = None
    created_at: datetime
    counts_toward_trust: bool = False
    project_id: uuid.UUID | None = None
    contract_id: uuid.UUID | None = None
    reviewer_id: uuid.UUID | None = None

    @model_serializer(mode="wrap")
    def _omit_private(self, handler: SerializerFunctionWrapHandler) -> dict[str, Any]:
        # Other members get no project or reviewer key at all, not a null one.
        data: dict[str, Any] = handler(self)
        for key in ("project_id", "contract_id", "reviewer_id"):
            if data.get(key) is None:
                data.pop(key, None)
        return data


class ReputationOut(BaseModel):
    user_id: uuid.UUID
    average_rating: float | None = None
    rating_count: int
    trust_score: float | None = None
    completion_rate: float | None = None
    factors: list[str]
    reviews: list[ReputationReviewOut]


class ProjectDetailOut(BaseModel):
    can_delete: bool = False
    project: ProjectOut
    milestones: list[MilestoneOut]
    tasks: list[ProjectTaskOut]
    dependencies: list[TaskDependencyOut]
    submissions: list[WorkSubmissionOut]
    comments: list[TaskCommentOut]
    people: dict[str, MemberSummary]
    member_ids: list[uuid.UUID]
    owner_id: uuid.UUID | None = None
    plan: dict[str, Any] | None = None


class LedgerOut(BaseModel):
    entries: list[WorkLedgerEntryOut]
    total_minutes: int
    by_worker_minutes: dict[str, int]


class SprintSnapshotOut(OrmOut):
    id: int | None = None
    sprint_id: uuid.UUID | None = None
    observed_at: datetime | None = None
    total_tasks: int | None = None
    remaining_tasks: int | None = None
    total_hours: float | None = None
    remaining_hours: float | None = None
    unestimated_tasks: int | None = None


class BurndownOut(BaseModel):
    sprint_id: uuid.UUID
    status: str
    points: list[SprintSnapshotOut]
    history_note: str


class ReleaseTaskOut(BaseModel):
    id: uuid.UUID
    title: str
    status: str


class ReleaseOut(BaseModel):
    id: uuid.UUID
    name: str
    notes: str
    target_date: datetime | None = None
    status: str
    version: int
    released_at: datetime | None = None
    tasks: list[ReleaseTaskOut]
    completed_tasks: int
    total_tasks: int


class ReleasesOut(BaseModel):
    can_manage: bool
    releases: list[ReleaseOut]


class DeletedOut(BaseModel):
    deleted: bool


class WatchOut(BaseModel):
    task_id: str
    watching: bool


class SprintCompletedOut(BaseModel):
    sprint: SprintOut
    returned_to_backlog: int


class SubmissionReviewOut(BaseModel):
    submission: WorkSubmissionOut
    review: dict[str, Any]  # the AI reviewer's structured verdict


class ProjectPlanOut(BaseModel):
    project: ProjectOut
    plan: dict[str, Any]
    report: AIReportOut
