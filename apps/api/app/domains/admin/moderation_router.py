import uuid
from collections.abc import Sequence
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit_event
from app.core.config import settings
from app.core.database import get_db
from app.core.schemas import OrmOut
from app.domains.admin.models import ModerationReport
from app.domains.admin.people import name_of, people
from app.domains.admin.repository import AdminRepository
from app.domains.auth.dependencies import get_current_user, require_role
from app.domains.auth.models import User, UserRole
from app.domains.companies.models import CompanyProfile
from app.domains.jobs.models import JobPost
from app.domains.social.models import Post
from app.services.notifications import notify_user

router = APIRouter(prefix="/moderation", tags=["Moderation"])


class ModerationReportCreate(BaseModel):
    target_type: str = Field(pattern="^(USER|JOB|POST)$")
    target_id: uuid.UUID
    reason: str = Field(min_length=5, max_length=5000)


class ModerationDecision(BaseModel):
    status: str = Field(pattern="^(RESOLVED|DISMISSED)$")
    decision: str = Field(pattern="^(HIDE_JOB|SUSPEND_USER|REMOVE_POST|NO_ACTION)$")
    note: str | None = Field(default=None, max_length=5000)


class ModerationReportOut(OrmOut):
    id: uuid.UUID | None = None
    reporter_id: uuid.UUID | None = None
    target_type: str | None = None
    target_id: str | None = None
    reason: str | None = None
    status: str | None = None
    decision: str | None = None
    decision_note: str | None = None
    reviewed_by_id: uuid.UUID | None = None
    created_at: datetime | None = None
    resolved_at: datetime | None = None


class StaffModerationReportOut(ModerationReportOut):
    """The staff queue: what was reported, by whom, and who decided."""

    reporter_name: str | None = None
    reporter_email: str | None = None
    reviewed_by_name: str | None = None
    # Job title, member name or the start of the post; None once the item is gone.
    target_label: str | None = None
    target_detail: str | None = None


def _uuid(value: str) -> uuid.UUID | None:
    try:
        return uuid.UUID(value)
    except ValueError:
        return None


async def _targets(
    db: AsyncSession, reports: Sequence[ModerationReport]
) -> dict[tuple[str, str], tuple[str, str | None]]:
    """(type, id) -> (label, detail) for the reported items that still exist."""
    ids: dict[str, set[uuid.UUID]] = {"JOB": set(), "USER": set(), "POST": set()}
    for r in reports:
        target = _uuid(r.target_id)
        if target and r.target_type in ids:
            ids[r.target_type].add(target)
    out: dict[tuple[str, str], tuple[str, str | None]] = {}
    for uid, user in (await people(db, ids["USER"])).items():
        out["USER", str(uid)] = (name_of(user) or user.email, user.email)
    if ids["JOB"]:
        jobs = select(JobPost.id, JobPost.title, JobPost.company_name)
        for jid, title, company in (await db.execute(jobs.where(JobPost.id.in_(ids["JOB"])))).all():
            out["JOB", str(jid)] = (title, company)
    if ids["POST"]:
        posts = (
            await db.execute(
                select(Post.id, Post.content, User.full_name)
                .join(User, User.id == Post.author_id)
                .where(Post.id.in_(ids["POST"]))
            )
        ).all()
        for pid, content, author in posts:
            text = " ".join((content or "").split())
            label = f"{text[:139]}…" if len(text) > 140 else text
            out["POST", str(pid)] = (label or "Post without text", author)
    return out


@router.post("/reports", status_code=status.HTTP_201_CREATED, response_model=ModerationReportOut)
async def create_report(
    data: ModerationReportCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if data.target_type == "USER":
        user_target = await db.get(User, data.target_id)
        if not user_target or user_target.id == current_user.id:
            raise HTTPException(status_code=404, detail="Report target not found")
    elif data.target_type == "POST":
        post_target = await db.get(Post, data.target_id)
        if not post_target or post_target.author_id == current_user.id:
            raise HTTPException(status_code=404, detail="Report target not found")
    else:
        job_target = await db.get(JobPost, data.target_id)
        if not job_target:
            raise HTTPException(status_code=404, detail="Report target not found")
    existing = await db.scalar(
        select(ModerationReport).where(
            ModerationReport.reporter_id == current_user.id,
            ModerationReport.target_type == data.target_type,
            ModerationReport.target_id == str(data.target_id),
            ModerationReport.status == "OPEN",
        )
    )
    if existing:
        raise HTTPException(
            status_code=409, detail="You already have an open report for this target"
        )
    report = ModerationReport(
        reporter_id=current_user.id,
        target_type=data.target_type,
        target_id=str(data.target_id),
        reason=data.reason,
    )
    db.add(report)
    await db.flush()
    return report


@router.get("/reports", response_model=list[StaffModerationReportOut])
async def list_reports(
    current_user: User = Depends(require_role(UserRole.ADMIN)), db: AsyncSession = Depends(get_db)
):
    reports = (
        (await db.execute(select(ModerationReport).order_by(ModerationReport.created_at.desc())))
        .scalars()
        .all()
    )
    who = await people(db, [i for r in reports for i in (r.reporter_id, r.reviewed_by_id)])
    targets = await _targets(db, reports)
    out = []
    for r in reports:
        item = StaffModerationReportOut.model_validate(r)
        reporter = who.get(r.reporter_id)
        item.reporter_name, item.reporter_email = name_of(reporter), reporter.email if reporter else None
        item.reviewed_by_name = name_of(who.get(r.reviewed_by_id)) if r.reviewed_by_id else None
        item.target_label, item.target_detail = targets.get((r.target_type, r.target_id), (None, None))
        out.append(item)
    return out


@router.patch("/reports/{report_id}", response_model=ModerationReportOut)
async def decide_report(
    report_id: uuid.UUID,
    data: ModerationDecision,
    request: Request,
    current_user: User = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    report = await db.get(ModerationReport, report_id)
    if not report:
        raise HTTPException(status_code=404, detail="Moderation report not found")
    if report.status != "OPEN":
        raise HTTPException(status_code=409, detail="Moderation report is already closed")
    # Who to tell about the decision (never the reporter's identity or the
    # moderator's internal note), with what happened and how to appeal.
    owner_id: uuid.UUID | None = None
    what = ""
    if data.decision == "HIDE_JOB":
        if report.target_type != "JOB":
            raise HTTPException(status_code=422, detail="HIDE_JOB requires a job report")
        job_target = await db.get(JobPost, uuid.UUID(report.target_id))
        if not job_target:
            raise HTTPException(status_code=404, detail="Reported job no longer exists")
        job_target.is_active = False
        if job_target.company_id:
            owner_id = await db.scalar(
                select(CompanyProfile.user_id).where(CompanyProfile.id == job_target.company_id)
            )
            what = f"Your job post “{job_target.title}” was hidden"
    elif data.decision == "REMOVE_POST":
        if report.target_type != "POST":
            raise HTTPException(status_code=422, detail="REMOVE_POST requires a post report")
        post_target = await db.get(Post, uuid.UUID(report.target_id))
        if post_target:
            owner_id, what = post_target.author_id, "Your post was removed"
            await db.delete(post_target)
    elif data.decision == "SUSPEND_USER":
        if report.target_type != "USER":
            raise HTTPException(status_code=422, detail="SUSPEND_USER requires a user report")
        user_target = await db.get(User, uuid.UUID(report.target_id))
        if not user_target:
            raise HTTPException(status_code=404, detail="Reported user no longer exists")
        if user_target.id == current_user.id:
            raise HTTPException(status_code=400, detail="You cannot suspend your own account")
        user_target.is_active = False
        # Same as a suspension from the user directory: every session ends now.
        user_target.sessions_revoked_at = datetime.now(UTC)
    report.status = data.status
    report.decision = data.decision
    report.decision_note = data.note
    report.reviewed_by_id = current_user.id
    report.resolved_at = datetime.now(UTC)
    await AdminRepository(db).log_activity(
        current_user.id,
        "MODERATION_DECISION",
        report.target_type,
        report.target_id,
        {"report_id": str(report.id), "status": report.status, "decision": report.decision},
    )
    await record_audit_event(
        db,
        "admin.moderation.decision",
        report.target_type.lower(),
        report.target_id,
        current_user.id,
        current_user.role.value,
        {
            "report_id": str(report.id),
            "status": report.status,
            "decision": report.decision,
            "reason": data.note,
        },
        request,
    )
    if owner_id is not None and owner_id != current_user.id:
        await notify_user(
            db,
            owner_id,
            "A moderator reviewed your content",
            f"{what} after a review under our acceptable use rules. If you think this was a mistake, "
            f"write to {settings.SUPPORT_EMAIL} to appeal.",
            "moderation",
        )
    await db.commit()
    await db.refresh(report)
    return report
