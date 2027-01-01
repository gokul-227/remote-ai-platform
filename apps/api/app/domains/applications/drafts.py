"""Draft a cover note for this job (RAP-F-037).

One AI call from the member's allowance (reserve, then settle). The draft is only returned: it fills the
cover note box in Easy Apply, where the member edits it, and nothing is sent until they submit the
application themselves. The job text is passed as marked, untrusted data; the server also lists anything
in the draft that the profile does not support, so the member can check it before sending.

    POST /applications/jobs/{job_id}/draft            cover note (RAP-F-037)
    POST /applications/jobs/{job_id}/proposal-draft   freelance proposal and suggested terms (RAP-F-038)

Suggested terms are rules, not AI: the member's own profile rate, or the middle of the client's budget.
"""

import uuid
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.domains.auth.dependencies import get_current_user
from app.domains.auth.models import User
from app.domains.engineers import ai_prompts
from app.domains.engineers.grounding import invented, profile_text
from app.domains.engineers.models import EngineerProfile
from app.domains.engineers.tailoring import build_prompt, load_job, load_profile
from app.domains.jobs.models import JobPost
from app.services.ai.prompts import PromptTemplate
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


class Terms(BaseModel):
    """Suggested terms for the proposal form, in the client's currency where known. `amount` is None when there is no
    basis for one; `basis` always says where the number comes from."""

    kind: Literal["hourly", "fixed"]
    amount: float | None
    basis: str
    currency: str = "USD"


class ProposalDraft(CoverDraft):
    terms: Terms


FREELANCE_TYPES = {"freelance", "contract"}


def _money(value: float, currency: str) -> str:
    amount = f"{value:,.0f}" if value == int(value) else f"{value:,.2f}"
    return f"${amount}" if currency == "USD" else f"{currency} {amount}"


def suggest_terms(job: JobPost, profile: EngineerProfile) -> Terms:
    fixed = (job.salary_period or "").lower() == "project"
    low, high = job.salary_min, job.salary_max
    budget = [v for v in (low, high) if v and v > 0]
    currency = (job.currency or "USD").upper()
    if fixed:
        if budget:
            amount = round(sum(budget) / len(budget), 2)
            span = " to ".join(_money(v, currency) for v in dict.fromkeys(budget))
            return Terms(
                kind="fixed",
                amount=amount,
                basis=f"The middle of the client's budget ({span}).",
                currency=currency,
            )
        return Terms(
            kind="fixed",
            amount=None,
            basis="The client gave no budget; set your own price.",
            currency=currency,
        )
    if profile.hourly_rate and profile.hourly_rate > 0:
        return Terms(
            kind="hourly",
            amount=float(profile.hourly_rate),
            basis="Your hourly rate from your profile.",
        )
    if budget and (job.salary_period or "").lower() == "hour":
        amount = round(sum(budget) / len(budget), 2)
        return Terms(
            kind="hourly",
            amount=amount,
            basis="The middle of the client's hourly range.",
            currency=currency,
        )
    return Terms(
        kind="hourly", amount=None, basis="Add an hourly rate to your profile to have it filled in."
    )


async def _draft(
    template: PromptTemplate, job: JobPost, profile: EngineerProfile
) -> tuple[str, list[str]]:
    response = await AIService().run(template, build_prompt(profile, job))
    text = response.data.get("text") if isinstance(response.data, dict) else None
    if not isinstance(text, str) or not text.strip():
        raise HTTPException(502, "The AI didn’t return a draft. Try again.")
    text = trim(text)
    # Numbers in the job itself (e.g. its title) are fine to repeat; skills the member lacks are not.
    source = f"{profile_text(profile)}\n{job.title}"
    return text, invented(text, source, job.skills or [])


@router.post("/jobs/{job_id}/draft", response_model=CoverDraft)
async def draft_cover_note(
    job_id: uuid.UUID, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> CoverDraft:
    """Draft my cover note for this job. One AI call; the draft is never sent automatically."""
    job = await load_job(db, job_id, user)
    profile = await load_profile(db, user)
    text, check = await _draft(ai_prompts.COVER_LETTER, job, profile)
    return CoverDraft(text=text, prompt_version=ai_prompts.COVER_LETTER.version, check=check)


@router.post("/jobs/{job_id}/proposal-draft", response_model=ProposalDraft)
async def draft_proposal(
    job_id: uuid.UUID, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> ProposalDraft:
    """Draft my proposal for this freelance project, with suggested terms. One AI call; never sent
    automatically."""
    job = await load_job(db, job_id, user)
    if (job.job_type or "").lower() not in FREELANCE_TYPES:
        raise HTTPException(
            409, "Proposals are for freelance projects. Use the cover note draft instead."
        )
    profile = await load_profile(db, user)
    text, check = await _draft(ai_prompts.PROPOSAL, job, profile)
    return ProposalDraft(
        text=text,
        prompt_version=ai_prompts.PROPOSAL.version,
        check=check,
        terms=suggest_terms(job, profile),
    )
