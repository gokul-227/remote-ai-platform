"""Hiring pipeline stages with history (RAP-F-050).

Each job has stages (the default, or its own list): `applied` first, then the organisation's working
stages, then `hired` and `rejected`. Every move is recorded (`application_stage_events`). The
professional keeps seeing only the coarse status, which moves forward and never back:

    applied              -> SUBMITTED (unchanged)
    first working stage  -> REVIEWING        ("In review")
    later working stages -> SHORTLISTED      ("Interviewing")
    hired                -> ACCEPTED
    rejected             -> REJECTED

Only hiring roles of the job's organisation may move or read the pipeline. Withdrawn, cancelled and
still-invited applications cannot be moved; hired and rejected are final, as before.

    GET  /applications/jobs/{job_id}/pipeline       stages and the applications in each
    PUT  /applications/jobs/{job_id}/stages         set this job's working stages
    PATCH /applications/{application_id}/stage      move one application
    GET  /applications/{application_id}/stage-history
"""

import re
import uuid
from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.domains.applications.models import ApplicationStageEvent, JobApplication
from app.domains.auth.dependencies import require_role
from app.domains.auth.models import User, UserRole
from app.domains.auth.staff_access import acts_as_admin
from app.domains.billing.hiring import require_hiring
from app.domains.companies.access import resolve_company_for
from app.domains.companies.models import HIRING_ROLES
from app.domains.jobs.models import JobPost

router = APIRouter(prefix="/applications", tags=["Applications"])

FIRST, HIRED, REJECTED = "applied", "hired", "rejected"
DEFAULT_WORKING = [("screen", "Screening"), ("interview", "Interview"), ("offer", "Offer")]
FIXED_LABELS = {FIRST: "Applied", HIRED: "Hired", REJECTED: "Rejected"}
STAGE_OF_STATUS = {
    "SUBMITTED": FIRST,
    "APPLIED": FIRST,
    "INVITED": FIRST,
    "REVIEWING": "screen",
    "SHORTLISTED": "interview",
    "ACCEPTED": HIRED,
    "REJECTED": REJECTED,
}
STATUS_RANK = {"SUBMITTED": 0, "APPLIED": 0, "REVIEWING": 1, "SHORTLISTED": 2}
UNMOVABLE = {
    "WITHDRAWN": "withdrew",
    "CANCELLED": "was cancelled",
    "INVITED": "is an open invitation",
}
_KEY = re.compile(r"^[a-z][a-z0-9_]{0,23}$")


class Stage(BaseModel):
    key: str
    label: str


class StageIn(BaseModel):
    key: str = Field(pattern=_KEY.pattern)
    label: str = Field(min_length=1, max_length=40)


class StagesIn(BaseModel):
    working: list[StageIn] = Field(min_length=1, max_length=8)


class MoveIn(BaseModel):
    stage: str = Field(max_length=24)
    note: str | None = Field(default=None, max_length=2000)


class StageEventOut(BaseModel):
    id: uuid.UUID
    from_stage: str | None
    to_stage: str
    note: str | None
    actor_name: str | None = None
    created_at: datetime


class PipelineCard(BaseModel):
    application_id: uuid.UUID
    user_id: uuid.UUID
    full_name: str | None
    status: str
    stage: str
    created_at: datetime


class PipelineOut(BaseModel):
    job_id: uuid.UUID
    stages: list[Stage]
    cards: list[PipelineCard]
    closed: list[PipelineCard]  # withdrawn or cancelled: not in any stage


class MovedOut(BaseModel):
    application_id: uuid.UUID
    stage: str
    status: str


def stages_for(job: JobPost) -> list[Stage]:
    working = [
        (s["key"], s["label"])
        for s in (job.stages or [])
        if isinstance(s, dict) and s.get("key") and s.get("label")
    ] or DEFAULT_WORKING
    return [
        Stage(key=FIRST, label=FIXED_LABELS[FIRST]),
        *(Stage(key=k, label=v) for k, v in working),
        Stage(key=HIRED, label=FIXED_LABELS[HIRED]),
        Stage(key=REJECTED, label=FIXED_LABELS[REJECTED]),
    ]


def effective_stage(application: JobApplication, job: JobPost) -> str | None:
    """The application's stage on this job's pipeline; None when it is withdrawn or cancelled."""
    keys = [s.key for s in stages_for(job)]
    if application.stage in keys:
        return application.stage
    status = (application.status or "").upper()
    mapped = STAGE_OF_STATUS.get(status)
    if mapped is None:
        return None
    if mapped in keys:
        return mapped
    working = keys[1:-2]  # a custom pipeline without the default keys: by position
    return working[0 if status == "REVIEWING" else min(1, len(working) - 1)]


def coarse_status(stage: str, job: JobPost) -> str | None:
    keys = [s.key for s in stages_for(job)]
    if stage == HIRED:
        return "ACCEPTED"
    if stage == REJECTED:
        return "REJECTED"
    if stage == FIRST:
        return None
    return "REVIEWING" if keys.index(stage) == 1 else "SHORTLISTED"


async def record_move(
    db: AsyncSession,
    application: JobApplication,
    job: JobPost,
    to_stage: str,
    actor: User,
    note: str | None = None,
) -> bool:
    """Set the stage and record the move; False when it is already there."""
    current = effective_stage(application, job)
    if current == to_stage and application.stage == to_stage:
        return False
    application.stage = to_stage
    db.add(
        ApplicationStageEvent(
            application_id=application.id,
            actor_id=actor.id,
            from_stage=current,
            to_stage=to_stage,
            note=note,
            created_at=datetime.now(UTC),
        )
    )
    return True


async def _org_job(db: AsyncSession, user: User, job_id: uuid.UUID) -> JobPost:
    job = await db.get(JobPost, job_id)
    if job is None or job.is_deleted:
        raise HTTPException(404, "Job not found")
    if acts_as_admin(user):
        return job
    company = await resolve_company_for(db, user, HIRING_ROLES)
    if company is None or job.company_id != company.id:
        raise HTTPException(403, "This job is not your organisation's")
    await require_hiring(db, user, company)
    return job


async def _org_application(
    db: AsyncSession, user: User, application_id: uuid.UUID
) -> tuple[JobApplication, JobPost]:
    application = await db.get(JobApplication, application_id, with_for_update=True)
    if application is None:
        raise HTTPException(404, "Application not found")
    return application, await _org_job(db, user, application.job_id)


@router.get("/jobs/{job_id}/pipeline", response_model=PipelineOut)
async def pipeline(
    job_id: uuid.UUID,
    user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> PipelineOut:
    job = await _org_job(db, user, job_id)
    rows = (
        await db.execute(
            select(JobApplication, User.full_name)
            .join(User, User.id == JobApplication.user_id)
            .where(JobApplication.job_id == job.id)
            .order_by(JobApplication.created_at)
            .limit(1000)
        )
    ).all()
    cards: list[PipelineCard] = []
    closed: list[PipelineCard] = []
    for application, name in rows:
        stage = effective_stage(application, job)
        card = PipelineCard(
            application_id=application.id,
            user_id=application.user_id,
            full_name=name,
            status=application.status,
            stage=stage or "closed",
            created_at=application.created_at,
        )
        (cards if stage else closed).append(card)
    return PipelineOut(job_id=job.id, stages=stages_for(job), cards=cards, closed=closed)


@router.put("/jobs/{job_id}/stages", response_model=list[Stage])
async def set_stages(
    job_id: uuid.UUID,
    data: StagesIn,
    user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> list[Stage]:
    """Set the working stages between Applied and Hired/Rejected. A stage that still holds
    applications cannot be removed: move them first."""
    job = await _org_job(db, user, job_id)
    keys = [s.key for s in data.working]
    if len(set(keys)) != len(keys) or set(keys) & set(FIXED_LABELS):
        raise HTTPException(
            422, "Stage keys must be unique and cannot be applied, hired or rejected"
        )
    rows = (await db.scalars(select(JobApplication).where(JobApplication.job_id == job.id))).all()
    in_use = {st for a in rows if (st := effective_stage(a, job))} - {FIRST, HIRED, REJECTED}
    missing = sorted(in_use - set(keys))
    if missing:
        raise HTTPException(
            409, f"Move the applications out of {', '.join(missing)} before removing that stage."
        )
    # Pin every application to its current stage so the new list cannot re-map it.
    for a in rows:
        stage = effective_stage(a, job)
        if stage and a.stage != stage:
            a.stage = stage
    job.stages = [{"key": s.key, "label": s.label.strip()} for s in data.working]
    await db.commit()
    return stages_for(job)


@router.patch("/{application_id}/stage", response_model=MovedOut)
async def move(
    application_id: uuid.UUID,
    data: MoveIn,
    user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> MovedOut:
    from app.domains.network.router import notify

    application, job = await _org_application(db, user, application_id)
    status = (application.status or "").upper()
    if status in UNMOVABLE:
        raise HTTPException(409, f"This application {UNMOVABLE[status]}; it cannot be moved.")
    if status in {"ACCEPTED", "REJECTED"}:
        raise HTTPException(409, "This application is already decided.")
    if data.stage not in {s.key for s in stages_for(job)}:
        raise HTTPException(422, "Unknown stage for this job")
    moved = await record_move(db, application, job, data.stage, user, data.note)
    new_status = coarse_status(data.stage, job)
    forward = new_status is not None and (
        new_status in {"ACCEPTED", "REJECTED"}
        or STATUS_RANK.get(new_status, 0) > STATUS_RANK.get(status, 0)
    )
    if moved and forward and new_status:
        application.status = new_status
        from app.domains.applications.status_emails import event_for_status, send_status_email

        event = event_for_status(new_status)
        if event and await send_status_email(db, application, job, event):
            await db.commit()  # the organisation's own text replaced the generic one (RAP-F-057)
            return MovedOut(application_id=application.id, stage=data.stage, status=application.status)
        await notify(
            db,
            application.user_id,
            "Application updated",
            f"Your application for {job.title} is now {new_status.lower()}.",
            "application_update",
            email_event_key=f"application-status:{application.id}:{new_status}:{uuid.uuid4()}",
            email_link="#applications",
        )
    await db.commit()
    return MovedOut(application_id=application.id, stage=data.stage, status=application.status)


@router.get("/{application_id}/stage-history", response_model=list[StageEventOut])
async def history(
    application_id: uuid.UUID,
    user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> list[StageEventOut]:
    application, _job = await _org_application(db, user, application_id)
    rows = (
        await db.execute(
            select(ApplicationStageEvent, User.full_name)
            .outerjoin(User, User.id == ApplicationStageEvent.actor_id)
            .where(ApplicationStageEvent.application_id == application.id)
            .order_by(ApplicationStageEvent.created_at, ApplicationStageEvent.id)
            .limit(500)
        )
    ).all()
    out: list[Any] = []
    for event, name in rows:
        out.append(
            StageEventOut(
                id=event.id,
                from_stage=event.from_stage,
                to_stage=event.to_stage,
                note=event.note,
                actor_name=name,
                created_at=event.created_at,
            )
        )
    return out
