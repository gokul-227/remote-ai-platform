"""Automatic candidate status emails (RAP-F-057).

An organisation writes its own text for three moments: the application was received, it moved on to
interviews (the coarse status becomes "shortlisted"), and it was not selected. Templates are plain text
with {candidate_name}, {job_title} and {organisation}; any other {name} is refused when saved. The values
are the applicant's display name and the job and organisation names, and the email builder escapes
everything (no HTML from anyone reaches the message). With a template on, that text replaces the
generic "Application updated" notification for that moment; without one nothing changes. A job can turn
its automatic emails off. Each moment sends at most one email per application (a stable outbox key), and
the outbox row is the log of what was sent. The applicant's own email preferences still apply.

    GET  /companies/me/hiring-emails                      the three templates (unsaved ones as defaults)
    PUT  /companies/me/hiring-emails/{event}              save one
    GET  /applications/jobs/{job_id}/status-emails        is this job sending them
    PUT  /applications/jobs/{job_id}/status-emails        turn them on or off for this job
"""

import re
import uuid
from dataclasses import dataclass
from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.domains.applications.models import JobApplication
from app.domains.applications.pipeline import _org_job
from app.domains.auth.dependencies import require_role
from app.domains.auth.models import User, UserRole
from app.domains.billing.hiring import require_hiring
from app.domains.companies.access import resolve_company_for
from app.domains.companies.models import HIRING_ROLES, CompanyProfile, HiringEmailTemplate
from app.domains.jobs.models import JobPost

router = APIRouter(tags=["Applications"])

Event = Literal["received", "interview", "rejected"]
EVENTS: tuple[str, ...] = ("received", "interview", "rejected")
VARIABLES = ("candidate_name", "job_title", "organisation")
_VAR = re.compile(r"\{([A-Za-z_][A-Za-z0-9_]*)\}")
_CONTROL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")

DEFAULTS: dict[str, tuple[str, str]] = {
    "received": (
        "We received your application for {job_title}",
        "Hi {candidate_name}, thank you for applying for {job_title} at {organisation}. "
        "We will read your application and let you know about the next steps.",
    ),
    "interview": (
        "Next step for {job_title}: interviews",
        "Hi {candidate_name}, we would like to talk with you about {job_title}. "
        "We will send an interview invitation through Remote AI Platform.",
    ),
    "rejected": (
        "Your application for {job_title}",
        "Hi {candidate_name}, thank you for your interest in {job_title} at {organisation}. "
        "We have decided not to move forward with your application this time.",
    ),
}
LABELS = {
    "received": "Application received",
    "interview": "Moved on to interviews",
    "rejected": "Not selected",
}


def event_for_status(new_status: str | None) -> str | None:
    return {"SHORTLISTED": "interview", "REJECTED": "rejected"}.get((new_status or "").upper())


def _clean(value: str) -> str:
    return " ".join(_CONTROL.sub("", value).split())


def render(text: str, values: dict[str, str]) -> str:
    """Fill known variables with plain values; the email builder escapes the result."""
    return _VAR.sub(lambda m: values.get(m.group(1), m.group(0)), text)


@dataclass
class Message:
    event: str
    subject: str
    body: str


async def templated_message(
    db: AsyncSession, application: JobApplication, job: JobPost, event: str
) -> Message | None:
    """The organisation's text for this moment, or None (no template, turned off, or not a direct job)."""
    if job.company_id is None or job.status_emails is False:
        return None
    template = await db.scalar(
        select(HiringEmailTemplate).where(
            HiringEmailTemplate.company_id == job.company_id,
            HiringEmailTemplate.event == event,
            HiringEmailTemplate.enabled.is_(True),
        )
    )
    if template is None:
        return None
    from app.domains.auth.display import display_name

    applicant = await db.get(User, application.user_id)
    company = await db.get(CompanyProfile, job.company_id)
    values = {
        "candidate_name": _clean(display_name(applicant.full_name if applicant else None)),
        "job_title": _clean(job.title or ""),
        "organisation": _clean(company.name if company else job.company_name or ""),
    }
    return Message(event, render(template.subject, values)[:255], render(template.body, values))


async def send_status_email(
    db: AsyncSession, application: JobApplication, job: JobPost, event: str
) -> bool:
    """Notify the applicant with the organisation's text. False when there is none (use the generic one)."""
    from app.domains.network.router import notify

    message = await templated_message(db, application, job, event)
    if message is None:
        return False
    await notify(
        db,
        application.user_id,
        message.subject,
        message.body,
        "application_update",
        email_event_key=f"hiring-email:{application.id}:{event}",
        email_link="#applications",
    )
    return True


# ── templates ──
class TemplateIn(BaseModel):
    subject: str = Field(min_length=1, max_length=150)
    body: str = Field(min_length=1, max_length=4000)
    enabled: bool = True

    @field_validator("subject", "body")
    @classmethod
    def _variables(cls, v: str) -> str:
        v = _CONTROL.sub("", v).strip()
        if not v:
            raise ValueError("write the text first")
        unknown = sorted({m for m in _VAR.findall(v) if m not in VARIABLES})
        if unknown:
            raise ValueError(
                "unknown variable "
                + ", ".join("{" + u + "}" for u in unknown)
                + "; use "
                + ", ".join("{" + k + "}" for k in VARIABLES)
            )
        return v


class TemplateOut(BaseModel):
    event: str
    label: str
    subject: str
    body: str
    enabled: bool
    saved: bool
    updated_at: datetime | None = None


async def _company(db: AsyncSession, user: User) -> CompanyProfile:
    company = await resolve_company_for(db, user, HIRING_ROLES)
    if company is None:
        raise HTTPException(404, "Create your organisation profile first")
    await require_hiring(db, user, company)
    return company


def _out(event: str, t: HiringEmailTemplate | None) -> TemplateOut:
    if t is None:
        subject, body = DEFAULTS[event]
        return TemplateOut(
            event=event, label=LABELS[event], subject=subject, body=body, enabled=False, saved=False
        )
    return TemplateOut(
        event=event,
        label=LABELS[event],
        subject=t.subject,
        body=t.body,
        enabled=t.enabled,
        saved=True,
        updated_at=t.updated_at,
    )


@router.get("/companies/me/hiring-emails", response_model=list[TemplateOut])
async def list_templates(
    user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> list[TemplateOut]:
    company = await _company(db, user)
    saved = {
        t.event: t
        for t in (
            await db.execute(
                select(HiringEmailTemplate).where(HiringEmailTemplate.company_id == company.id)
            )
        ).scalars()
    }
    return [_out(e, saved.get(e)) for e in EVENTS]


@router.put("/companies/me/hiring-emails/{event}", response_model=TemplateOut)
async def save_template(
    event: Event,
    body: TemplateIn,
    user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> TemplateOut:
    company = await _company(db, user)
    template = await db.scalar(
        select(HiringEmailTemplate).where(
            HiringEmailTemplate.company_id == company.id, HiringEmailTemplate.event == event
        )
    )
    if template is None:
        template = HiringEmailTemplate(company_id=company.id, event=event, subject="", body="")
        db.add(template)
    template.subject = body.subject
    template.body = body.body
    template.enabled = body.enabled
    template.updated_by = user.id
    await db.commit()
    await db.refresh(template)
    return _out(event, template)


# ── per job ──
class JobEmailsIn(BaseModel):
    enabled: bool


class JobEmailsOut(BaseModel):
    job_id: uuid.UUID
    enabled: bool


@router.get("/applications/jobs/{job_id}/status-emails", response_model=JobEmailsOut)
async def job_emails(
    job_id: uuid.UUID,
    user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> JobEmailsOut:
    job = await _org_job(db, user, job_id)
    return JobEmailsOut(job_id=job.id, enabled=job.status_emails is not False)


@router.put("/applications/jobs/{job_id}/status-emails", response_model=JobEmailsOut)
async def set_job_emails(
    job_id: uuid.UUID,
    body: JobEmailsIn,
    user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> JobEmailsOut:
    job = await _org_job(db, user, job_id)
    job.status_emails = body.enabled
    await db.commit()
    return JobEmailsOut(job_id=job.id, enabled=body.enabled)
