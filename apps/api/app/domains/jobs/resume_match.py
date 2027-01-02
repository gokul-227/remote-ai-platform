"""How does my resume match this job? (F072)

The AI half of the "Check my CV for this job" card (the free rule-based half is `ats.py`). One AI call
from the member's allowance reads their own stored resume and the job, and returns three lists: what
matches, what is missing, and what to change in the resume first. Every point quotes the job text or the
resume, and the server checks each quote really occurs in its source and that a point adds no number,
and claims no job skill, that the sources do not support; anything else is dropped. There is no score.

Privacy: email addresses, phone numbers and links are removed from the resume text before it is sent,
and both the resume and the job are passed as marked, untrusted data. The result is saved
(`ai_reports`, report type `resume_match`) so reopening it costs nothing; it is deleted when the
member uploads a new resume, and with the account.

    GET  /jobs/{job_id}/resume-match   the saved result for my current resume (404 when none)
    POST /jobs/{job_id}/resume-match   the saved result, or a new one (one AI call)
"""

import hashlib
import html
import re
import uuid
from collections.abc import Iterable
from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.domains.auth.dependencies import get_current_user
from app.domains.auth.models import User
from app.domains.engineers import ai_prompts
from app.domains.jobs.ats import MIN_READABLE_CHARS, load_live_job, read_member_resume
from app.domains.jobs.models import JobPost
from app.domains.marketplace.models import AIReport
from app.services.ai.service import AIService

router = APIRouter(prefix="/jobs", tags=["Jobs"])

REPORT_TYPE = "resume_match"
RESUME_LIMIT = 8000
JOB_TEXT_LIMIT = 6000
# Below this much job text (title, skills and description together) there is nothing to compare.
MIN_JOB_CHARS = 250
MAX_POINTS = 6
POINT_LIMIT = 300
QUOTE_LIMIT = 300
MIN_QUOTE_CHARS = 3
KINDS = ("matches", "missing", "changes")

_EMAIL = re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+")
_LINK = re.compile(r"(?i)\b(?:https?://|www\.)\S+|\b(?:linkedin|github)\.com/\S*")
_PHONE = re.compile(r"\+?\d[\d ()./-]{7,}\d")
_NUMBER = re.compile(r"\d+(?:[.,]\d+)*")
_PLAIN = str.maketrans("‘’“”–—•", "''\"\"-- ")
_IF_YOU = re.compile(r"(?i)\bif you(?:'ve| have)?\b")


class MatchPoint(BaseModel):
    point: str
    job_quote: str | None = None
    resume_quote: str | None = None


class ResumeMatch(BaseModel):
    id: uuid.UUID
    job_id: uuid.UUID
    prompt_version: str
    created_at: datetime | None = None
    matches: list[MatchPoint]
    missing: list[MatchPoint]
    changes: list[MatchPoint]
    dropped: int  # points removed because a quote was not in its source or a claim was unsupported


def without_contacts(text: str) -> str:
    """The resume text the AI may see: no email addresses, phone numbers or links."""
    text = _EMAIL.sub("[email]", text)
    text = _LINK.sub("[link]", text)
    # A date range such as "2019 - 2026" has 8 digits; a phone number has at least 9.
    return _PHONE.sub(lambda m: "[phone]" if sum(c.isdigit() for c in m[0]) >= 9 else m[0], text)


def job_text(job: JobPost) -> str:
    """The job as plain text: title, company, skills and description (HTML removed)."""
    body = re.sub(r"(?i)<\s*(br|/p|/li|/h[1-6]|/div)\s*/?>", "\n", job.description or "")
    body = html.unescape(re.sub(r"<[^>]+>", " ", body))
    body = re.sub(r"[ \t\u00a0]+", " ", body)
    body = re.sub(r"\n\s*\n+", "\n\n", body).strip()
    return (
        f"Title: {job.title}\nCompany: {job.company_name}\n"
        f"Skills: {', '.join(job.skills or [])}\n\n{body}"
    )[:JOB_TEXT_LIMIT]


def _fence(text: str) -> str:
    # Text that tries to open or close a fence is neutralised.
    return re.sub(r"(?i)</?\s*(job_posting|resume)\s*>", "", text)


def build_prompt(resume: str, job: str) -> str:
    return f"<resume>\n{_fence(resume)}\n</resume>\n\n<job_posting>\n{_fence(job)}\n</job_posting>"


def _norm(text: str) -> str:
    text = text.lower().translate(_PLAIN)
    return re.sub(r"\s+", " ", text).strip()


def _quote_in(quote: str, source: str) -> bool:
    q = _norm(quote).strip(" .,;:…\"'").removesuffix("...").strip()
    return len(q) >= MIN_QUOTE_CHARS and q in _norm(source)


def _has_term(term: str, text: str) -> bool:
    return re.search(rf"(?<![\w+#.]){re.escape(term.lower())}(?![\w+#])", text.lower()) is not None


def check_point(
    kind: str, item: Any, resume: str, job: str, skills: Iterable[str]
) -> tuple[MatchPoint | None, list[str]]:
    """One model point, checked against the sources: (the point, or None; the problems found)."""
    if not isinstance(item, dict):
        return None, ["not an object"]
    point = str(item.get("point") or "").strip()
    job_quote = str(item.get("job_quote") or "").strip() or None
    resume_quote = str(item.get("resume_quote") or "").strip() or None
    if kind == "missing":
        resume_quote = None  # something missing from the resume has nothing there to quote
    problems: list[str] = []
    if not point or len(point) > POINT_LIMIT:
        problems.append("empty or too long")
    if kind == "matches" and not (job_quote and resume_quote):
        problems.append("a match must quote the job and the resume")
    if kind == "missing" and not job_quote:
        problems.append("a missing point must quote the job")
    if kind == "changes" and not (job_quote or resume_quote):
        problems.append("a change must quote the job or the resume")
    for quote, source, name in ((job_quote, job, "job"), (resume_quote, resume, "resume")):
        if quote and (len(quote) > QUOTE_LIMIT or not _quote_in(quote, source)):
            problems.append(f"the {name} quote is not in the {name} text")
    known = set(_NUMBER.findall(f"{resume}\n{job}"))
    problems += [
        f"adds the number {n}" for n in dict.fromkeys(_NUMBER.findall(point)) if n not in known
    ]
    if kind in ("matches", "changes"):
        # A point may only credit the member with a job skill their resume shows, except a change
        # that is conditional ("If you have used Kubernetes, say where").
        for skill in dict.fromkeys(s.strip() for s in skills if s and s.strip()):
            if (
                _has_term(skill, point)
                and not _has_term(skill, resume)
                and not (kind == "changes" and _IF_YOU.search(point))
            ):
                problems.append(f"claims {skill}, which the resume does not show")
    if problems:
        return None, problems
    return MatchPoint(point=point, job_quote=job_quote, resume_quote=resume_quote), []


def screen(
    raw: Any, resume: str, job: str, skills: Iterable[str]
) -> tuple[dict[str, list[dict[str, Any]]], int, list[str]]:
    """Keep the model's points whose quotes are real and whose claims are supported."""
    skills = list(skills)
    kept: dict[str, list[dict[str, Any]]] = {k: [] for k in KINDS}
    dropped, problems = 0, []
    for kind in KINDS:
        items = raw.get(kind) if isinstance(raw, dict) else None
        seen: set[str] = set()
        for item in items if isinstance(items, list) else []:
            point, found = check_point(kind, item, resume, job, skills)
            if point is None or _norm(point.point) in seen or len(kept[kind]) >= MAX_POINTS:
                dropped += 1
                problems += [f"{kind}: {p}" for p in found]
                continue
            seen.add(_norm(point.point))
            kept[kind].append(point.model_dump())
    return kept, dropped, problems


def _fingerprint(text: str) -> str:
    return hashlib.sha256(text.encode()).hexdigest()[:32]


def _out(report: AIReport) -> ResumeMatch:
    payload = report.payload or {}
    return ResumeMatch(
        id=report.id,
        job_id=report.job_id,  # type: ignore[arg-type]
        prompt_version=payload.get("prompt_version", ""),
        created_at=report.created_at,
        matches=[MatchPoint(**p) for p in payload.get("matches", [])],
        missing=[MatchPoint(**p) for p in payload.get("missing", [])],
        changes=[MatchPoint(**p) for p in payload.get("changes", [])],
        dropped=payload.get("dropped", 0),
    )


async def _saved(
    db: AsyncSession, user: User, job_id: uuid.UUID, resume_fp: str
) -> AIReport | None:
    return await db.scalar(
        select(AIReport)
        .where(
            AIReport.user_id == user.id,
            AIReport.job_id == job_id,
            AIReport.report_type == REPORT_TYPE,
            AIReport.payload["resume"].as_string() == resume_fp,
        )
        .order_by(AIReport.created_at.desc(), AIReport.id.desc())
        .limit(1)
    )


@router.get("/{job_id}/resume-match", response_model=ResumeMatch | None)
async def saved_resume_match(
    job_id: uuid.UUID, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db),
    optional: bool = False,
) -> ResumeMatch | None:
    """The saved explanation for my current resume and this job. No AI call."""
    from app.domains.engineers.models import EngineerProfile
    from app.domains.engineers.service import _resume_object_key

    profile = await db.scalar(select(EngineerProfile).where(EngineerProfile.user_id == user.id))
    if profile is None or not profile.resume_url:
        if optional:
            return None
        raise HTTPException(404, "No explanation for this job yet.")
    report = await _saved(db, user, job_id, _fingerprint(_resume_object_key(profile.resume_url)))
    if report is None:
        if optional:
            return None
        raise HTTPException(404, "No explanation for this job yet.")
    return _out(report)


@router.post("/{job_id}/resume-match", response_model=ResumeMatch)
async def explain_resume_match(
    job_id: uuid.UUID, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> ResumeMatch:
    """Explain how my resume matches this job: one AI call, or none when it is already saved."""
    job = await load_live_job(db, job_id, user)
    _profile, key, _format, text = await read_member_resume(db, user)
    resume_fp = _fingerprint(key)
    posting = job_text(job)
    job_fp = _fingerprint(posting)
    saved = await _saved(db, user, job.id, resume_fp)
    if saved is not None and (saved.payload or {}).get("job") == job_fp:
        return _out(saved)
    if len(text.strip()) < MIN_READABLE_CHARS:
        raise HTTPException(
            409,
            "We could not read text from your CV: it may be a scanned image. Upload a PDF or Word "
            "file exported from a word processor, then try again.",
        )
    if len(re.sub(r"\s+", " ", posting)) < MIN_JOB_CHARS:
        raise HTTPException(
            422,
            "This job’s description is too short to compare with your resume. "
            "Read the original posting instead.",
        )
    resume = without_contacts(text)[:RESUME_LIMIT]
    template = ai_prompts.RESUME_MATCH
    response = await AIService().run(template, build_prompt(resume, posting))
    points, dropped, _problems = screen(response.data, resume, posting, job.skills or [])
    report = AIReport(
        user_id=user.id,
        job_id=job.id,
        report_type=REPORT_TYPE,
        payload={"prompt_version": template.version, "resume": resume_fp, "job": job_fp}
        | points
        | {"dropped": dropped},
    )
    db.add(report)
    await db.commit()
    await db.refresh(report)
    return _out(report)
