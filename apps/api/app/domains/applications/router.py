import uuid
from datetime import UTC, datetime, timedelta
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import get_db
from app.domains.analytics.models import AnalyticsEvent
from app.domains.analytics.service import emit_analytics_event, emit_first_value
from app.domains.applications.models import JobApplication
from app.domains.applications.schemas import (
    ApplicationAllowanceOut,
    ApplicationOut,
    AttachmentLinkOut,
    CompanyApplicationOut,
    MyApplicationOut,
)
from app.domains.auth.dependencies import get_current_user, require_role
from app.domains.auth.models import User, UserRole
from app.domains.auth.staff_access import acts_as_admin, staff_bypass
from app.domains.billing.hiring import require_hiring
from app.domains.companies.access import resolve_company_for
from app.domains.companies.models import HIRING_ROLES, CompanyProfile
from app.domains.engineers.models import EngineerProfile
from app.domains.jobs.models import JobPost
from app.domains.matching.models import JobMatch
from app.domains.meetings.models import Meeting, MeetingParticipant
from app.domains.network.models import Conversation
from app.domains.network.router import _BLOCKED, _blocked_between, notify

router = APIRouter(prefix="/applications", tags=["Applications"])


class ScreeningAnswer(BaseModel):
    question_id: str = Field(min_length=1, max_length=20)
    answer: str = Field(max_length=2000)


class ApplicationCreate(BaseModel):
    cover_note: str | None = Field(default=None, max_length=10000)
    # Answers to the job's screening questions and up to 3 of the applicant's own files.
    answers: list[ScreeningAnswer] = Field(default_factory=list, max_length=5)
    attachment_ids: list[uuid.UUID] = Field(default_factory=list, max_length=3)


class ApplicationStatusUpdate(BaseModel):
    status: str


class InvitationResponse(BaseModel):
    accept: bool
    note: str | None = Field(None, max_length=2000)
    decline_reason: (
        Literal["NOT_INTERESTED", "NOT_AVAILABLE", "RATE_TOO_LOW", "NOT_A_FIT", "OTHER"] | None
    ) = None


class WithdrawIn(BaseModel):
    """Optional reason, shared with the organisation (used when turning down an offer)."""

    reason: (
        Literal["NOT_INTERESTED", "NOT_AVAILABLE", "RATE_TOO_LOW", "NOT_A_FIT", "OTHER"] | None
    ) = None


class ContactOut(BaseModel):
    conversation_id: uuid.UUID
    participant_id: uuid.UUID


# Once the organisation has acted on an application, the applicant may write to the hiring team.
CONTACTABLE_STATUSES = {"INVITED", "REVIEWING", "SHORTLISTED", "ACCEPTED"}


class ProposalRevision(BaseModel):
    cover_note: str = Field(min_length=1, max_length=5000)


INVITATION_TTL = timedelta(days=7)
# Open invitations one job may have at a time, so a posting can't mass-invite.
MAX_OPEN_INVITATIONS_PER_JOB = 50


def _invitation_expired(application: JobApplication) -> bool:
    expires = application.invite_expires_at
    if expires is None:
        return False
    if expires.tzinfo is None:
        expires = expires.replace(tzinfo=UTC)
    return expires < datetime.now(UTC)


APPLICATION_STATUSES = {
    "SUBMITTED",
    "REVIEWING",
    "SHORTLISTED",
    "REJECTED",
    "ACCEPTED",
    "WITHDRAWN",
    "INVITED",
    "APPLIED",
    # The organisation took the invitation back before an answer.
    "CANCELLED",
}
# Statuses an invitation may reopen. Someone who already applied keeps waiting for an answer.
REINVITABLE_STATUSES = {"REJECTED", "WITHDRAWN", "CANCELLED"}
ALLOWED_TRANSITIONS = {
    "SUBMITTED": {"REVIEWING", "WITHDRAWN"},
    "APPLIED": {"REVIEWING", "WITHDRAWN"},  # Legacy status retained for existing rows.
    "REVIEWING": {"SHORTLISTED", "REJECTED", "WITHDRAWN"},
    "SHORTLISTED": {"ACCEPTED", "REJECTED", "WITHDRAWN"},
    "INVITED": {"REVIEWING", "ACCEPTED", "REJECTED", "WITHDRAWN", "CANCELLED"},
    "ACCEPTED": set(),
    "CANCELLED": set(),
    "REJECTED": set(),
    "WITHDRAWN": set(),
}


@router.post("/external/{job_id}")
async def external_apply(
    job_id: uuid.UUID,
    answer: Literal["opened", "yes", "later", "no"] = "opened",
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    job = await db.get(JobPost, job_id)
    if not job or not job.external_url or job.is_deleted or not job.is_active or job.expired_at:
        raise HTTPException(status_code=404, detail="External job unavailable")
    # Serialize retries for this member. Stable event IDs make each milestone unique.
    await db.execute(select(User.id).where(User.id == current_user.id).with_for_update())
    key = f"{current_user.id}/{job_id}"
    event_id = uuid.uuid5(uuid.NAMESPACE_URL, f"outbound/{key}")
    event = await db.get(AnalyticsEvent, event_id)
    if event is None:
        if answer != "opened":
            raise HTTPException(status_code=409, detail="Open the application first")
        event = AnalyticsEvent(id=event_id, user_id=current_user.id, event_name="outbound_apply",
                               properties={"job_id": str(job_id), "status": "OPENED"})
        db.add(event)
    elif event.properties["status"] != "EXTERNAL_APPLIED":
        stage = {"yes": "EXTERNAL_APPLIED", "no": "DECLINED"}.get(answer, "OPENED")
        event.properties = {**event.properties, "status": stage}
        if answer == "yes":
            db.add(AnalyticsEvent(id=uuid.uuid5(uuid.NAMESPACE_URL, f"confirmed/{key}"),
                                  user_id=current_user.id, event_name="external_confirmed",
                                  properties={"job_id": str(job_id)}))
    await db.flush()
    return {"status": event.properties["status"]}


@router.get("/external")
async def external_tracker(
    current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> list[dict[str, str]]:
    events = (await db.scalars(
        select(AnalyticsEvent).where(
            AnalyticsEvent.user_id == current_user.id, AnalyticsEvent.event_name == "outbound_apply"
        ).order_by(AnalyticsEvent.created_at.desc()).limit(100)
    )).all()
    stages = {uuid.UUID(e.properties["job_id"]): e.properties["status"] for e in events}
    jobs = await db.scalars(select(JobPost).where(JobPost.id.in_(stages), ~JobPost.is_deleted, JobPost.is_active))
    return [{"id": str(j.id), "title": j.title, "company": j.company_name, "status": stages[j.id]} for j in jobs]


@router.get("/me", response_model=list[MyApplicationOut])
async def list_applications(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
):
    result = await db.execute(
        select(JobApplication, JobPost)
        .join(JobPost, JobPost.id == JobApplication.job_id)
        .where(JobApplication.user_id == current_user.id)
        .order_by(JobApplication.created_at.desc())
        .offset(skip)
        .limit(limit)
    )
    rows = result.all()
    if not rows:
        return []
    upcoming = await db.execute(
        select(Meeting.application_id, func.min(Meeting.starts_at))
        .join(MeetingParticipant, MeetingParticipant.meeting_id == Meeting.id)
        .where(
            Meeting.application_id.in_([application.id for application, _ in rows]),
            MeetingParticipant.user_id == current_user.id,
            Meeting.status == "SCHEDULED",
            Meeting.ends_at > datetime.now(UTC),
        )
        .group_by(Meeting.application_id)
    )
    times = dict(upcoming.all())
    return [
        {"application": application, "job": job, "next_interview_at": times.get(application.id)}
        for application, job in rows
    ]


@router.get("/me/allowance", response_model=ApplicationAllowanceOut)
async def my_application_allowance(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Free applications left this week (rolling 7 days), Apply pack credits and
    whether Premium removes the limit; drives the remaining-count indicator."""
    from app.domains.billing.applications import application_status

    return await application_status(db, current_user.id)


# Attachments: documents and images people send with an application.
ATTACHMENT_MIME_PREFIXES = ("application/pdf", "image/", "text/plain")
ATTACHMENT_MIME_EXACT = {
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
}
ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024


def _check_answer(q: dict[str, Any], text: str) -> str:
    """One answer, by the question's type (RAP-F-058). Returns the stored text."""
    kind = q.get("type") or "text"
    label = q.get("question", "this question")
    if kind == "choice":
        options = {str(o).lower(): str(o) for o in q.get("options") or []}
        if text.lower() not in options:
            raise HTTPException(status_code=422, detail=f"Choose one of the options for: {label}")
        return options[text.lower()]
    if kind == "yes_no":
        if text.lower() not in {"yes", "no"}:
            raise HTTPException(status_code=422, detail=f"Answer yes or no: {label}")
        return text.lower()
    if kind == "number":
        try:
            value = float(text.replace(",", "."))
        except ValueError:
            raise HTTPException(status_code=422, detail=f"Answer with a number: {label}") from None
        if value != value or value in (float("inf"), float("-inf")):  # NaN or infinite
            raise HTTPException(status_code=422, detail=f"Answer with a number: {label}")
        low, high = q.get("min_value"), q.get("max_value")
        if (low is not None and value < low) or (high is not None and value > high):
            raise HTTPException(status_code=422, detail=f"The number is out of range for: {label}")
        return text
    if kind == "file":
        try:
            return str(uuid.UUID(text))
        except ValueError:
            raise HTTPException(status_code=422, detail=f"Choose one of your files for: {label}") from None
    return text


def _validate_answers(
    questions: list[dict[str, Any]], answers: list[ScreeningAnswer]
) -> list[dict[str, str]]:
    """Answers must match the job's questions and their types; required ones can't be blank."""
    by_id = {str(q.get("id")): q for q in questions}
    given = {a.question_id: a.answer.strip() for a in answers}
    unknown = set(given) - set(by_id)
    if unknown:
        raise HTTPException(status_code=422, detail="Answer to an unknown screening question")
    missing = [
        q["question"] for qid, q in by_id.items() if q.get("required", True) and not given.get(qid)
    ]
    if missing:
        raise HTTPException(status_code=422, detail=f"Please answer: {missing[0]}")
    return [
        {"question_id": qid, "answer": _check_answer(by_id[qid], text)}
        for qid, text in given.items()
        if text
    ]


def _file_answers(questions: list[dict[str, Any]], answers: list[dict[str, str]]) -> list[uuid.UUID]:
    kinds = {str(q.get("id")): q.get("type") or "text" for q in questions}
    return [uuid.UUID(a["answer"]) for a in answers if kinds.get(a["question_id"]) == "file"]


async def _validate_attachments(
    db: AsyncSession, user_id: uuid.UUID, ids: list[uuid.UUID]
) -> list[str]:
    """Only the applicant's own, live files of an allowed type and size."""
    from app.domains.files.models import FileNode

    out: list[str] = []
    for fid in dict.fromkeys(ids):
        node = await db.get(FileNode, fid)
        if (
            node is None
            or node.owner_id != user_id
            or node.kind != "file"
            or node.trashed_at is not None
        ):
            raise HTTPException(status_code=422, detail="Attachment not found in your files")
        mime = (node.mime or "").lower()
        if not (mime in ATTACHMENT_MIME_EXACT or mime.startswith(ATTACHMENT_MIME_PREFIXES)):
            raise HTTPException(
                status_code=422, detail="Attach a PDF, image, text or Office document"
            )
        if (node.size or 0) > ATTACHMENT_MAX_BYTES:
            raise HTTPException(status_code=422, detail="Attachments can be at most 10 MB")
        out.append(str(node.id))
    return out


@router.post("/jobs/{job_id}", status_code=status.HTTP_201_CREATED, response_model=ApplicationOut)
async def apply_to_job(
    job_id: uuid.UUID,
    data: ApplicationCreate,
    current_user: User = Depends(require_role(UserRole.ENGINEER)),
    db: AsyncSession = Depends(get_db),
):
    job = await db.get(JobPost, job_id)
    if not job or job.is_deleted:
        raise HTTPException(status_code=404, detail="Job not found")
    # Only a posting an organisation owns here has someone to review the
    # application. Imported listings are applied to on the source site;
    # accepting one here would tell the applicant it was sent to no one.
    if job.company_id is None:
        raise HTTPException(
            status_code=409,
            detail="This listing is imported from another job board. Apply on the source site.",
        )
    from app.domains.billing.hiring import job_paused

    if not job.is_active or job.expired_at is not None or await job_paused(db, job):
        raise HTTPException(status_code=409, detail="This job is no longer accepting applications")
    existing = await db.scalar(
        select(JobApplication).where(
            JobApplication.user_id == current_user.id, JobApplication.job_id == job_id
        )
    )
    # Someone who withdrew may change their mind: the same record starts again from the beginning.
    again = existing is not None and existing.status == "WITHDRAWN"
    if existing and not again:
        raise HTTPException(status_code=409, detail="You already applied to this job")
    is_freelance = (job.job_type or "").lower() == "freelance"
    if settings.BILLING_ENABLED and is_freelance:
        # Proposals on freelance projects use proposal credits (a generous free
        # monthly allowance, then packs).
        from app.domains.billing.placements import spend_proposal

        if await spend_proposal(db, current_user.id) is None:
            raise HTTPException(
                status_code=402,
                detail="You've used this month's free proposals. They reset on the 1st, "
                "or you can add proposal credits in Settings > Billing.",
            )
    elif not is_freelance:
        # Job applications: 30 free per rolling 7 days, then Premium or an
        # Apply pack (402 with an upgrade link). app/domains/billing/applications.py
        from app.domains.billing.applications import spend_application

        await spend_application(db, current_user.id)
    answers = _validate_answers(job.screening_questions or [], data.answers)
    # Files given as answers are checked like attachments and shared the same way (RAP-F-058).
    files = _file_answers(job.screening_questions or [], answers)
    attachments = await _validate_attachments(db, current_user.id, [*data.attachment_ids, *files])
    content = {
        "status": "SUBMITTED",
        "cover_note": data.cover_note,
        "answers": answers,
        "attachment_ids": attachments,
    }
    if again and existing is not None:
        application = existing
        # Conditional, so a double click restarts it (and uses the allowance) once.
        restarted = await db.scalar(
            update(JobApplication)
            .where(JobApplication.id == existing.id, JobApplication.status == "WITHDRAWN")
            .values(
                **content,
                stage=None,
                invite_expires_at=None,
                decline_reason=None,
                revised_at=None,
                reminded_at=None,
                created_at=func.now(),
            )
            .returning(JobApplication.id)
            .execution_options(synchronize_session=False)
        )
        if restarted is None:
            raise HTTPException(status_code=409, detail="You already applied to this job")
        await db.refresh(application)
    else:
        application = JobApplication(user_id=current_user.id, job_id=job_id, **content)
        try:
            # A concurrent duplicate (double click, retry) loses on the unique constraint.
            async with db.begin_nested():
                db.add(application)
        except IntegrityError:
            raise HTTPException(status_code=409, detail="You already applied to this job") from None
        # Applicants received here (search filter "under 10 applicants"); atomic increment. Someone who
        # withdrew and came back is still one applicant.
        await db.execute(
            update(JobPost)
            .where(JobPost.id == job_id)
            .values(applicant_count=JobPost.applicant_count + 1, updated_at=JobPost.updated_at)
            .execution_options(synchronize_session=False)
        )
    await emit_analytics_event(
        db, "application_submitted", current_user.id, {"job_id": str(job_id)}
    )
    await emit_first_value(db, current_user.id, "application_submitted", current_user.created_at)
    # RAP-F-057: the organisation's "application received" email, when it wrote one.
    from app.domains.applications.status_emails import send_status_email

    await send_status_email(db, application, job, "received")
    # The organisation sees how the applicant fits straight away, not "not calculated yet".
    from app.domains.matching.service import MatchingService

    profile = await db.scalar(select(EngineerProfile).where(EngineerProfile.user_id == current_user.id))
    if profile is not None:
        await MatchingService(db).calculate_match(profile, job)
    await db.flush()
    await db.refresh(application)  # server-set columns (updated_at) are expired after a write
    return application


@router.patch("/{application_id}/withdraw", status_code=status.HTTP_200_OK, response_model=ApplicationOut)
async def withdraw_application(
    application_id: uuid.UUID,
    data: WithdrawIn | None = None,
    current_user: User = Depends(require_role(UserRole.ENGINEER)),
    db: AsyncSession = Depends(get_db),
):
    application = await db.get(JobApplication, application_id)
    if not application or application.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Application not found")
    # ACCEPTED: the applicant turns down the offer.
    if application.status not in {"SUBMITTED", "APPLIED", "REVIEWING", "SHORTLISTED", "INVITED", "ACCEPTED"}:
        raise HTTPException(status_code=409, detail="Application can no longer be withdrawn")
    was_offer = application.status == "ACCEPTED"
    application.status = "WITHDRAWN"
    if data and data.reason:
        application.decline_reason = data.reason
    job = await db.get(JobPost, application.job_id)
    company = await db.get(CompanyProfile, job.company_id) if job and job.company_id else None
    if company:
        title = job.title if job else "your job"
        await notify(
            db,
            company.user_id,
            "Offer turned down" if was_offer else "Application withdrawn",
            f"{current_user.full_name or 'An applicant'} "
            f"{'turned down your offer' if was_offer else 'withdrew their application'} for {title}.",
            "application_update",
        )
    await db.flush()
    await db.flush()
    await db.refresh(application)  # server-set columns (updated_at) are expired after a write
    return application


@router.post("/{application_id}/contact", response_model=ContactOut)
async def contact_hiring_team(
    application_id: uuid.UUID,
    current_user: User = Depends(require_role(UserRole.ENGINEER)),
    db: AsyncSession = Depends(get_db),
):
    """Open (or reopen) a conversation with the hiring team of one of your applications.

    Allowed once the organisation has acted on it: invited you, is reviewing, interviewing or made
    an offer. The counterpart is the organiser of the latest interview, else the organisation's owner.
    """
    application = await db.get(JobApplication, application_id)
    if not application or application.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Application not found")
    organizer = await db.scalar(
        select(Meeting.organizer_id)
        .where(Meeting.application_id == application.id)
        .order_by(Meeting.starts_at.desc())
        .limit(1)
    )
    if application.status not in CONTACTABLE_STATUSES and organizer is None:
        raise HTTPException(
            status_code=409,
            detail="You can message the hiring team once they start reviewing your application",
        )
    job = await db.get(JobPost, application.job_id)
    company = await db.get(CompanyProfile, job.company_id) if job and job.company_id else None
    other = organizer or (company.user_id if company else None)
    if other is None or other == current_user.id:
        raise HTTPException(status_code=404, detail="This job has no hiring team on the platform")
    if await _blocked_between(db, current_user.id, other):
        raise _BLOCKED
    first, second = sorted((current_user.id, other), key=str)
    conversation = await db.scalar(
        select(Conversation).where(
            Conversation.participant_one_id == first, Conversation.participant_two_id == second
        )
    )
    if conversation is None:
        conversation = Conversation(participant_one_id=first, participant_two_id=second)
        db.add(conversation)
        await db.flush()
    return {"conversation_id": conversation.id, "participant_id": other}


@router.get("/company", response_model=list[CompanyApplicationOut], responses={204: {"description": "No organisation for this account and role"}})
async def list_company_applications(
    current_user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
    job_id: uuid.UUID | None = Query(None, description="Only applications for this job"),
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    allow_missing: bool = False,
):
    """List applications for jobs owned by the current company, with each
    candidate's AI match for that job when one has been computed."""
    company = await resolve_company_for(db, current_user, HIRING_ROLES)
    if not company and not acts_as_admin(current_user):
        if allow_missing:
            return Response(status_code=status.HTTP_204_NO_CONTENT)
        raise HTTPException(status_code=404, detail="Create your organisation profile first")
    await require_hiring(db, current_user, company)
    query = select(JobApplication, JobPost, User, EngineerProfile, JobMatch).join(
        JobPost, JobPost.id == JobApplication.job_id
    )
    if company:
        query = query.where(JobPost.company_id == company.id)
    if job_id:
        query = query.where(JobPost.id == job_id)
    result = await db.execute(
        query.join(User, User.id == JobApplication.user_id)
        .outerjoin(EngineerProfile, EngineerProfile.user_id == User.id)
        .outerjoin(
            JobMatch,
            (JobMatch.engineer_id == EngineerProfile.id) & (JobMatch.job_id == JobPost.id),
        )
        .order_by(JobApplication.created_at.desc())
        .offset(skip)
        .limit(limit)
    )
    return [
        company_application_row(application, job, user, profile, match)
        for application, job, user, profile, match in result.all()
    ]


@router.post("/jobs/{job_id}/invite/{engineer_id}", status_code=status.HTTP_201_CREATED, response_model=ApplicationOut)
async def invite_engineer(
    job_id: uuid.UUID,
    engineer_id: uuid.UUID,
    current_user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    """Invite a freelancer to a company-owned job using the application workflow."""
    stmt = select(JobPost).where(JobPost.id == job_id)
    if not acts_as_admin(current_user):
        company = await resolve_company_for(db, current_user, HIRING_ROLES)
        if not company:
            raise HTTPException(status_code=404, detail="Company profile not found")
        await require_hiring(db, current_user, company)
        stmt = stmt.where(JobPost.company_id == company.id)
    job = await db.scalar(stmt)
    if not job:
        raise HTTPException(status_code=404, detail="Company job not found")
    if not job.is_active or job.expired_at is not None:
        raise HTTPException(status_code=409, detail="This job is closed; reopen it before inviting")
    engineer_profile = await db.get(EngineerProfile, engineer_id)
    target_user_id = engineer_profile.user_id if engineer_profile else engineer_id
    target_user = await db.get(User, target_user_id)
    if not target_user or not target_user.is_active:
        raise HTTPException(status_code=404, detail="Professional not found")
    from app.domains.network.router import _blocked_between

    if await _blocked_between(db, current_user.id, target_user_id):
        raise HTTPException(status_code=403, detail="You can't invite this person")
    existing = await db.scalar(
        select(JobApplication).where(
            JobApplication.user_id == target_user_id, JobApplication.job_id == job_id
        )
    )
    reopenable = (
        existing is not None and existing.status == "INVITED" and _invitation_expired(existing)
    )
    if existing and existing.status not in REINVITABLE_STATUSES and not reopenable:
        # Already applied, under review, shortlisted, accepted or invited — don't
        # silently reset the candidate's progress back to INVITED.
        await db.flush()
        await db.refresh(existing)  # server-set columns (updated_at) are expired after a write
        return existing
    open_invites = await db.scalar(
        select(func.count())
        .select_from(JobApplication)
        .where(
            JobApplication.job_id == job_id,
            JobApplication.status == "INVITED",
            JobApplication.invite_expires_at > datetime.now(UTC),
        )
    )
    if (open_invites or 0) >= MAX_OPEN_INVITATIONS_PER_JOB:
        raise HTTPException(
            status_code=429,
            detail="This job has too many open invitations; wait for answers or cancel some",
        )
    expires = datetime.now(UTC) + INVITATION_TTL
    if existing:
        existing.status = "INVITED"
        existing.invite_expires_at = expires
        existing.decline_reason = None
        application = existing
    else:
        application = JobApplication(
            user_id=target_user_id, job_id=job_id, status="INVITED", invite_expires_at=expires
        )
        db.add(application)
    await db.flush()
    await notify(
        db,
        target_user_id,
        "You're invited to apply",
        f"{job.company_name or 'A company'} invited you to apply for {job.title}.",
        "application_invite",
        # Each invitation is its own email; re-invites of the same application
        # are separate events (MAIL-01).
        email_event_key=f"application-invite:{application.id}:{uuid.uuid4()}",
        email_link="#applications",
    )
    await db.flush()
    await db.flush()
    await db.refresh(application)  # server-set columns (updated_at) are expired after a write
    return application


@router.patch("/{application_id}/respond", response_model=ApplicationOut)
async def respond_to_invitation(
    application_id: uuid.UUID,
    data: InvitationResponse,
    current_user: User = Depends(require_role(UserRole.ENGINEER)),
    db: AsyncSession = Depends(get_db),
):
    """Engineer accepts (moves into the company's review) or declines an invitation."""
    application = await db.get(JobApplication, application_id)
    if not application or application.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Application not found")
    if application.status != "INVITED":
        raise HTTPException(status_code=409, detail="Only open invitations can be answered")
    if _invitation_expired(application):
        raise HTTPException(status_code=409, detail="This invitation has expired")
    job_now = await db.get(JobPost, application.job_id)
    if data.accept and (job_now is None or not job_now.is_active or job_now.expired_at is not None):
        raise HTTPException(status_code=409, detail="This job is no longer accepting applications")
    application.status = "REVIEWING" if data.accept else "WITHDRAWN"
    if not data.accept:
        application.decline_reason = data.decline_reason or "OTHER"
    if data.accept and data.note:
        application.cover_note = data.note
    job = await db.get(JobPost, application.job_id)
    company = await db.get(CompanyProfile, job.company_id) if job and job.company_id else None
    if company:
        await notify(
            db,
            company.user_id,
            "Invitation accepted" if data.accept else "Invitation declined",
            f"{current_user.full_name} {'accepted' if data.accept else 'declined'} your invitation"
            f" for {job.title if job else 'your job'}.",
            "application_update",
        )
    await db.flush()
    await db.flush()
    await db.refresh(application)  # server-set columns (updated_at) are expired after a write
    return application


@router.patch("/{application_id}/proposal", response_model=ApplicationOut)
async def revise_proposal(
    application_id: uuid.UUID,
    data: ProposalRevision,
    current_user: User = Depends(require_role(UserRole.ENGINEER)),
    db: AsyncSession = Depends(get_db),
):
    """Revise the cover note while the organisation hasn't started reviewing it yet."""
    application = await db.get(JobApplication, application_id)
    if not application or application.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Application not found")
    if application.status not in {"SUBMITTED", "APPLIED"}:
        raise HTTPException(
            status_code=409,
            detail="This proposal is already under review; withdraw it to change it",
        )
    application.cover_note = data.cover_note
    application.revised_at = datetime.now(UTC)
    await db.flush()
    await db.flush()
    await db.refresh(application)  # server-set columns (updated_at) are expired after a write
    return application


@router.post("/{application_id}/cancel-invitation", response_model=ApplicationOut)
async def cancel_invitation(
    application_id: uuid.UUID,
    current_user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    """The organisation takes back an invitation that hasn't been answered."""
    application = await db.get(JobApplication, application_id)
    job = await db.get(JobPost, application.job_id) if application else None
    if not application or not job:
        raise HTTPException(status_code=404, detail="Application not found")
    if not acts_as_admin(current_user):
        company = await db.scalar(
            select(CompanyProfile).where(CompanyProfile.user_id == current_user.id)
        )
        if not company or job.company_id != company.id:
            raise HTTPException(status_code=404, detail="Application not found")
    if application.status != "INVITED":
        raise HTTPException(
            status_code=409, detail="Only an unanswered invitation can be cancelled"
        )
    application.status = "CANCELLED"
    await notify(
        db,
        application.user_id,
        "Invitation withdrawn",
        f"{job.company_name or 'The organisation'} withdrew its invitation for {job.title}.",
        "application_update",
    )
    await db.flush()
    await db.flush()
    await db.refresh(application)  # server-set columns (updated_at) are expired after a write
    return application


@router.patch("/{application_id}/status", response_model=ApplicationOut)
async def update_application_status(
    application_id: uuid.UUID,
    status_update: ApplicationStatusUpdate,
    current_user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    next_status = status_update.status.upper()
    if next_status not in APPLICATION_STATUSES:
        raise HTTPException(
            status_code=422, detail=f"Unsupported application status: {next_status}"
        )
    application = await db.get(JobApplication, application_id)
    if not application:
        raise HTTPException(status_code=404, detail="Application not found")
    company = await resolve_company_for(db, current_user, HIRING_ROLES)
    job = await db.get(JobPost, application.job_id)
    if not acts_as_admin(current_user) and (
        not company or not job or job.company_id != company.id
    ):
        raise HTTPException(status_code=403, detail="Application is not for your company")
    await require_hiring(db, current_user, company)
    current_status = application.status.upper()
    if next_status != current_status and next_status not in ALLOWED_TRANSITIONS.get(
        current_status, set()
    ):
        raise HTTPException(
            status_code=409,
            detail=f"Cannot move application from {current_status} to {next_status}",
        )
    if job is not None and next_status != current_status:
        # RAP-F-050: keep the pipeline and its history in step with a status change.
        from app.domains.applications.pipeline import STAGE_OF_STATUS, record_move, stages_for

        target = STAGE_OF_STATUS.get(next_status)
        keys = [s.key for s in stages_for(job)]
        if target is not None:
            if target not in keys:
                target = keys[1] if next_status == "REVIEWING" else keys[min(2, len(keys) - 3)]
            await record_move(db, application, job, target, current_user)
    application.status = next_status
    from app.domains.applications.status_emails import event_for_status, send_status_email

    # RAP-F-057: the organisation's own text, when it wrote one, replaces the generic notification.
    event = event_for_status(next_status) if next_status != current_status else None
    sent = await send_status_email(db, application, job, event) if event and job else False
    if not sent:
        await notify(
            db,
            application.user_id,
            "Application updated",
            f"Your application{f' for {job.title}' if job else ''} is now {next_status.lower()}.",
            "application_update",
            # Email only for a real change, not a repeated PATCH (MAIL-01).
            email_event_key=(
                f"application-status:{application.id}:{next_status}:{uuid.uuid4()}"
                if next_status != current_status
                else None
            ),
            email_link="#applications",
        )
    await db.flush()
    await db.flush()
    await db.refresh(application)  # server-set columns (updated_at) are expired after a write
    return application


@router.get("/{application_id}/attachments/{file_id}", response_model=AttachmentLinkOut)
async def download_application_attachment(
    application_id: uuid.UUID,
    file_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """A short-lived download link for a file attached to an application. Only
    the applicant and the organisation that owns the job may open it."""
    from app.core.storage import generate_presigned_url
    from app.domains.files.models import FileNode

    application = await db.get(JobApplication, application_id)
    if application is None or str(file_id) not in (application.attachment_ids or []):
        raise HTTPException(status_code=404, detail="Attachment not found")
    if application.user_id != current_user.id and not await staff_bypass(
        db, current_user, "application_attachment", file_id
    ):
        job = await db.get(JobPost, application.job_id)
        company = await resolve_company_for(db, current_user, HIRING_ROLES)
        if job is None or company is None or job.company_id != company.id:
            raise HTTPException(status_code=404, detail="Attachment not found")
    node = await db.get(FileNode, file_id)
    if node is None or node.kind != "file" or not node.object_key or node.trashed_at is not None:
        raise HTTPException(status_code=404, detail="Attachment no longer available")
    url = generate_presigned_url(settings.FILES_BUCKET, node.object_key, expires_hours=0.25)
    if not url:
        raise HTTPException(status_code=503, detail="Storage is unavailable")
    return {"url": url, "name": node.name, "expires_in": 900}


def company_application_row(
    application: JobApplication,
    job: JobPost,
    user: User,
    profile: EngineerProfile | None,
    match: JobMatch | None,
) -> dict[str, Any]:
    """One application as the hiring organisation sees it (the list and the comparison, RAP-F-053)."""
    from app.domains.applications.pipeline import effective_stage

    return {
        "application": application,
        "job": job,
        "stage": effective_stage(application, job),
        "candidate": {
            "id": str(user.id),
            "engineer_profile_id": str(profile.id) if profile else None,
            "full_name": user.full_name,
            "headline": profile.headline if profile else None,
            "primary_role": profile.primary_role if profile else None,
            "skills": profile.skills if profile else [],
            "years_of_experience": profile.years_of_experience if profile else 0,
            "location": profile.location if profile else None,
            "hourly_rate": profile.hourly_rate if profile else None,
        },
        "match": (
            {
                "overall_score": match.overall_score,
                "skill_score": match.skill_score,
                "experience_score": match.experience_score,
                "timezone_score": match.timezone_score,
                "availability_score": match.availability_score,
                "reasoning": match.reasoning,
                "matching_skills": match.matching_skills,
                "missing_skills": match.missing_skills,
            }
            if match
            else None
        ),
    }
