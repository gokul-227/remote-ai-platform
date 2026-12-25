"""
Repository pattern for Engineer Profile domain.
"""

import uuid
from collections.abc import Sequence

from sqlalchemy import Text, cast, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.domains.auth.models import User
from app.domains.engineers.models import EngineerProfile
from app.domains.engineers.schemas import (
    EngineerProfileCreate,
    EngineerProfileUpdate,
    EngineerSearchQuery,
)


class EngineerRepository:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def get_by_id(self, profile_id: uuid.UUID) -> EngineerProfile | None:
        stmt = (
            select(EngineerProfile)
            .options(selectinload(EngineerProfile.user))
            .where(EngineerProfile.id == profile_id)
        )
        result = await self.db.execute(stmt)
        return result.scalar_one_or_none()

    async def get_by_user_id(self, user_id: uuid.UUID) -> EngineerProfile | None:
        stmt = (
            select(EngineerProfile)
            .options(selectinload(EngineerProfile.user))
            .where(EngineerProfile.user_id == user_id)
        )
        result = await self.db.execute(stmt)
        return result.scalar_one_or_none()

    async def create(self, user_id: uuid.UUID, data: EngineerProfileCreate) -> EngineerProfile:
        # Copy every schema field the model has. A hand-written field list here
        # used to drop hourly_rate, availability, timezone, remote_preference,
        # languages and desired_salary_min, so new profiles silently lost them.
        # model_dump() already turns the nested experience/projects/education
        # items into plain dicts for the JSON columns.
        values = {
            key: value
            for key, value in data.model_dump().items()
            if hasattr(EngineerProfile, key) and key not in {"id", "user_id"}
        }
        profile = EngineerProfile(user_id=user_id, **values)
        self.db.add(profile)
        await self.db.flush()
        await self.db.refresh(profile)
        return profile

    async def update(
        self, profile: EngineerProfile, data: EngineerProfileUpdate
    ) -> EngineerProfile:
        update_dict = data.model_dump(exclude_unset=True)

        # Serialize nested schemas if present
        if "experience" in update_dict and update_dict["experience"] is not None:
            update_dict["experience"] = [
                item.model_dump() if hasattr(item, "model_dump") else item
                for item in update_dict["experience"]
            ]
        if "projects" in update_dict and update_dict["projects"] is not None:
            update_dict["projects"] = [
                item.model_dump() if hasattr(item, "model_dump") else item
                for item in update_dict["projects"]
            ]
        if "education" in update_dict and update_dict["education"] is not None:
            update_dict["education"] = [
                item.model_dump() if hasattr(item, "model_dump") else item
                for item in update_dict["education"]
            ]

        for field, value in update_dict.items():
            setattr(profile, field, value)

        await self.db.flush()
        await self.db.refresh(profile)
        return profile

    async def search(
        self,
        query: str | None = None,
        skills: list[str] | None = None,
        min_years_exp: int | None = None,
        primary_role: str | None = None,
        location: str | None = None,
        is_open_to_work: bool | None = None,
        skip: int = 0,
        limit: int = 20,
        directory: EngineerSearchQuery | None = None,
    ) -> Sequence[EngineerProfile]:
        stmt = self.matching_profiles(
            query, skills, min_years_exp, primary_role, location, is_open_to_work, directory
        )
        if directory and directory.sort == "rate":
            stmt = stmt.order_by(func.nullif(EngineerProfile.hourly_rate, 0).asc().nulls_last())
        elif directory and directory.sort == "experience":
            stmt = stmt.order_by(EngineerProfile.years_of_experience.desc())
        # id breaks ties so consecutive pages never overlap or skip profiles.
        stmt = (
            stmt.order_by(EngineerProfile.updated_at.desc(), EngineerProfile.id.desc())
            .offset(skip)
            .limit(limit)
        )
        result = await self.db.execute(stmt)
        return result.scalars().all()

    @staticmethod
    def matching_profiles(
        query: str | None,
        skills: list[str] | None,
        min_years_exp: int | None,
        primary_role: str | None,
        location: str | None,
        is_open_to_work: bool | None,
        directory: EngineerSearchQuery | None,
    ):
        stmt = (
            select(EngineerProfile)
            .options(selectinload(EngineerProfile.user))
            .where(EngineerProfile.is_public.is_(True))
            # Suspended or deactivated members never appear in public listings.
            .join(User, User.id == EngineerProfile.user_id)
            .where(User.is_active.is_(True), User.listed_in_directory.is_(True))
        )

        if directory:
            rate = EngineerProfile.hourly_rate
            if directory.max_rate is not None:
                stmt = stmt.where(rate > 0, rate <= directory.max_rate)
            if directory.rate_band:
                stmt = stmt.where(rate > 0)
                if directory.rate_band != "listed":
                    start = int(directory.rate_band)
                    stmt = stmt.where(rate >= start)
                    if start < 100:
                        stmt = stmt.where(rate < (60 if start == 30 else 100))
            if directory.levels:
                years = EngineerProfile.years_of_experience
                bands = {
                    "Entry": years < 3,
                    "Intermediate": years.between(3, 7),
                    "Expert": years >= 8,
                }
                stmt = stmt.where(or_(*(bands[key] for key in directory.levels.split(","))))
            if directory.timezone_region:
                region = directory.timezone_region
                stmt = stmt.where(
                    or_(
                        EngineerProfile.timezone == region,
                        EngineerProfile.timezone.startswith(region + "/", autoescape=True),
                    )
                )
            if directory.available_now:
                stmt = stmt.where(
                    EngineerProfile.is_open_to_work.is_(True),
                    func.lower(func.coalesce(EngineerProfile.availability, "")).in_(
                        ("", "immediate", "available now", "open to work", "now")
                    ),
                )

        if is_open_to_work is not None:
            stmt = stmt.where(EngineerProfile.is_open_to_work == is_open_to_work)

        if min_years_exp is not None:
            stmt = stmt.where(EngineerProfile.years_of_experience >= min_years_exp)

        if primary_role:
            stmt = stmt.where(
                func.lower(EngineerProfile.primary_role).contains(primary_role.lower())
            )

        if location:
            stmt = stmt.where(func.lower(EngineerProfile.location).contains(location.lower()))

        if skills:
            skill_filters = [
                cast(EngineerProfile.skills, Text).ilike(f'%"{skill.strip()}"%')
                for skill in skills
                if skill.strip()
            ]
            if skill_filters:
                stmt = stmt.where(or_(*skill_filters))

        if query:
            q = query.lower()
            stmt = stmt.where(
                or_(
                    func.lower(User.full_name).contains(q, autoescape=True),
                    func.lower(EngineerProfile.headline).contains(q, autoescape=True),
                    func.lower(EngineerProfile.bio).contains(q, autoescape=True),
                    func.lower(EngineerProfile.primary_role).contains(q, autoescape=True),
                    func.lower(cast(EngineerProfile.skills, Text)).contains(q, autoescape=True),
                )
            )

        return stmt

    async def count_profiles(self, params: EngineerSearchQuery) -> int:
        stmt = self.matching_profiles(
            params.query,
            params.skills,
            params.min_years_exp,
            params.primary_role,
            params.location,
            params.is_open_to_work,
            params,
        )
        return int(
            await self.db.scalar(stmt.with_only_columns(func.count(EngineerProfile.id))) or 0
        )
