"""Interview preparation for one of my applications (RAP-F-042).

One AI call from the member's allowance (reserve, then settle) lists likely questions for the job, why
each is likely, an answer outline built from the member's own profile, and preparation tips. The result
is saved (`ai_reports`, report type `interview_prep`) so the member can come back to it. The job text is
passed as marked, untrusted data; an answer outline that mentions a number or job skill the profile does
not have carries a "check" note instead of being shown as fact.

    POST /applications/{application_id}/interview-prep    prepare (one AI call)
    GET  /applications/{application_id}/interview-prep    the latest preparation
"""

import uuid
from datetime import datetime
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.domains.applications.models import JobApplication
from app.domains.auth.dependencies import get_current_user
from app.domains.auth.models import User
from app.domains.engineers import ai_prompts
from app.domains.engineers.grounding import invented, profile_text
from app.domains.engineers.models import EngineerProfile
from app.domains.engineers.tailoring import build_prompt, load_profile
from app.domains.jobs.models import JobPost
from app.domains.marketplace.models import AIReport
from app.services.ai.service import AIService

router = APIRouter(prefix="/applications", tags=["Applications"])

REPORT_TYPE = "interview_prep"
MAX_QUESTIONS = 12
MAX_TIPS = 6
CATEGORIES = ("technical", "behavioural", "role")


class PrepQuestion(BaseModel):
    category: Literal["technical", "behavioural", "role"]
    question: str
    why: str
    answer: str
    check: list[str]  # what the answer outline says that the profile does not support


class InterviewPrep(BaseModel):
    id: uuid.UUID
    application_id: uuid.UUID
    job_title: str
    prompt_version: str
    created_at: datetime | None = None
    questions: list[PrepQuestion]
    tips: list[str]


def _text(value: Any, limit: int) -> str:
    return str(value).strip()[:limit] if isinstance(value, str | int | float) else ""


def shape(
    raw: Any, profile: EngineerProfile, job: JobPost
) -> tuple[list[dict[str, Any]], list[str]]:
    """Keep well-formed questions and tips, and flag unsupported claims in answer outlines."""
    data = raw if isinstance(raw, dict) else {}
    source = f"{profile_text(profile)}\n{job.title}"
    questions: list[dict[str, Any]] = []
    items = data.get("questions")
    for item in items if isinstance(items, list) else []:
        if not isinstance(item, dict) or len(questions) >= MAX_QUESTIONS:
            continue
        question = _text(item.get("question"), 500)
        if not question:
            continue
        answer = _text(item.get("answer"), 1500)
        category = item.get("category")
        questions.append(
            {
                "category": category if category in CATEGORIES else "role",
                "question": question,
                "why": _text(item.get("why"), 300),
                "answer": answer,
                "check": invented(answer, source, job.skills or []),
            }
        )
    tips_raw = data.get("tips")
    tips = [
        t for t in (_text(t, 300) for t in (tips_raw if isinstance(tips_raw, list) else [])) if t
    ][:MAX_TIPS]
    return questions, tips


async def _application(db: AsyncSession, application_id: uuid.UUID, user: User) -> JobApplication:
    application = await db.get(JobApplication, application_id)
    if application is None or application.user_id != user.id:
        raise HTTPException(404, "Application not found")
    return application


def _out(report: AIReport) -> InterviewPrep:
    payload = report.payload or {}
    return InterviewPrep(
        id=report.id,
        application_id=uuid.UUID(payload["application_id"]),
        job_title=payload.get("job_title", ""),
        prompt_version=payload.get("prompt_version", ""),
        created_at=report.created_at,
        questions=[PrepQuestion(**q) for q in payload.get("questions", [])],
        tips=list(payload.get("tips", [])),
    )


@router.post("/{application_id}/interview-prep", response_model=InterviewPrep)
async def prepare(
    application_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> InterviewPrep:
    """Prepare for the interview for this application: likely questions, answer outlines from my
    profile, tips. One AI call; saved so I can come back to it."""
    application = await _application(db, application_id, user)
    if application.status == "WITHDRAWN":
        raise HTTPException(409, "This application was withdrawn.")
    job = await db.get(JobPost, application.job_id)
    if job is None or job.is_deleted:
        raise HTTPException(404, "The job for this application is no longer available.")
    profile = await load_profile(db, user)
    template = ai_prompts.INTERVIEW_PREP
    response = await AIService().run(template, build_prompt(profile, job))
    questions, tips = shape(response.data, profile, job)
    if not questions:
        raise HTTPException(502, "The AI didn’t return any questions. Try again.")
    report = AIReport(
        user_id=user.id,
        job_id=job.id,
        report_type=REPORT_TYPE,
        payload={
            "application_id": str(application.id),
            "job_title": job.title,
            "prompt_version": template.version,
            "questions": questions,
            "tips": tips,
        },
    )
    db.add(report)
    await db.commit()
    await db.refresh(report)
    return _out(report)


@router.get("/{application_id}/interview-prep", response_model=InterviewPrep, responses={204: {"description": "No preparation yet"}})
async def latest(
    application_id: uuid.UUID,
    allow_missing: bool = False,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> InterviewPrep | Response:
    application = await _application(db, application_id, user)
    report = await db.scalar(
        select(AIReport)
        .where(
            AIReport.user_id == user.id,
            AIReport.job_id == application.job_id,
            AIReport.report_type == REPORT_TYPE,
        )
        .order_by(AIReport.created_at.desc(), AIReport.id.desc())
        .limit(1)
    )
    if report is None:
        if allow_missing:
            return Response(status_code=204)
        raise HTTPException(404, "No interview preparation for this application yet.")
    return _out(report)
