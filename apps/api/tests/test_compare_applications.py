"""RAP-F-053: compare 2-4 applicants of your own organisation; the same data as the single views."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from auth_support import token_for
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.domains.applications.models import InterviewScorecard, JobApplication
from app.domains.auth.models import User, UserRole
from app.domains.companies.models import CompanyProfile, OrganisationMember
from app.domains.engineers.models import EngineerProfile
from app.domains.jobs.models import JobPost
from app.domains.meetings.models import Meeting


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
    job = JobPost(company_id=org.id, title="Writer", slug=f"w-{uuid.uuid4().hex[:6]}", description="x",
                  company_name=name, source="DIRECT", skills=[])
    db.add(job)
    await db.flush()
    return owner, org, job


async def _applicant(db: AsyncSession, job: JobPost, name: str, rate: float) -> JobApplication:
    user = await _user(db, name=name)
    db.add(EngineerProfile(user_id=user.id, headline=f"{name} writes", skills=["Writing"], hourly_rate=rate))
    application = JobApplication(user_id=user.id, job_id=job.id, status="REVIEWING",
                                 answers=[{"question": "Notice?", "answer": f"{name}: 2 weeks"}])
    db.add(application)
    await db.flush()
    return application


@pytest.mark.asyncio
async def test_compare_shows_the_list_rows_and_scorecard_averages(client: AsyncClient, db: AsyncSession):
    owner, org, job = await _org(db, "Acme")
    a = await _applicant(db, job, "Ada", 50)
    b = await _applicant(db, job, "Bo", 70)
    mate = await _user(db, UserRole.COMPANY, "Rae")
    db.add(OrganisationMember(company_id=org.id, user_id=mate.id, role="recruiter", status="active"))
    start = datetime.now(UTC) + timedelta(days=1)
    meeting = Meeting(organizer_id=owner.id, application_id=a.id, title="Interview", starts_at=start,
                      ends_at=start + timedelta(hours=1), provider="jitsi", join_url="https://meet.jit.si/x")
    db.add(meeting)
    await db.flush()
    db.add_all([
        InterviewScorecard(application_id=a.id, meeting_id=meeting.id, author_id=owner.id,
                           ratings=[{"criterion": "Craft", "score": 4}], recommendation="yes"),
        InterviewScorecard(application_id=a.id, meeting_id=meeting.id, author_id=mate.id,
                           ratings=[{"criterion": "craft", "score": 5}], recommendation="yes"),
    ])
    await db.commit()

    res = await client.get(f"/api/v1/applications/compare?ids={b.id},{a.id}", headers=h(owner))
    assert res.status_code == 200, res.text
    rows = res.json()
    assert [r["application"]["id"] for r in rows] == [str(b.id), str(a.id)]  # the order asked for
    assert [r["candidate"]["hourly_rate"] for r in rows] == [70, 50]
    assert rows[1]["application"]["answers"] == [{"question": "Notice?", "answer": "Ada: 2 weeks"}]
    assert rows[1]["averages"] == [{"criterion": "Craft", "average": 4.5, "count": 2}]
    assert rows[1]["recommendations"] == {"yes": 2}
    assert rows[0]["scorecards"] == []

    # The same data as the organisation's list.
    listed = (await client.get(f"/api/v1/applications/company?job_id={job.id}", headers=h(owner))).json()
    by_id = {r["application"]["id"]: r for r in listed}
    for row in rows:
        single = by_id[row["application"]["id"]]
        for key in ("application", "job", "stage", "candidate", "match"):
            assert row[key] == single[key]


@pytest.mark.asyncio
async def test_compare_is_limited_to_your_organisation(client: AsyncClient, db: AsyncSession):
    owner, org, job = await _org(db, "Acme")
    a = await _applicant(db, job, "Ada", 50)
    b = await _applicant(db, job, "Bo", 70)
    other_owner, _, other_job = await _org(db, "Other")
    c = await _applicant(db, other_job, "Cy", 60)
    await db.commit()
    url = "/api/v1/applications/compare?ids="
    # Someone else's applicant mixed in: refused as a whole, nothing returned.
    assert (await client.get(f"{url}{a.id},{c.id}", headers=h(owner))).status_code == 403
    assert (await client.get(f"{url}{a.id},{b.id}", headers=h(other_owner))).status_code == 403
    # The applicant cannot compare themselves.
    applicant = await db.get(User, a.user_id)
    assert (await client.get(f"{url}{a.id},{b.id}", headers=h(applicant))).status_code == 403
    # Shape of the request.
    for ids in (f"{a.id}", f"{a.id},{a.id}", "not-an-id,x", ",".join(str(uuid.uuid4()) for _ in range(5))):
        assert (await client.get(f"{url}{ids}", headers=h(owner))).status_code == 422, ids
    assert (await client.get(f"{url}{a.id},{uuid.uuid4()}", headers=h(owner))).status_code == 404
