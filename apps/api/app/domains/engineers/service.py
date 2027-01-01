"""
Service layer for Engineer Profile management.
"""

import asyncio
import uuid
from collections.abc import Sequence
from datetime import UTC, datetime, timedelta
from typing import Any

from fastapi import BackgroundTasks, UploadFile
from pydantic import ValidationError
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.agents.llm_client import AIProviderError, AIQuotaExceededError
from app.agents.resume_parser import ResumeParserAgent
from app.core.config import settings
from app.core.exceptions import AIUnavailableException, NotFoundError
from app.core.logging import get_logger
from app.core.security import build_private_resume_object_name, validate_resume_upload
from app.core.storage import generate_presigned_url, get_storage
from app.domains.engineers.models import EngineerProfile
from app.domains.engineers.repository import EngineerRepository
from app.domains.engineers.resume_extraction import extract_resume_text
from app.domains.engineers.schemas import (
    EducationItem,
    EngineerProfileCreate,
    EngineerProfileResponse,
    EngineerProfileUpdate,
    EngineerSearchQuery,
    ExperienceItem,
)
from app.domains.marketplace.models import AIReport
from app.services.ai import AIService

logger = get_logger("engineers.service")

# How long a presigned resume-download link stays valid. Short enough that a
# link leaked via browser history, a referrer header, or a shared screenshot
# is useless soon after; long enough for the page that just requested it to
# actually load the file.
RESUME_URL_EXPIRES_HOURS = 0.25  # 15 minutes


def _resume_object_key(stored_value: str) -> str:
    """Extract the MinIO/S3 object key from a resume_url column value.

    New uploads store the bare object key (see upload_resume() below), but
    existing rows written before presigned URLs were introduced may still
    hold the old permanent, publicly-reachable URL
    (f"{MINIO_PUBLIC_ENDPOINT}/{bucket}/{key}") -- recover the key from
    either shape so both old and new rows can be presigned.
    """
    if stored_value.startswith("http://") or stored_value.startswith("https://"):
        marker = f"/{settings.MINIO_BUCKET_RESUMES}/"
        idx = stored_value.find(marker)
        if idx != -1:
            return stored_value[idx + len(marker) :]
    return stored_value


# AI output is untrusted input: a resume can carry instructions and a model
# can misbehave. Only well-typed, bounded values reach the profile.
_AI_MAX_HEADLINE, _AI_MAX_BIO, _AI_MAX_SKILL, _AI_MAX_SKILLS = 255, 5000, 60, 50


def clean_ai_profile_fields(parsed: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    headline, bio, skills = parsed.get("headline"), parsed.get("bio"), parsed.get("skills")
    if isinstance(headline, str) and headline.strip():
        out["headline"] = " ".join(headline.split())[:_AI_MAX_HEADLINE]
    if isinstance(bio, str) and bio.strip():
        out["bio"] = bio.strip()[:_AI_MAX_BIO]
    if isinstance(skills, list):
        cleaned = _merge_skills([], [s for s in skills if isinstance(s, str)])
        if cleaned:
            out["skills"] = cleaned
    return out


def _merge_skills(existing: list[str], new: list[str]) -> list[str]:
    """Existing skills first, then new ones; trimmed, bounded, de-duplicated
    case-insensitively."""
    seen: set[str] = set()
    merged: list[str] = []
    for skill in [*existing, *new]:
        name = " ".join(str(skill).split())
        if not name or len(name) > _AI_MAX_SKILL or name.lower() in seen:
            continue
        seen.add(name.lower())
        merged.append(name)
    return merged[: max(_AI_MAX_SKILLS, len(existing))]


class EngineerService:
    def __init__(self, repo: EngineerRepository):
        self.repo = repo
        self.storage = get_storage()

    def resume_download_url(self, profile: EngineerProfile) -> str | None:
        """Return a short-lived presigned URL for this profile's resume.

        The object itself lives in a private bucket -- the returned URL is
        the only credential needed to fetch it, so it must be generated
        fresh per request rather than stored/reused indefinitely.
        """
        if not profile.resume_url:
            return None
        key = _resume_object_key(profile.resume_url)
        return generate_presigned_url(
            settings.MINIO_BUCKET_RESUMES, key, expires_hours=RESUME_URL_EXPIRES_HOURS
        )

    def to_response(self, profile: EngineerProfile) -> EngineerProfileResponse:
        """Build the private (owner/admin) profile response.

        Always routes resume_url through resume_download_url() rather than
        serializing the stored column value directly, since the column now
        holds a private object key, not a directly fetchable URL.
        """
        response = EngineerProfileResponse.model_validate(profile)
        response.resume_url = self.resume_download_url(profile)
        response.resume_parse_status = effective_parse_status(profile)
        return response

    async def get_by_user_id(self, user_id: uuid.UUID) -> EngineerProfile | None:
        return await self.repo.get_by_user_id(user_id)

    async def get_by_id(self, profile_id: uuid.UUID) -> EngineerProfile:
        profile = await self.repo.get_by_id(profile_id)
        if not profile:
            raise NotFoundError("Professional profile not found")
        return profile

    @staticmethod
    def _recalculate_score(profile: EngineerProfile) -> None:
        fields = [
            profile.headline,
            profile.bio,
            profile.location,
            profile.country,
            profile.timezone,
            profile.primary_role,
            profile.skills,
            profile.experience,
            profile.education,
            profile.github_url or profile.linkedin_url or profile.portfolio_url,
            profile.resume_url,
        ]
        profile.profile_score = round(sum(bool(v) for v in fields) / len(fields) * 100, 1)

    async def create_or_update_profile(
        self, user_id: uuid.UUID, data: EngineerProfileCreate
    ) -> EngineerProfile:
        existing = await self.repo.get_by_user_id(user_id)
        if existing:
            values = data.model_dump()
            # Saving the profile without the visibility field keeps the
            # member's current choice rather than resetting it to the default.
            if "is_public" not in data.model_fields_set:
                values.pop("is_public", None)
            update_data = EngineerProfileUpdate(**values)
            profile = await self.repo.update(existing, update_data)
        else:
            profile = await self.repo.create(user_id, data)
        self._recalculate_score(profile)
        await self.repo.db.flush()
        await self.repo.db.refresh(profile)
        return profile

    async def update_profile(
        self, user_id: uuid.UUID, data: EngineerProfileUpdate
    ) -> EngineerProfile:
        profile = await self.repo.get_by_user_id(user_id)
        if not profile:
            raise NotFoundError("Create your professional profile first.")
        updated = await self.repo.update(profile, data)
        self._recalculate_score(updated)
        await self.repo.db.flush()
        await self.repo.db.refresh(updated)
        return updated

    async def enhance_profile(self, user_id: uuid.UUID) -> EngineerProfile:
        profile = await self.repo.get_by_user_id(user_id)
        if not profile:
            raise NotFoundError("Create your professional profile first.")
        profile_text = "\n".join(
            [
                profile.headline or "",
                profile.bio or "",
                profile.primary_role or "",
                ", ".join(profile.skills or []),
                str(profile.experience or []),
            ]
        )
        try:
            response = await AIService().improve_profile(profile_text)
        except AIQuotaExceededError:
            raise
        except AIProviderError as exc:
            # This endpoint is an explicit, user-requested AI action (unlike resume-upload's
            # best-effort background parse) -- on total AI failure, surface a clear 503 rather
            # than silently writing placeholder ai_summary/missing_skills that would look like
            # a real enhancement.
            logger.warning(
                "Profile AI enhancement failed; all providers unavailable",
                user_id=str(user_id),
                error=str(exc),
            )
            raise AIUnavailableException(
                "AI profile enhancement is temporarily unavailable. Please retry shortly."
            ) from exc
        summary = response.data.get("summary") or (
            response.reason[0] if response.reason else profile.ai_summary
        )
        profile.ai_summary = summary
        profile.missing_skills = response.recommendations
        fields = [
            profile.headline,
            profile.bio,
            profile.location,
            profile.primary_role,
            profile.skills,
            profile.experience,
            profile.projects,
            profile.resume_url,
        ]
        profile.profile_score = round(sum(bool(value) for value in fields) / len(fields) * 100, 1)
        self.repo.db.add(
            AIReport(
                user_id=user_id, report_type="profile_enhancement", payload=response.model_dump()
            )
        )
        await self.repo.db.flush()
        await self.repo.db.refresh(profile)
        return profile

    async def upload_resume(
        self, user_id: uuid.UUID, file: UploadFile, *, background: BackgroundTasks | None = None
    ) -> tuple[str, str]:
        """Store the resume privately, then try to AI-parse it.

        Return the download URL and "processing" for queued work or the inline parse outcome.
        """
        profile = await self.repo.get_by_user_id(user_id)
        if not profile:
            raise NotFoundError("Create your professional profile first.")

        # Read file content
        # Never hold more than the size limit (+1 byte, to detect "too large") in memory.
        file_bytes = await file.read(settings.MAX_RESUME_SIZE_BYTES + 1)
        suffix = validate_resume_upload(
            file.filename, file.content_type, file_bytes, settings.MAX_RESUME_SIZE_BYTES
        )
        filename = build_private_resume_object_name(user_id, suffix)
        # From the verified file signature, never the client's header: the
        # stored type is what a download is served as (DATA-01).
        content_type = (
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            if suffix == ".docx"
            else "application/pdf"
        )

        # Upload to MinIO. The bucket is private -- callers must never get a
        # permanent, unauthenticated link to someone's resume, so only the
        # object key (not upload_file()'s public-endpoint URL) is persisted;
        # access always goes through a freshly generated, short-lived
        # presigned URL (see resume_download_url()).
        await self.storage.upload_file(
            bucket_name=settings.MINIO_BUCKET_RESUMES,
            object_name=filename,
            data=file_bytes,
            content_type=content_type,
        )

        # Update profile with the private object key; the replaced resume is removed from storage
        # (a member's old resume must not outlive the replacement).
        # A previous worker may have committed during storage I/O. Refresh before
        # assigning values so dirty tracking sees the latest draft, status and token.
        await self.repo.db.refresh(profile, with_for_update=True)
        previous = profile.resume_url
        profile.resume_url = filename
        # The draft belongs to this file. Keep member-edited profile fields intact.
        profile.parsed_resume_data = None
        # Explanations of how the old resume matched jobs go with it (F072).
        await self.repo.db.execute(
            delete(AIReport).where(
                AIReport.user_id == user_id, AIReport.report_type == "resume_match"
            )
        )
        await self.repo.db.flush()
        # The request commits before sending the response. A failed commit discards its tasks.
        if background is not None and previous and _resume_object_key(previous) != filename:
            background.add_task(
                self.storage.delete_file,
                settings.MINIO_BUCKET_RESUMES,
                _resume_object_key(previous),
            )
        # Deliberately don't log the object key (nor any resume_url derived
        # from it): the key embeds an unguessable secret token (see
        # build_private_resume_object_name) that is the only thing standing
        # between "private MinIO bucket" and "anyone with this string can
        # fetch the resume" -- treat it as a capability/secret, not a
        # loggable identifier, regardless of which kwarg name it's under.
        # Log metadata only.
        logger.info(
            "Uploaded resume for engineer",
            user_id=str(user_id),
            bucket=settings.MINIO_BUCKET_RESUMES,
            content_type=content_type,
            size_bytes=len(file_bytes),
        )

        if settings.RESUME_PARSE_IN_WORKER:
            # A-07: the worker parses it. Only the user id and this upload's token are queued
            # (never the text); a run for an older upload finds a different token and stops.
            from app.domains.tasks.service import TASK_PARSE_RESUME, TaskService

            token = uuid.uuid4().hex
            profile.resume_parse_status = "processing"
            profile.resume_parse_token = token
            profile.resume_parse_started_at = datetime.now(UTC)
            await self.repo.db.flush()
            await TaskService(self.repo.db).enqueue(
                TASK_PARSE_RESUME, {"user_id": str(user_id), "token": token}, max_attempts=2
            )
            return self.resume_download_url(profile) or filename, "processing"

        # Inline: parse inside this request, bounded by the parse budget. Never let a parsing
        # failure fail the upload itself -- the file is already safely stored at this point.
        status, parsed_data = await run_resume_parser(file_bytes, suffix, user_id)
        if parsed_data is not None:
            apply_parsed_resume(profile, parsed_data)
        profile.resume_parse_status = status
        profile.resume_parse_token = None
        await self.repo.db.flush()
        return self.resume_download_url(profile) or filename, status

    async def count_engineers(self, params: EngineerSearchQuery) -> int:
        return await self.repo.count_profiles(params)

    async def search_engineers(self, params: EngineerSearchQuery) -> Sequence[EngineerProfile]:
        return await self.repo.search(
            directory=params,
            query=params.query,
            skills=params.skills,
            min_years_exp=params.min_years_exp,
            primary_role=params.primary_role,
            location=params.location,
            is_open_to_work=params.is_open_to_work,
            skip=params.skip,
            limit=params.limit,
        )


async def run_resume_parser(
    file_bytes: bytes, suffix: str, user_id: uuid.UUID
) -> tuple[str, dict[str, Any] | None]:
    """Extract the text and AI-parse it within the budget. Writes nothing.

    Returns (status, parsed data or None); status is parsed | failed | no_text | quota_exceeded.
    """
    # PDF/DOCX parsing is CPU-bound; keep it off the event loop.
    resume_text = await asyncio.to_thread(extract_resume_text, file_bytes, suffix)
    if not resume_text:
        return "no_text", None
    try:
        # One overall budget, however many fallback models the client tries.
        parsed = await asyncio.wait_for(
            ResumeParserAgent().parse_resume_text(resume_text),
            timeout=settings.RESUME_PARSE_BUDGET_SECONDS,
        )
    except AIQuotaExceededError:
        return "quota_exceeded", None
    except Exception as exc:
        logger.warning(
            "Resume AI parsing failed; resume upload still succeeded",
            user_id=str(user_id),
            error=type(exc).__name__,
        )
        return "failed", None
    logger.info("AI-parsed resume for engineer", user_id=str(user_id))
    return "parsed", parsed


def apply_parsed_resume(profile: EngineerProfile, parsed_data: dict[str, Any]) -> None:
    """Keep the full parse as a draft; fill only empty fields, never overwrite what the member wrote."""
    profile.parsed_resume_data = parsed_data
    fields = clean_ai_profile_fields(parsed_data)
    if fields.get("headline") and not profile.headline:
        profile.headline = fields["headline"]
    if fields.get("bio") and not profile.bio:
        profile.bio = fields["bio"]
    if fields.get("skills"):
        profile.skills = _merge_skills(profile.skills or [], fields["skills"])

    for key in ("location", "primary_role"):
        value = parsed_data.get(key)
        if isinstance(value, str) and value.strip() and not getattr(profile, key):
            setattr(profile, key, " ".join(value.split())[:255])
    years = parsed_data.get("years_of_experience")
    if type(years) is int and 0 < years <= 50 and not profile.years_of_experience:
        profile.years_of_experience = years
    languages = parsed_data.get("languages")
    if isinstance(languages, list) and not profile.languages:
        profile.languages = _merge_skills([], [v for v in languages if isinstance(v, str)])
    for key, schema in (("experience", ExperienceItem), ("education", EducationItem)):
        rows = parsed_data.get(key)
        if not isinstance(rows, list) or getattr(profile, key):
            continue
        valid = []
        for row in rows[:50]:
            if not isinstance(row, dict):
                continue
            if key == "experience":
                row = {
                    **row,
                    "start_date": row.get("start_date") or "",
                    "end_date": row.get("end_date"),
                    "technologies": row.get("technologies") or [],
                }
            try:
                entry = schema.model_validate(row).model_dump()
            except ValidationError:
                continue
            required = ("company", "title") if key == "experience" else ("institution", "degree")
            if all(entry[k].strip() for k in required) and len(str(entry)) <= 10000:
                valid.append(entry)
        if valid:
            setattr(profile, key, valid)
    EngineerService._recalculate_score(profile)


def effective_parse_status(profile: EngineerProfile) -> str | None:
    """A worker run that never finished is reported as failed, so the app stops waiting."""
    started = profile.resume_parse_started_at
    if profile.resume_parse_status == "processing" and started is not None:
        started = started if started.tzinfo else started.replace(tzinfo=UTC)
        if datetime.now(UTC) - started > timedelta(minutes=settings.RESUME_PARSE_STALE_MINUTES):
            return "failed"
    return profile.resume_parse_status


async def parse_resume_job(db: AsyncSession, user_id: uuid.UUID, token: str) -> str:
    """Worker entry point (A-07). Returns the stored status, or "stale" when this run's upload
    was replaced, removed or its account deleted; a stale run writes nothing."""
    from app.domains.auth.models import User, UserRole
    from app.services.ai.metering import set_ai_actor

    profile = await db.scalar(select(EngineerProfile).where(EngineerProfile.user_id == user_id))
    if profile is None or profile.resume_parse_token != token or not profile.resume_url:
        return "stale"
    status, parsed = "failed", None
    if effective_parse_status(profile) == "processing":
        key = _resume_object_key(profile.resume_url)
        suffix = ".docx" if key.lower().endswith(".docx") else ".pdf"
        data = await get_storage().read_file(
            settings.MINIO_BUCKET_RESUMES, key, settings.MAX_RESUME_SIZE_BYTES
        )
        user = await db.get(User, user_id)
        # Attribute token use to the uploader. The parser reserves against the platform cap.
        set_ai_actor(user_id, db, unlimited=user is not None and user.role == UserRole.ADMIN)
        if data is not None:
            status, parsed = await run_resume_parser(data, suffix, user_id)
    # Re-check under a row lock: a newer upload may have arrived while the model was working.
    locked = await db.scalar(
        select(EngineerProfile)
        .where(EngineerProfile.id == profile.id)
        .with_for_update()
        # Reload from the database: the session still holds the values read before the AI call.
        .execution_options(populate_existing=True)
    )
    if locked is None or locked.resume_parse_token != token:
        await db.rollback()
        return "stale"
    # The deadline may have passed during parsing or while waiting for the lock.
    if effective_parse_status(locked) != "processing":
        status, parsed = "failed", None
    if parsed is not None:
        apply_parsed_resume(locked, parsed)
    locked.resume_parse_status = status
    locked.resume_parse_token = None
    await db.commit()
    return status
