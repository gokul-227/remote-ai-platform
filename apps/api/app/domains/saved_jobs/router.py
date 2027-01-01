import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from pydantic import BaseModel
from sqlalchemy import ColumnElement, delete, func, or_, select, true
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.domains.auth.dependencies import get_current_user
from app.domains.auth.models import User
from app.domains.auth.staff_access import acts_as_admin
from app.domains.billing.hiring import paid_company_ids, paywall_on
from app.domains.companies.models import CompanyProfile
from app.domains.jobs.models import JobPost
from app.domains.jobs.schemas import JobPostResponse
from app.domains.saved_jobs.models import SavedJob

router = APIRouter(prefix="/saved-jobs", tags=["Saved Jobs"])


def _visible(user: User):
    """Match job detail access, including moderation and organization ownership."""
    if acts_as_admin(user):
        return true()
    owned = select(CompanyProfile.id).where(CompanyProfile.user_id == user.id)
    public: ColumnElement[bool] = JobPost.is_active.is_(True)
    if paywall_on():
        public = public & or_(
            JobPost.company_id.is_(None), JobPost.company_id.in_(paid_company_ids())
        )
    return JobPost.is_deleted.is_(False) & or_(public, JobPost.company_id.in_(owned))


class SavedOut(BaseModel):
    job_id: uuid.UUID
    saved: bool


@router.get("", response_model=list[JobPostResponse])
async def list_saved_jobs(
    response: Response,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    job_ids: list[uuid.UUID] | None = Query(None, max_length=100),
):
    query = (
        select(JobPost)
        .join(SavedJob, SavedJob.job_id == JobPost.id)
        .where(SavedJob.user_id == current_user.id, _visible(current_user))
    )
    if job_ids is not None:
        query = query.where(JobPost.id.in_(job_ids))
    response.headers["X-Total-Count"] = str(
        await db.scalar(
            select(func.count()).select_from(query.with_only_columns(JobPost.id).subquery())
        )
    )
    result = await db.execute(
        query.order_by(SavedJob.created_at.desc(), SavedJob.id.desc()).offset(skip).limit(limit)
    )
    return result.scalars().all()


@router.post("/{job_id}", status_code=status.HTTP_201_CREATED, response_model=SavedOut)
async def save_job(
    job_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    job = await db.scalar(select(JobPost.id).where(JobPost.id == job_id, _visible(current_user)))
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    existing = await db.scalar(
        select(SavedJob).where(SavedJob.user_id == current_user.id, SavedJob.job_id == job_id)
    )
    if not existing:
        db.add(SavedJob(user_id=current_user.id, job_id=job_id))
        from app.domains.analytics.service import emit_first_value

        await emit_first_value(db, current_user.id, "job_saved", current_user.created_at)
    return {"job_id": job_id, "saved": True}


@router.delete("/{job_id}", status_code=status.HTTP_204_NO_CONTENT)
async def unsave_job(
    job_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await db.execute(
        delete(SavedJob).where(SavedJob.user_id == current_user.id, SavedJob.job_id == job_id)
    )
    return None
