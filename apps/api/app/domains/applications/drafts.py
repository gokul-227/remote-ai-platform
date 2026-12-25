"""Draft a cover note for this job (RAP-F-037).

One AI call from the member's allowance (reserve, then settle). The draft is only returned: it fills the
cover note box in Easy Apply, where the member edits it, and nothing is sent until they submit the
application themselves. The job text is passed as marked, untrusted data; the server also lists anything
in the draft that the profile does not support, so the member can check it before sending.

    POST /applications/jobs/{job_id}/draft
"""

import uuid

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.domains.auth.dependencies import get_current_user
from app.domains.auth.models import User
from app.domains.engineers import ai_prompts
from app.domains.engineers.grounding import invented, profile_text
from app.domains.engineers.tailoring import build_prompt, load_job, load_profile
from app.services.ai.service import AIService

router = APIRouter(prefix="/applications", tags=["Applications"])

# The Easy Apply cover note box takes 2000 characters.
MAX_DRAFT = 2000


class CoverDraft(BaseModel):
    text: str
    prompt_version: str
    check: list[str]  # what the draft says that the profile does not support


def trim(text: str, limit: int = MAX_DRAFT) -> str:
    """Cut an over-long draft at the last paragraph or sentence that fits."""
    text = text.strip()
    if len(text) <= limit:
        return text
    cut = text[:limit]
    for mark in ("\n\n", ". "):
        at = cut.rfind(mark)
        if at > limit // 2:
            return cut[: at + (1 if mark == ". " else 0)].strip()
    return cut.strip()


@router.post("/jobs/{job_id}/draft", response_model=CoverDraft)
async def draft_cover_note(
    job_id: uuid.UUID, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> CoverDraft:
    """Draft my cover note for this job. One AI call; the draft is never sent automatically."""
    job = await load_job(db, job_id, user)
    profile = await load_profile(db, user)
    template = ai_prompts.COVER_LETTER
    response = await AIService().run(template, build_prompt(profile, job))
    text = response.data.get("text") if isinstance(response.data, dict) else None
    if not isinstance(text, str) or not text.strip():
        raise HTTPException(502, "The AI didn’t return a draft. Try again.")
    text = trim(text)
    # Numbers in the job itself (e.g. its title) are fine to repeat; skills the member lacks are not.
    source = f"{profile_text(profile)}\n{job.title}"
    return CoverDraft(
        text=text, prompt_version=template.version, check=invented(text, source, job.skills or [])
    )
