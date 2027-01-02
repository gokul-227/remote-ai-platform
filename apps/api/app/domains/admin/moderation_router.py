import uuid
from collections.abc import Sequence
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit_event
from app.core.config import settings
from app.core.database import get_db
from app.core.schemas import OrmOut
from app.domains.admin.models import ModerationReport, RiskFlag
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
    db: AsyncSession, reports: Sequence[ModerationReport] | Sequence[RiskFlag]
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
        item.reporter_name, item.reporter_email = (
            name_of(reporter),
            reporter.email if reporter else None,
        )
        item.reviewed_by_name = name_of(who.get(r.reviewed_by_id)) if r.reviewed_by_id else None
        item.target_label, item.target_detail = targets.get(
            (r.target_type, r.target_id), (None, None)
        )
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
    # The item may already be gone (its author deleted it): closing the report is then all that is left.
    gone = False
    if data.decision == "HIDE_JOB":
        if report.target_type != "JOB":
            raise HTTPException(status_code=422, detail="HIDE_JOB requires a job report")
        job_target = await db.get(JobPost, uuid.UUID(report.target_id))
        if not job_target:
            gone = True
        else:
            job_target.is_active = False
        if job_target and job_target.company_id:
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
        else:
            gone = True
    elif data.decision == "SUSPEND_USER":
        if report.target_type != "USER":
            raise HTTPException(status_code=422, detail="SUSPEND_USER requires a user report")
        user_target = await db.get(User, uuid.UUID(report.target_id))
        if not user_target:
            gone = True
        else:
            if user_target.id == current_user.id:
                raise HTTPException(status_code=400, detail="You cannot suspend your own account")
            user_target.is_active = False
            # Same as a suspension from the user directory: every session ends now.
            user_target.sessions_revoked_at = datetime.now(UTC)
    decided_at = datetime.now(UTC)
    # A removal also settles every other open report about the same item, so the next
    # moderator never meets a report about something that is already gone.
    closing = [report]
    if data.decision != "NO_ACTION":
        closing += list(
            (
                await db.scalars(
                    select(ModerationReport).where(
                        ModerationReport.target_type == report.target_type,
                        ModerationReport.target_id == report.target_id,
                        ModerationReport.status == "OPEN",
                        ModerationReport.id != report.id,
                    )
                )
            ).all()
        )
    for r in closing:
        r.status = data.status
        r.decision = data.decision
        r.decision_note = data.note
        r.reviewed_by_id = current_user.id
        r.resolved_at = decided_at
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
    # Everyone who reported it hears the outcome (never who else reported it, nor the moderator's note).
    noun = {"POST": "post", "JOB": "job post", "USER": "account"}.get(report.target_type, "item")
    outcome = {
        "REMOVE_POST": "removed it",
        "HIDE_JOB": "hid it",
        "SUSPEND_USER": "suspended it",
    }.get(data.decision, "found it within our rules, so it stays up")
    if gone:
        outcome = "found it is no longer on the platform"
    for reporter_id in {r.reporter_id for r in closing}:
        if reporter_id not in (current_user.id, owner_id):
            await notify_user(
                db,
                reporter_id,
                "Your report was reviewed",
                f"Thanks for telling us. We reviewed the {noun} you reported and {outcome}.",
                "moderation",
            )
    await db.commit()
    await db.refresh(report)
    return report


# ── Risk flags (RAP-F-029): automatic signals for review; never an automatic action ──


class RiskFlagOut(OrmOut):
    id: uuid.UUID
    target_type: str
    target_id: str
    rule: str
    reason: str
    score: int | None = None
    status: str
    note: str | None = None
    reviewed_by_id: uuid.UUID | None = None
    created_at: datetime
    resolved_at: datetime | None = None
    target_label: str | None = None
    target_detail: str | None = None
    reviewed_by_name: str | None = None


class RiskFlagDecision(BaseModel):
    status: str = Field(pattern="^(REVIEWED|DISMISSED)$")
    note: str | None = Field(default=None, max_length=5000)


@router.get("/risk-flags", response_model=list[RiskFlagOut])
async def list_risk_flags(
    status_filter: str = Query("OPEN", alias="status", pattern="^(OPEN|DECIDED|ALL)$"),
    limit: int = Query(200, ge=1, le=500),
    current_user: User = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(RiskFlag).order_by(RiskFlag.created_at.desc(), RiskFlag.id).limit(limit)
    if status_filter == "OPEN":
        stmt = stmt.where(RiskFlag.status == "OPEN")
    elif status_filter == "DECIDED":
        stmt = stmt.where(RiskFlag.status != "OPEN")
    flags = (await db.scalars(stmt)).all()
    # Reuse the report target labels (job title, member name, start of the post).
    labels = await _targets(db, flags)
    who = await people(db, [f.reviewed_by_id for f in flags if f.reviewed_by_id])
    out = []
    for f in flags:
        item = RiskFlagOut.model_validate(f)
        item.target_label, item.target_detail = labels.get(
            (f.target_type, f.target_id), (None, None)
        )
        item.reviewed_by_name = name_of(who.get(f.reviewed_by_id)) if f.reviewed_by_id else None
        out.append(item)
    return out


async def _decide_scam_job(db: AsyncSession, flag: RiskFlag) -> str | None:
    """RAP-F-046: a job scam flag decides the job too. Dismissed (not a scam): the job is cleared and,
    if the check had hidden it, shown again. Reviewed (confirmed): the job is hidden and stays hidden."""
    from app.domains.jobs.models import JobPost
    from app.domains.jobs.scam import CLEARED, HELD, REMOVED, SCAM_RULE

    if flag.rule != SCAM_RULE or flag.target_type != "JOB":
        return None
    job_id = _uuid(flag.target_id)
    job = await db.get(JobPost, job_id) if job_id else None
    if job is None or job.is_deleted:
        return None
    if flag.status == "DISMISSED":
        if job.risk_status == HELD:
            job.is_active = True
        job.risk_status = CLEARED
        return "shown" if job.is_active else "cleared"
    job.risk_status, job.is_active = REMOVED, False
    return "hidden"


@router.patch("/risk-flags/{flag_id}", response_model=RiskFlagOut)
async def decide_risk_flag(
    flag_id: uuid.UUID,
    data: RiskFlagDecision,
    request: Request,
    current_user: User = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    """Close a flag. Any action on the member, job or post is taken separately with the usual tools."""
    flag = await db.get(RiskFlag, flag_id)
    if flag is None:
        raise HTTPException(status_code=404, detail="Risk flag not found")
    if flag.status != "OPEN":
        raise HTTPException(status_code=409, detail="This flag is already closed")
    flag.status, flag.note = data.status, data.note
    flag.reviewed_by_id, flag.resolved_at = current_user.id, datetime.now(UTC)
    job_outcome = await _decide_scam_job(db, flag)
    await record_audit_event(
        db,
        "admin.risk_flag.decision",
        flag.target_type.lower(),
        flag.target_id,
        current_user.id,
        current_user.role.value,
        {
            "flag_id": str(flag.id),
            "rule": flag.rule,
            "status": flag.status,
            "reason": data.note,
            **({"job": job_outcome} if job_outcome else {}),
        },
        request,
    )
    await db.commit()
    await db.refresh(flag)
    return RiskFlagOut.model_validate(flag)
