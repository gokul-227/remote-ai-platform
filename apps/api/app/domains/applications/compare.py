"""Candidate comparison (RAP-F-053).

    GET /applications/compare?ids=<id>,<id>[,<id>,<id>]

Two to four applications of the caller's organisation side by side: each is exactly the row the
organisation's application list shows (match breakdown, skills, rate, screening answers, stage), plus the
team's scorecards (RAP-F-052) and their average per criterion. Every id must pass the same checks as the
single views: a hiring role of the job's organisation who is not the applicant.
"""

import uuid
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.domains.applications.models import JobApplication
from app.domains.applications.router import company_application_row
from app.domains.applications.schemas import CompanyApplicationOut
from app.domains.applications.scorecards import ScorecardOut, _scorecards, _team_application
from app.domains.auth.dependencies import require_role
from app.domains.auth.models import User, UserRole
from app.domains.engineers.models import EngineerProfile
from app.domains.jobs.models import JobPost
from app.domains.matching.models import JobMatch

router = APIRouter(prefix="/applications", tags=["Applications"])

MIN_COMPARE, MAX_COMPARE = 2, 4


class CriterionAverage(BaseModel):
    criterion: str
    average: float
    count: int


class ComparedApplication(CompanyApplicationOut):
    scorecards: list[ScorecardOut]
    averages: list[CriterionAverage]
    recommendations: dict[str, int]


def _averages(cards: list[ScorecardOut]) -> list[CriterionAverage]:
    totals: dict[str, list[int]] = {}
    names: dict[str, str] = {}
    for card in cards:
        for r in card.ratings:
            key = r.criterion.lower()
            names.setdefault(key, r.criterion)
            totals.setdefault(key, []).append(r.score)
    return [
        CriterionAverage(criterion=names[k], average=round(sum(v) / len(v), 1), count=len(v))
        for k, v in totals.items()
    ]


def _parse_ids(raw: str) -> list[uuid.UUID]:
    try:
        ids = [uuid.UUID(part.strip()) for part in raw.split(",") if part.strip()]
    except ValueError as exc:
        raise HTTPException(422, "ids must be application ids separated by commas") from exc
    if len(set(ids)) != len(ids):
        raise HTTPException(422, "Each application once")
    if not MIN_COMPARE <= len(ids) <= MAX_COMPARE:
        raise HTTPException(422, f"Compare {MIN_COMPARE} to {MAX_COMPARE} applications")
    return ids


@router.get("/compare", response_model=list[ComparedApplication])
async def compare_applications(
    ids: str = Query(..., max_length=200, description="2 to 4 application ids, comma separated"),
    user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    wanted = _parse_ids(ids)
    for application_id in wanted:  # 404/403 exactly as the single views answer
        await _team_application(db, user, application_id)
    rows = (
        await db.execute(
            select(JobApplication, JobPost, User, EngineerProfile, JobMatch)
            .join(JobPost, JobPost.id == JobApplication.job_id)
            .join(User, User.id == JobApplication.user_id)
            .outerjoin(EngineerProfile, EngineerProfile.user_id == User.id)
            .outerjoin(
                JobMatch,
                (JobMatch.engineer_id == EngineerProfile.id) & (JobMatch.job_id == JobPost.id),
            )
            .where(JobApplication.id.in_(wanted))
        )
    ).all()
    by_id = {row[0].id: row for row in rows}
    out: list[dict[str, Any]] = []
    for application_id in wanted:
        application, job, applicant, profile, match = by_id[application_id]
        cards = await _scorecards(db, user, application_id)
        recommendations: dict[str, int] = {}
        for card in cards:
            if card.recommendation:
                recommendations[card.recommendation] = (
                    recommendations.get(card.recommendation, 0) + 1
                )
        out.append(
            {
                **company_application_row(application, job, applicant, profile, match),
                "scorecards": cards,
                "averages": _averages(cards),
                "recommendations": recommendations,
            }
        )
    return out
