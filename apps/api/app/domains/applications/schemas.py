"""Response schemas for job applications (A-15: an explicit contract instead of serialised rows).

The fields are exactly what these endpoints returned before, so clients are unaffected; a column
added to `job_applications` later is no longer sent to anyone until it is added here on purpose.
"""

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict

from app.domains.jobs.schemas import JobPostResponse


class ApplicationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    user_id: uuid.UUID
    job_id: uuid.UUID
    status: str
    cover_note: str | None = None
    answers: list[dict[str, Any]] = []
    attachment_ids: list[str] = []
    invite_expires_at: datetime | None = None
    decline_reason: str | None = None
    revised_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class CompanyCandidateOut(BaseModel):
    """The applicant as the hiring organisation sees them (no email)."""

    id: uuid.UUID
    engineer_profile_id: uuid.UUID | None = None
    full_name: str | None = None
    headline: str | None = None
    primary_role: str | None = None
    skills: list[str] = []
    years_of_experience: int = 0
    location: str | None = None
    hourly_rate: float | None = None


class CompanyMatchOut(BaseModel):
    overall_score: float
    skill_score: float
    experience_score: float
    timezone_score: float
    availability_score: float
    reasoning: str
    matching_skills: list[str] = []
    missing_skills: list[str] = []


class CompanyApplicationOut(BaseModel):
    application: ApplicationOut
    job: JobPostResponse
    # RAP-F-050: the organisation's pipeline stage (the professional sees only application.status).
    stage: str | None = None
    candidate: CompanyCandidateOut
    match: CompanyMatchOut | None = None


class MyApplicationOut(BaseModel):
    """One of the member's own applications with the job it was sent to."""

    application: ApplicationOut
    job: JobPostResponse
    next_interview_at: datetime | None = None


class ApplicationAllowanceOut(BaseModel):
    enforced: bool
    free_weekly: int
    used_this_week: int
    free_remaining: int
    pack_credits: int
    unlimited: bool
    remaining: int | None = None
    upgrade_url: str


class AttachmentLinkOut(BaseModel):
    url: str
    name: str
    expires_in: int
