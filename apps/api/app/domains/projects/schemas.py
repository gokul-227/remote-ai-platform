"""Response models for the projects API (A-15).

Generated from the SQLAlchemy columns, one model per table, so responses keep exactly the fields they
had when routes returned ORM rows. `OrmOut` reads only attributes already loaded on the row (as
FastAPI's encoder did), never triggering a lazy load after commit; fields the database fills in later
(e.g. `updated_at` right after an update) are null rather than an error.
"""

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, model_validator
from sqlalchemy import inspect as sa_inspect


class OrmOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    @model_validator(mode="before")
    @classmethod
    def _loaded_only(cls, data: Any) -> Any:
        state = sa_inspect(data, raiseerr=False)
        if state is None or not hasattr(state, "dict"):
            return data
        return {k: v for k, v in state.dict.items() if not k.startswith("_sa")}


class ProjectOut(OrmOut):
    id: uuid.UUID | None = None
    company_id: uuid.UUID | None = None
    contract_id: uuid.UUID | None = None
    title: str | None = None
    description: str | None = None
    status: str | None = None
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
    reviewer_id: uuid.UUID | None = None
    reviewee_id: uuid.UUID | None = None
    rating: int | None = None
    comment: str | None = None
    created_at: datetime | None = None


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
