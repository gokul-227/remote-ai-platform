"""Interviews linked to applications (RAP-F-051).

A hiring role of the job's organisation schedules an interview from an application: a meeting with
`application_id`, the applicant and (optionally) teammates who also hold a hiring role. No connection
is needed, but a block between the organiser and the applicant (either way) refuses it. The applicant
gets a notification (and email, by their preferences) and sees it in Meetings and on the application;
everyone invited can download an .ics file (GET /meetings/{id}/ics). Rescheduling and cancelling use the
meeting routes (PATCH /meetings/{id}, POST /meetings/{id}/cancel) by the organiser.

    POST /applications/{application_id}/interviews     schedule
    GET  /applications/{application_id}/interviews     list (the organisation's hiring roles, the applicant)
"""

import secrets
import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator, model_validator
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.domains.applications.models import JobApplication
from app.domains.applications.pipeline import (
    STATUS_RANK,
    _org_application,
    _org_job,
    effective_stage,
    record_move,
    stages_for,
)
from app.domains.auth.dependencies import get_current_user, require_role
from app.domains.auth.models import User, UserRole
from app.domains.companies.access import role_in
from app.domains.companies.models import HIRING_ROLES, CompanyProfile
from app.domains.meetings.models import Meeting, MeetingParticipant
from app.domains.meetings.router import JITSI_BASE, _blocked_pair, meeting_summaries
from app.domains.meetings.schemas import MAX_DURATION, MeetingResponse

router = APIRouter(prefix="/applications", tags=["Applications"])

CLOSED = {"WITHDRAWN", "CANCELLED", "REJECTED"}


class InterviewIn(BaseModel):
    starts_at: datetime
    ends_at: datetime
    title: str | None = Field(default=None, max_length=255)
    agenda: str | None = Field(default=None, max_length=10_000)
    teammate_ids: list[uuid.UUID] = Field(default_factory=list, max_length=10)
    # Omit for a generated Jitsi Meet room.
    external_url: str | None = None

    @field_validator("starts_at", "ends_at")
    @classmethod
    def _aware(cls, v: datetime) -> datetime:
        if v.tzinfo is None:
            raise ValueError("include a timezone offset (times are stored in UTC)")
        return v.astimezone(UTC)

    @field_validator("external_url")
    @classmethod
    def _https(cls, v: str | None) -> str | None:
        from app.domains.deliverables.validation import validate_demo_url

        if v is None or not v.strip():
            return None
        url = validate_demo_url(v)
        if not url.lower().startswith("https://"):
            raise ValueError("meeting links must use https://")
        return url

    @model_validator(mode="after")
    def _window(self) -> "InterviewIn":
        if self.ends_at <= self.starts_at:
            raise ValueError("the interview must end after it starts")
        if self.ends_at - self.starts_at > MAX_DURATION:
            raise ValueError("interviews can last at most 8 hours")
        if self.starts_at < datetime.now(UTC):
            raise ValueError("choose a time in the future")
        self.teammate_ids = list(dict.fromkeys(self.teammate_ids))
        return self


@router.post("/{application_id}/interviews", response_model=MeetingResponse, status_code=201)
async def schedule_interview(
    application_id: uuid.UUID,
    data: InterviewIn,
    user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> MeetingResponse:
    from app.domains.network.router import notify

    application, job = await _org_application(db, user, application_id)
    if (application.status or "").upper() in CLOSED | {"INVITED"}:
        raise HTTPException(409, "You can schedule interviews only for open applications.")
    applicant = await db.get(User, application.user_id)
    blocked = await db.scalar(select(_blocked_pair(user.id, application.user_id)))
    if applicant is None or not applicant.is_active or blocked:
        raise HTTPException(422, "This candidate can't be invited to an interview.")
    company = await db.get(CompanyProfile, job.company_id) if job.company_id else None
    teammates: list[uuid.UUID] = []
    for uid in data.teammate_ids:
        if uid in {user.id, application.user_id}:
            continue
        mate = await db.get(User, uid)
        role = await role_in(db, company, uid) if company else None
        if mate is None or not mate.is_active or role not in HIRING_ROLES | {"owner"}:
            raise HTTPException(
                422, "Only active hiring members of your organisation can join as interviewers."
            )
        teammates.append(uid)
    meeting = Meeting(
        organizer_id=user.id,
        application_id=application.id,
        title=(data.title or f"Interview: {job.title}").strip()[:255],
        agenda=data.agenda,
        starts_at=data.starts_at,
        ends_at=data.ends_at,
        provider="EXTERNAL" if data.external_url else "JITSI",
        join_url=data.external_url or f"{JITSI_BASE}RemoteAI-{secrets.token_hex(18)}",
    )
    db.add(meeting)
    await db.flush()
    # The board follows the invitation: an applicant still before the interview step moves to it.
    keys = [s.key for s in stages_for(job)]
    current = effective_stage(application, job)
    if "interview" in keys and current in keys and keys.index(current) < keys.index("interview"):
        await record_move(db, application, job, "interview", user, "Interview scheduled")
        if STATUS_RANK.get("SHORTLISTED", 0) > STATUS_RANK.get((application.status or "").upper(), 0):
            application.status = "SHORTLISTED"
    when = f"{meeting.starts_at:%Y-%m-%d %H:%M} UTC"
    for uid in [application.user_id, *teammates]:
        db.add(MeetingParticipant(meeting_id=meeting.id, user_id=uid))
    await notify(
        db,
        application.user_id,
        "Interview invitation",
        f"{job.company_name or 'The organisation'} invited you to an interview for {job.title} on {when}.",
        "meeting",
        email_event_key=f"interview-invite:{meeting.id}",
        email_link="#meetings",
    )
    for uid in teammates:
        await notify(
            db,
            uid,
            "Interview scheduled",
            f"You are an interviewer for {job.title} on {when}.",
            "meeting",
        )
    await db.commit()
    return (await meeting_summaries(db, [meeting]))[0]


@router.get("/{application_id}/interviews", response_model=list[MeetingResponse])
async def list_interviews(
    application_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[MeetingResponse]:
    application = await db.get(JobApplication, application_id)
    if application is None:
        raise HTTPException(404, "Application not found")
    stmt = select(Meeting).where(Meeting.application_id == application.id)
    if application.user_id == user.id:
        # The applicant sees the interviews they are invited to.
        stmt = stmt.where(
            Meeting.id.in_(
                select(MeetingParticipant.meeting_id).where(MeetingParticipant.user_id == user.id)
            )
        )
    else:
        await _org_job(db, user, application.job_id)
    rows = (await db.scalars(stmt.order_by(Meeting.starts_at).limit(100))).all()
    return await meeting_summaries(db, list(rows))
