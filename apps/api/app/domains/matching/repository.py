"""
Repository pattern for AI Job Matching domain.
"""

import uuid
from collections.abc import Sequence

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.domains.engineers.models import EngineerProfile
from app.domains.jobs.diversity import WINDOW, employer_rounds
from app.domains.jobs.models import JobPost
from app.domains.matching.models import JobMatch

MIN_RECOMMENDATION_SCORE = 50.0


class MatchingRepository:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def scored_jobs(self, engineer_id: uuid.UUID) -> set[uuid.UUID]:
        result = await self.db.scalars(select(JobMatch.job_id).where(JobMatch.engineer_id == engineer_id))
        return set(result)

    async def get_by_id(self, match_id: uuid.UUID) -> JobMatch | None:
        stmt = select(JobMatch).where(JobMatch.id == match_id)
        result = await self.db.execute(stmt)
        return result.scalar_one_or_none()

    async def get_match(self, engineer_id: uuid.UUID, job_id: uuid.UUID) -> JobMatch | None:
        stmt = (
            select(JobMatch)
            .options(selectinload(JobMatch.job), selectinload(JobMatch.engineer).selectinload(EngineerProfile.user))
            .where(JobMatch.engineer_id == engineer_id, JobMatch.job_id == job_id)
        )
        result = await self.db.execute(stmt)
        return result.scalar_one_or_none()

    async def upsert_match(
        self,
        engineer_id: uuid.UUID,
        job_id: uuid.UUID,
        overall_score: float,
        skill_score: float,
        experience_score: float,
        role_score: float,
        timezone_score: float,
        availability_score: float,
        compensation_score: float,
        remote_score: float,
        reasoning: str,
        matching_skills: list,
        missing_skills: list,
    ) -> JobMatch:
        values = {
            "engineer_id": engineer_id,
            "job_id": job_id,
            "overall_score": overall_score,
            "skill_score": skill_score,
            "experience_score": experience_score,
            "role_score": role_score,
            "timezone_score": timezone_score,
            "availability_score": availability_score,
            "compensation_score": compensation_score,
            "remote_score": remote_score,
            "reasoning": reasoning,
            "matching_skills": matching_skills,
            "missing_skills": missing_skills,
            "status": "recommended",
        }
        dialect = self.db.bind.dialect.name if self.db.bind is not None else ""
        insert = pg_insert if dialect == "postgresql" else sqlite_insert
        statement = insert(JobMatch).values(**values)
        updates = {key: value for key, value in values.items() if key not in {"engineer_id", "job_id", "status"}}
        statement = statement.on_conflict_do_update(
            index_elements=[JobMatch.engineer_id, JobMatch.job_id], set_={**updates, "updated_at": func.now()}
        )
        result = await self.db.scalars(statement.returning(JobMatch).execution_options(populate_existing=True))
        return result.one()

    async def list_recommendations_for_engineer(
        self,
        engineer_id: uuid.UUID,
        min_score: float = MIN_RECOMMENDATION_SCORE,
        skip: int = 0,
        limit: int = 20,
        job_types: tuple[str, ...] | None = None,
    ) -> Sequence[JobMatch]:
        stmt = (
            select(JobMatch)
            .options(selectinload(JobMatch.job), selectinload(JobMatch.engineer).selectinload(EngineerProfile.user))
            .join(JobPost, JobPost.id == JobMatch.job_id)
            # A job hidden by moderation, closed, expired or removed after it was
            # scored must stop being recommended (MATCH-01).
            .where(
                JobMatch.engineer_id == engineer_id,
                JobMatch.overall_score >= min_score,
                JobMatch.status != "dismissed",
                JobPost.is_active.is_(True),
                JobPost.is_deleted.is_(False),
                JobPost.expired_at.is_(None),
                *([func.upper(func.replace(JobPost.job_type, "-", "_")).in_(job_types)] if job_types else []),
            )
            .order_by(JobMatch.overall_score.desc(), JobMatch.job_id)
        )
        if skip < WINDOW:
            # Mix IDs first so a three-card rail only loads three job descriptions.
            candidates = stmt.with_only_columns(JobMatch.id, JobPost.company_name).select_from(JobMatch)
            rows = (await self.db.execute(candidates.limit(max(WINDOW, skip + limit)))).all()
            page = employer_rounds(rows, lambda row: row.company_name)[skip : skip + limit]
            if not page:
                return []
            matches = await self.db.scalars(stmt.where(JobMatch.id.in_([row.id for row in page])))
            by_id = {match.id: match for match in matches}
            return [by_id[row.id] for row in page if row.id in by_id]
        return (await self.db.scalars(stmt.offset(skip).limit(limit))).all()

    async def engineer_ids_with_match(self, job_id: uuid.UUID) -> set[uuid.UUID]:
        rows = await self.db.execute(select(JobMatch.engineer_id).where(JobMatch.job_id == job_id))
        return {r[0] for r in rows}

    async def list_top_candidates_for_job(
        self, job_id: uuid.UUID, min_score: float = 60.0, skip: int = 0, limit: int = 20
    ) -> Sequence[JobMatch]:
        stmt = (
            select(JobMatch)
            .options(selectinload(JobMatch.engineer).selectinload(EngineerProfile.user), selectinload(JobMatch.job))
            .join(EngineerProfile, EngineerProfile.id == JobMatch.engineer_id)
            # A match computed while a profile was public must not keep
            # surfacing it to companies after the engineer hides it.
            .where(
                JobMatch.job_id == job_id,
                JobMatch.overall_score >= min_score,
                EngineerProfile.is_public.is_(True),
            )
            .order_by(JobMatch.overall_score.desc(), JobMatch.engineer_id)
            .offset(skip)
            .limit(limit)
        )
        result = await self.db.execute(stmt)
        return result.scalars().all()
