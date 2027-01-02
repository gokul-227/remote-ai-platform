"""Tailor my CV for this job (RAP-F-036).

The AI suggests rewrites of the member's headline, summary and experience descriptions for one job. It
only suggests: nothing changes until the member accepts a suggestion, one at a time, and every accepted
change is logged on the saved suggestion set (`ai_reports`, report type `cv_tailoring`). Suggestions that
add a number, date, employer or skill the profile does not already have are dropped by the server
(`grounding.invented`), and the job text is passed as marked, untrusted data. Each request is one AI
call from the member's allowance (reserve, then settle).

    POST /engineers/me/tailor/{job_id}                         new suggestions (one AI call)
    GET  /engineers/me/tailor/{job_id}                         the latest suggestions for the job
    POST /engineers/me/tailor/reports/{report_id}/apply/{n}    accept suggestion n
"""

import re
import uuid
from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm.attributes import flag_modified

from app.core.database import get_db
from app.domains.auth.dependencies import get_current_user
from app.domains.auth.models import User, UserRole
from app.domains.engineers import ai_prompts
from app.domains.engineers.grounding import invented, profile_text
from app.domains.engineers.models import EngineerProfile
from app.domains.jobs.models import JobPost
from app.domains.marketplace.models import AIReport
from app.services.ai.service import AIService

router = APIRouter(prefix="/engineers/me/tailor", tags=["Engineers"])

REPORT_TYPE = "cv_tailoring"
MAX_SUGGESTIONS = 8
JOB_TEXT_LIMIT = 6000
FIELD_LIMITS = {"headline": 255, "bio": 3000, "experience": 3000}


class TailorSuggestion(BaseModel):
    id: int
    field: str
    index: int | None = None
    label: str
    original: str
    suggested: str
    reason: str
    applied: bool = False


class TailorReport(BaseModel):
    id: uuid.UUID
    job_id: uuid.UUID
    job_title: str
    prompt_version: str
    created_at: datetime | None = None
    suggestions: list[TailorSuggestion]
    dropped: int  # suggestions removed because they added facts the profile does not have


async def load_job(db: AsyncSession, job_id: uuid.UUID, user: User) -> JobPost:
    job = await db.get(JobPost, job_id)
    if job is None or job.is_deleted or (not job.is_active and user.role != UserRole.ADMIN):
        raise HTTPException(404, "Job post not found")
    return job


async def load_profile(db: AsyncSession, user: User) -> EngineerProfile:
    profile = await db.scalar(select(EngineerProfile).where(EngineerProfile.user_id == user.id))
    if profile is None or not (profile.headline or profile.bio or profile.experience):
        raise HTTPException(
            409, "Add a headline, summary or experience to your profile first, then tailor it."
        )
    return profile


def _experience(profile: EngineerProfile) -> list[dict[str, Any]]:
    return [e for e in (profile.experience or []) if isinstance(e, dict)]


def _current(profile: EngineerProfile, field: str, index: int | None) -> str | None:
    """The profile's current text for a field, or None when the field does not exist."""
    if field == "headline":
        return profile.headline or ""
    if field == "bio":
        return profile.bio or ""
    entries = _experience(profile)
    if field == "experience" and index is not None and 0 <= index < len(entries):
        return str(entries[index].get("description") or "")
    return None


def _label(profile: EngineerProfile, field: str, index: int | None) -> str:
    if field == "headline":
        return "Headline"
    if field == "bio":
        return "Summary"
    entry = _experience(profile)[index or 0]
    return f"Experience: {entry.get('title') or 'Role'} at {entry.get('company') or 'employer'}"


def _untrusted(text: str) -> str:
    # The member's data and the job are fenced; text that tries to close the fence is neutralised.
    return re.sub(r"</?\s*job_posting\s*>", "", text, flags=re.IGNORECASE)


def build_prompt(profile: EngineerProfile, job: JobPost) -> str:
    lines = [
        "PROFILE",
        f"Headline: {profile.headline or ''}",
        f"Summary: {profile.bio or ''}",
        f"Skills: {', '.join(profile.skills or [])}",
    ]
    for n, entry in enumerate(_experience(profile), start=1):
        lines.append(
            f"Experience {n}: {entry.get('title', '')} at {entry.get('company', '')} "
            f"({entry.get('start_date', '')} - {entry.get('end_date') or 'Present'}): "
            f"{entry.get('description') or ''}"
        )
    posting = _untrusted(
        f"Title: {job.title}\nCompany: {job.company_name}\nSkills: {', '.join(job.skills or [])}\n\n"
        f"{job.description or ''}"
    )[:JOB_TEXT_LIMIT]
    lines += ["", "<job_posting>", posting, "</job_posting>"]
    return "\n".join(lines)


def screen(raw: Any, profile: EngineerProfile, job: JobPost) -> tuple[list[dict[str, Any]], int]:
    """Keep the model's suggestions that point at a real field, change it, and add no facts."""
    items = raw.get("suggestions") if isinstance(raw, dict) else None
    source = profile_text(profile)
    terms = [*(job.skills or []), job.company_name or ""]
    kept: list[dict[str, Any]] = []
    dropped = 0
    seen: set[tuple[str, int | None]] = set()
    for item in items if isinstance(items, list) else []:
        if not isinstance(item, dict):
            dropped += 1
            continue
        field = item.get("field")
        index = item.get("index")
        index = index - 1 if field == "experience" and isinstance(index, int) else None
        suggested = str(item.get("suggested") or "").strip()
        original = _current(profile, str(field), index) if field in FIELD_LIMITS else None
        if (
            original is None
            or (field, index) in seen
            or not suggested
            or suggested == original.strip()
            or len(suggested) > FIELD_LIMITS[str(field)]
            or invented(suggested, source, terms)
            or len(kept) >= MAX_SUGGESTIONS
        ):
            dropped += 1
            continue
        seen.add((str(field), index))
        kept.append(
            {
                "id": len(kept),
                "field": field,
                "index": index,
                "label": _label(profile, str(field), index),
                "original": original,
                "suggested": suggested,
                "reason": str(item.get("reason") or "")[:300],
            }
        )
    return kept, dropped


def _out(report: AIReport) -> TailorReport:
    payload = report.payload or {}
    applied = {a.get("id") for a in payload.get("applied", [])}
    return TailorReport(
        id=report.id,
        job_id=report.job_id,  # type: ignore[arg-type]
        job_title=payload.get("job_title", ""),
        prompt_version=payload.get("prompt_version", ""),
        created_at=report.created_at,
        suggestions=[
            TailorSuggestion(**s, applied=s["id"] in applied)
            for s in payload.get("suggestions", [])
        ],
        dropped=payload.get("dropped", 0),
    )


@router.post("/{job_id}", response_model=TailorReport)
async def tailor_for_job(
    job_id: uuid.UUID, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> TailorReport:
    """Suggest rewrites of my profile for this job. One AI call; nothing changes until I accept."""
    job = await load_job(db, job_id, user)
    profile = await load_profile(db, user)
    template = ai_prompts.CV_TAILORING
    response = await AIService().run(template, build_prompt(profile, job))
    suggestions, dropped = screen(response.data, profile, job)
    report = AIReport(
        user_id=user.id,
        job_id=job.id,
        report_type=REPORT_TYPE,
        payload={
            "job_title": job.title,
            "prompt_version": template.version,
            "suggestions": suggestions,
            "dropped": dropped,
            "applied": [],
        },
    )
    db.add(report)
    await db.commit()
    await db.refresh(report)
    return _out(report)


@router.get("/{job_id}", response_model=TailorReport | None)
async def latest_for_job(
    job_id: uuid.UUID, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db),
    optional: bool = False,
) -> TailorReport | None:
    report = await db.scalar(
        select(AIReport)
        .where(
            AIReport.user_id == user.id,
            AIReport.job_id == job_id,
            AIReport.report_type == REPORT_TYPE,
        )
        .order_by(AIReport.created_at.desc(), AIReport.id.desc())
        .limit(1)
    )
    if report is None:
        if optional:
            return None
        raise HTTPException(404, "No suggestions for this job yet.")
    return _out(report)


@router.post("/reports/{report_id}/apply/{suggestion_id}", response_model=TailorReport)
async def apply_suggestion(
    report_id: uuid.UUID,
    suggestion_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> TailorReport:
    """Accept one suggestion: write it to my profile and log the change on the suggestion set."""
    report = await db.get(AIReport, report_id)
    if report is None or report.user_id != user.id or report.report_type != REPORT_TYPE:
        raise HTTPException(404, "Suggestions not found")
    payload = dict(report.payload or {})
    suggestion = next(
        (s for s in payload.get("suggestions", []) if s.get("id") == suggestion_id), None
    )
    if suggestion is None:
        raise HTTPException(404, "Suggestion not found")
    applied = list(payload.get("applied", []))
    if any(a.get("id") == suggestion_id for a in applied):
        raise HTTPException(409, "You already accepted this suggestion.")
    profile = await load_profile(db, user)
    field, index = suggestion["field"], suggestion.get("index")
    if _current(profile, field, index) != suggestion["original"]:
        raise HTTPException(
            409,
            "This part of your profile changed after the suggestion was made. Ask for new ones.",
        )
    if field == "headline":
        profile.headline = suggestion["suggested"]
    elif field == "bio":
        profile.bio = suggestion["suggested"]
    else:
        entries = [dict(e) if isinstance(e, dict) else e for e in profile.experience or []]
        position = [i for i, e in enumerate(entries) if isinstance(e, dict)][index]
        entries[position]["description"] = suggestion["suggested"]
        profile.experience = entries
        flag_modified(profile, "experience")
    applied.append({"id": suggestion_id, "at": datetime.now(UTC).isoformat()})
    payload["applied"] = applied
    report.payload = payload
    flag_modified(report, "payload")
    await db.commit()
    await db.refresh(report)
    return _out(report)
