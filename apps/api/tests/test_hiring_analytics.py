"""RAP-F-055: recruitment analytics are aggregates of the organisation's own pipeline and match it."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from auth_support import token_for
from httpx import AsyncClient
from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession

from app.domains.applications.models import ApplicationStageEvent, JobApplication
from app.domains.auth.models import User, UserRole
from app.domains.companies.models import CompanyProfile
from app.domains.jobs.models import JobPost

URL = "/api/v1/companies/me/hiring-analytics"


async def _user(db: AsyncSession, role=UserRole.ENGINEER, name="Pat Example") -> User:
    user = User(id=uuid.uuid4(), auth_subject=str(uuid.uuid4()), email=f"u-{uuid.uuid4().hex[:6]}@example.com",
                full_name=name, role=role, is_active=True)
    db.add(user)
    await db.flush()
    return user


def h(user: User) -> dict[str, str]:
    return {"Authorization": f"Bearer {token_for(user)}"}


async def _org(db: AsyncSession, name: str):
    owner = await _user(db, UserRole.COMPANY, f"{name} Owner")
    org = CompanyProfile(user_id=owner.id, name=name)
    db.add(org)
    await db.flush()
    return owner, org


async def _job(db: AsyncSession, org: CompanyProfile, title: str) -> JobPost:
    job = JobPost(company_id=org.id, title=title, slug=f"j-{uuid.uuid4().hex[:6]}", description="x",
                  company_name=org.name, source="DIRECT", skills=[])
    db.add(job)
    await db.flush()
    return job


async def _apply(db: AsyncSession, job: JobPost, status="SUBMITTED", **kw) -> JobApplication:
    user = await _user(db)
    a = JobApplication(user_id=user.id, job_id=job.id, status=status, **kw)
    db.add(a)
    await db.flush()
    return a


@pytest.mark.asyncio
async def test_analytics_match_the_pipeline(client: AsyncClient, db: AsyncSession):
    owner, org = await _org(db, "Acme")
    writer = await _job(db, org, "Writer")
    editor = await _job(db, org, "Editor")
    hired = await _apply(db, writer)
    screened = await _apply(db, writer)
    rejected = await _apply(db, writer)
    await _apply(db, writer, status="WITHDRAWN")
    await _apply(db, editor, status="INVITED", invite_expires_at=datetime.now(UTC) + timedelta(days=7))
    await _apply(db, editor)
    _, other = await _org(db, "Other")
    await _apply(db, await _job(db, other, "Elsewhere"))
    await db.commit()

    async def move(a: JobApplication, stage: str):
        res = await client.patch(f"/api/v1/applications/{a.id}/stage", headers=h(owner), json={"stage": stage})
        assert res.status_code == 200, res.text

    for stage in ("screen", "interview", "offer", "hired"):
        await move(hired, stage)
    await move(screened, "screen")
    await move(rejected, "screen")
    await move(rejected, "rejected")
    # Make the hire take 4 days, so the median is checkable.
    created = datetime.now(UTC) - timedelta(days=4)
    await db.execute(update(JobApplication).where(JobApplication.id == hired.id).values(created_at=created))
    await db.commit()

    res = await client.get(URL, headers=h(owner))
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["totals"] == {"applications": 6, "active": 3, "hired": 1, "rejected": 1, "closed": 1}
    funnel = {f["key"]: f for f in body["funnel"]}
    assert list(funnel) == ["applied", "screen", "interview", "offer", "hired"]
    assert {k: f["reached"] for k, f in funnel.items()} == {"applied": 6, "screen": 3, "interview": 1, "offer": 1, "hired": 1}
    assert {s["key"]: s["count"] for s in body["sources"]} == {"applied": 5, "invited": 1}
    times = {t["key"]: t for t in body["time_to_stage"]}
    assert times["hired"]["count"] == 1
    assert 3.9 <= times["hired"]["median_days"] <= 4.1
    jobs = {j["title"]: j for j in body["jobs"]}
    assert set(jobs) == {"Writer", "Editor"}
    assert jobs["Writer"]["totals"]["hired"] == 1
    assert jobs["Editor"]["totals"]["applications"] == 2
    assert jobs["Editor"]["median_days_to_hire"] is None

    # Each stage's "current" equals that pipeline column, job by job.
    for job in (writer, editor):
        pipe = (await client.get(f"/api/v1/applications/jobs/{job.id}/pipeline", headers=h(owner))).json()
        one = (await client.get(URL, headers=h(owner), params={"job_id": str(job.id)})).json()
        columns = {s["key"]: sum(1 for c in pipe["cards"] if c["stage"] == s["key"]) for s in pipe["stages"]}
        assert {f["key"]: f["current"] for f in one["funnel"]} == {k: v for k, v in columns.items() if k != "rejected"}
        assert one["totals"]["rejected"] == columns["rejected"]
        assert one["totals"]["closed"] == len(pipe["closed"])


@pytest.mark.asyncio
async def test_analytics_are_scoped_to_the_organisation_and_window(client: AsyncClient, db: AsyncSession):
    owner, org = await _org(db, "Acme")
    job = await _job(db, org, "Writer")
    old = await _apply(db, job)
    db.add(ApplicationStageEvent(application_id=old.id, from_stage="applied", to_stage="screen"))
    await _apply(db, job)
    other_owner, other = await _org(db, "Other")
    other_job = await _job(db, other, "Elsewhere")
    await db.commit()
    await db.execute(update(JobApplication).where(JobApplication.id == old.id)
                     .values(created_at=datetime.now(UTC) - timedelta(days=100)))
    await db.commit()

    assert (await client.get(URL, headers=h(owner))).json()["totals"]["applications"] == 1
    assert (await client.get(URL, headers=h(owner), params={"days": 365})).json()["totals"]["applications"] == 2
    assert (await client.get(URL, headers=h(other_owner))).json()["totals"]["applications"] == 0
    # Another organisation's job, a bad window, and no organisation at all.
    assert (await client.get(URL, headers=h(owner), params={"job_id": str(other_job.id)})).status_code == 404
    assert (await client.get(URL, headers=h(owner), params={"days": 0})).status_code == 422
    assert (await client.get(URL, headers=h(owner), params={"days": 366})).status_code == 422
    nobody = await _user(db, UserRole.COMPANY, "No Org")
    await db.commit()
    assert (await client.get(URL, headers=h(nobody))).status_code == 404
    # Aggregates only: no applicant names or ids.
    text = (await client.get(URL, headers=h(owner), params={"days": 365})).text
    assert str(old.id) not in text
    assert "Pat Example" not in text
