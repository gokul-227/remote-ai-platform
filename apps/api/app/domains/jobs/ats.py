"""ATS compatibility check of the member's own CV against one job (RAP-F-035).

Free and rule-based (no AI call): an applicant tracking system can only use a CV it can read, that
has the usual sections and that mentions the job's skills. The check reads the member's stored CV
(the same extraction the resume parser uses), scores it 0-100 and lists concrete fixes. Nothing is
stored; only the member's own CV is ever read.

    POST /jobs/{job_id}/ats-check
"""

import asyncio
import re
import uuid

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import get_db
from app.core.storage import get_storage
from app.domains.auth.dependencies import get_current_user
from app.domains.auth.models import User, UserRole
from app.domains.engineers.models import EngineerProfile
from app.domains.engineers.resume_extraction import extract_resume_text
from app.domains.engineers.service import _resume_object_key
from app.domains.jobs.models import JobPost

router = APIRouter(prefix="/jobs", tags=["Jobs"])

# Below this many characters of text the file is almost certainly a scanned image or a design export.
MIN_READABLE_CHARS = 200
MIN_WORDS, MAX_WORDS = 150, 1500
SECTIONS: dict[str, tuple[str, str]] = {
    # key: (pattern of a heading line, the fix when it is missing)
    "experience": (
        r"(work |professional )?experience|employment( history)?|work history|career history",
        "Add a section headed “Experience” with your roles, employers and dates.",
    ),
    "education": (
        r"education|qualifications|academic background|training",
        "Add an “Education” section (degrees, courses or certifications).",
    ),
    "skills": (
        r"(technical |key |core )?skills|competencies|technologies|tech stack|tools",
        "Add a “Skills” section listing the tools and skills you use.",
    ),
    "summary": (
        r"summary|profile|about( me)?|objective|professional summary",
        "Start with a short “Summary” of who you are and what you do.",
    ),
}
EMAIL = re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+")
PHONE = re.compile(r"\+?\d[\d ()./-]{7,}\d")


class AtsCheck(BaseModel):
    score: int
    readable: bool
    file_format: str
    word_count: int
    sections: dict[str, bool]
    has_contact: bool
    matched_skills: list[str]
    missing_skills: list[str]
    fixes: list[str]


def _mentions(text: str, skill: str) -> bool:
    """Whole-word, case-insensitive; "C++", "Node.js" and "Go" match only as themselves."""
    return re.search(rf"(?<![\w+#.]){re.escape(skill.lower())}(?![\w+#])", text) is not None


def check_text(
    text: str, file_format: str, job_skills: list[str], profile_skills: list[str]
) -> AtsCheck:
    lower = text.lower()
    words = len(re.findall(r"\w+", text))
    readable = len(text.strip()) >= MIN_READABLE_CHARS
    lines = [ln.strip().strip(":").lower() for ln in text.splitlines() if 0 < len(ln.strip()) <= 40]
    sections = {
        key: any(re.fullmatch(rf"[\W\d]*({pat})[\W\d]*", ln) for ln in lines)
        for key, (pat, _f) in SECTIONS.items()
    }
    has_contact = bool(EMAIL.search(text) or PHONE.search(text))
    # The job's skills, de-duplicated (case-insensitive), in the employer's order.
    wanted: list[str] = []
    for skill in job_skills:
        s = skill.strip()
        if s and s.lower() not in {w.lower() for w in wanted}:
            wanted.append(s)
    matched = [s for s in wanted if _mentions(lower, s)]
    missing = [s for s in wanted if s not in matched]

    fixes: list[str] = []
    if file_format not in ("pdf", "docx"):
        fixes.append("Upload your CV as a PDF or Word (.docx) file.")
    if not readable:
        fixes.append(
            "We could not read text from your CV: it may be a scanned image or a design export. "
            "Export it from a word processor so the text can be selected."
        )
    else:
        fixes += [fix for key, (_p, fix) in SECTIONS.items() if not sections[key]]
        if not has_contact:
            fixes.append("Add an email address or phone number at the top.")
        if words < MIN_WORDS:
            fixes.append(
                f"Your CV is short ({words} words). Describe what you did and achieved in each role."
            )
        elif words > MAX_WORDS:
            fixes.append(
                f"Your CV is long ({words} words). Keep it to the most relevant two pages."
            )
    have = {s.lower() for s in profile_skills}
    for skill in missing:
        if skill.lower() in have:
            fixes.append(
                f"“{skill}” is on your profile but not in your CV. Mention it where you used it."
            )
        else:
            fixes.append(f"The job asks for “{skill}”. If you have used it, say where in your CV.")

    score = 0
    if readable:
        score += 25 + 5 * sum(sections.values()) + (5 if has_contact else 0)
        score += 10 if MIN_WORDS <= words <= MAX_WORDS else 4
        score += round(40 * len(matched) / len(wanted)) if wanted else 40
    if file_format not in ("pdf", "docx"):
        score = min(score, 50)
    return AtsCheck(
        score=min(score, 100),
        readable=readable,
        file_format=file_format,
        word_count=words,
        sections=sections,
        has_contact=has_contact,
        matched_skills=matched,
        missing_skills=missing,
        fixes=fixes,
    )


async def load_live_job(db: AsyncSession, job_id: uuid.UUID, user: User) -> JobPost:
    job = await db.get(JobPost, job_id)
    if job is None or job.is_deleted or (not job.is_active and user.role != UserRole.ADMIN):
        raise HTTPException(404, "Job post not found")
    return job


async def read_member_resume(db: AsyncSession, user: User) -> tuple[EngineerProfile, str, str, str]:
    """The member's own stored CV: (profile, object key, file format, extracted text).

    409 when there is no CV or the file cannot be read; the text is "" for a file with no text layer.
    """
    profile = await db.scalar(select(EngineerProfile).where(EngineerProfile.user_id == user.id))
    if profile is None or not profile.resume_url:
        raise HTTPException(
            409, "Upload your CV on your profile first, then check it against this job."
        )
    key = _resume_object_key(profile.resume_url)
    file_format = key.rsplit(".", 1)[-1].lower() if "." in key else "unknown"
    data = await get_storage().read_file(
        settings.MINIO_BUCKET_RESUMES, key, settings.MAX_RESUME_SIZE_BYTES
    )
    if data is None:
        raise HTTPException(409, "Your CV file could not be read. Upload it again on your profile.")
    text = (
        await asyncio.to_thread(extract_resume_text, data, f".{file_format}")
        if file_format in ("pdf", "docx")
        else ""
    )
    return profile, key, file_format, text


@router.post("/{job_id}/ats-check", response_model=AtsCheck)
async def ats_check(
    job_id: uuid.UUID, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> AtsCheck:
    """Check the signed-in member's own CV against this job. Free; no AI call; nothing stored."""
    job = await load_live_job(db, job_id, user)
    profile, _key, file_format, text = await read_member_resume(db, user)
    return check_text(text, file_format, list(job.skills or []), list(profile.skills or []))
