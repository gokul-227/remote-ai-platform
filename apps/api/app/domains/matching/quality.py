"""Match quality from members' own actions (A-10).

There is no labelled evaluation set, so quality is read from what members do with the matches they
are shown: saving or applying to the job is positive, "Not relevant" (status `dismissed`) is negative.
Grouped by the score band the match had, a useful score shows more positive and fewer dismissals as the
band rises. Aggregates only; staff see no member or job.
"""

from typing import Any

from pydantic import BaseModel
from sqlalchemy import and_, case, exists, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domains.applications.models import JobApplication
from app.domains.engineers.models import EngineerProfile
from app.domains.matching.models import JobMatch
from app.domains.saved_jobs.models import SavedJob

BANDS = ((0, 40), (40, 60), (60, 80), (80, 101))


class MatchQualityBand(BaseModel):
    band: str
    shown: int
    saved: int
    applied: int
    positive: int  # saved or applied (either)
    dismissed: int


async def match_quality(db: AsyncSession) -> list[MatchQualityBand]:
    user = EngineerProfile.user_id
    saved = exists().where(and_(SavedJob.user_id == user, SavedJob.job_id == JobMatch.job_id))
    applied = exists().where(and_(JobApplication.user_id == user, JobApplication.job_id == JobMatch.job_id))
    band = case(*[(JobMatch.overall_score < hi, lo) for lo, hi in BANDS], else_=80)

    def count(cond: Any) -> Any:
        return func.sum(case((cond, 1), else_=0))

    rows = (
        await db.execute(
            select(
                band, func.count(), count(saved), count(applied), count(or_(saved, applied)),
                count(JobMatch.status == "dismissed"),
            )
            .join(EngineerProfile, EngineerProfile.id == JobMatch.engineer_id)
            .group_by(band)
        )
    ).all()
    by = {int(r[0]): r for r in rows}
    out = []
    for lo, hi in BANDS:
        r = by.get(lo)
        out.append(
            MatchQualityBand(
                band=f"{lo}–{min(hi, 100)}",
                shown=int(r[1]) if r else 0,
                saved=int(r[2] or 0) if r else 0,
                applied=int(r[3] or 0) if r else 0,
                positive=int(r[4] or 0) if r else 0,
                dismissed=int(r[5] or 0) if r else 0,
            )
        )
    return out
