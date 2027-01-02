"""RAP-F-051: interviews scheduled from an application; no connection needed, blocks respected, ICS valid."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from auth_support import token_for
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domains.applications.models import JobApplication
from app.domains.auth.models import User, UserRole
from app.domains.companies.models import CompanyProfile, OrganisationMember
from app.domains.jobs.models import JobPost
from app.domains.meetings.ics import _fold, meeting_ics
from app.domains.meetings.models import Meeting
from app.domains.notifications.models import Notification


async def _user(db: AsyncSession, role=UserRole.ENGINEER, name="Pat Example") -> User:
    user = User(id=uuid.uuid4(), auth_subject=str(uuid.uuid4()), email=f"u-{uuid.uuid4().hex[:6]}@example.com",
                full_name=name, role=role, is_active=True)
    db.add(user)
    await db.flush()
    return user


def h(user: User) -> dict[str, str]:
    return {"Authorization": f"Bearer {token_for(user)}"}


def _when(hours: int = 24) -> dict[str, str]:
    start = datetime.now(UTC) + timedelta(hours=hours)
    return {"starts_at": start.isoformat(), "ends_at": (start + timedelta(minutes=45)).isoformat()}


async def _setup(db: AsyncSession, status: str = "REVIEWING"):
    owner = await _user(db, UserRole.COMPANY, "Olu Owner")
    org = CompanyProfile(user_id=owner.id, name="Acme")
    db.add(org)
    await db.flush()
    mate = await _user(db, UserRole.COMPANY, "Rae Recruiter")
    db.add(OrganisationMember(company_id=org.id, user_id=mate.id, role="recruiter", status="active"))
    job = JobPost(company_id=org.id, title="Writer", slug=f"w-{uuid.uuid4().hex[:6]}", description="x",
                  company_name="Acme", source="DIRECT", skills=[])
    db.add(job)
    await db.flush()
    candidate = await _user(db, name="Cara Candidate")
    application = JobApplication(user_id=candidate.id, job_id=job.id, status=status)
    db.add(application)
    await db.commit()
    return owner, mate, candidate, application


@pytest.mark.asyncio
async def test_schedule_without_a_connection_and_both_sides_see_it(client: AsyncClient, db: AsyncSession):
    owner, mate, candidate, application = await _setup(db)
    url = f"/api/v1/applications/{application.id}/interviews"
    res = await client.post(url, headers=h(owner), json={**_when(), "teammate_ids": [str(mate.id)]})
    assert res.status_code == 201, res.text
    body = res.json()
    assert body["title"] == "Interview: Writer"
    assert body["application_id"] == str(application.id)
    assert {p["full_name"] for p in body["participants"]} == {"Cara Candidate", "Rae Recruiter"}
    note = await db.scalar(select(Notification).where(Notification.user_id == candidate.id))
    assert note is not None
    assert "interview for Writer" in note.body

    # The applicant sees it on the application and in Meetings; the organisation too.
    assert [m["id"] for m in (await client.get(url, headers=h(candidate))).json()] == [body["id"]]
    assert [m["id"] for m in (await client.get(url, headers=h(mate))).json()] == [body["id"]]
    assert body["id"] in [m["id"] for m in (await client.get("/api/v1/meetings", headers=h(candidate))).json()]
    stranger = await _user(db, UserRole.COMPANY, "Sam")
    db.add(CompanyProfile(user_id=stranger.id, name="Other"))
    await db.commit()
    assert (await client.get(url, headers=h(stranger))).status_code == 403
    assert (await client.post(url, headers=h(stranger), json=_when())).status_code == 403

    # Calendar file for an invitee; not for others.
    ics = await client.get(f"/api/v1/meetings/{body['id']}/ics", headers=h(candidate))
    assert ics.status_code == 200
    assert ics.headers["content-type"].startswith("text/calendar")
    text = ics.text
    assert text.startswith("BEGIN:VCALENDAR\r\n")
    assert text.endswith("END:VCALENDAR\r\n")
    assert "SUMMARY:Interview: Writer\r\n" in text
    assert "meet.jit.si" not in text  # the room link is only given out shortly before the start
    assert all(len(line.encode()) <= 75 for line in text.split("\r\n"))
    assert (await client.get(f"/api/v1/meetings/{body['id']}/ics", headers=h(stranger))).status_code == 404

    async def tracker_time():
        response = await client.get("/api/v1/applications/me", headers=h(candidate))
        # SQLite drops the UTC offset on aggregate timestamps.
        value = response.json()[0]["next_interview_at"]
        return value.removesuffix("Z") if value else None

    assert await tracker_time() == body["starts_at"].removesuffix("Z")
    # Reschedule and cancel through the meeting routes.
    moved = await client.patch(f"/api/v1/meetings/{body['id']}", headers=h(owner), json=_when(48))
    assert moved.status_code == 200, moved.text
    assert await tracker_time() == moved.json()["starts_at"].removesuffix("Z")
    cancelled = await client.post(f"/api/v1/meetings/{body['id']}/cancel", headers=h(owner))
    assert cancelled.json()["status"] == "CANCELLED"
    assert await tracker_time() is None
    ics = await client.get(f"/api/v1/meetings/{body['id']}/ics", headers=h(candidate))
    assert "STATUS:CANCELLED" in ics.text


@pytest.mark.asyncio
async def test_blocked_closed_and_outsider_teammates_are_refused(client: AsyncClient, db: AsyncSession):
    from app.domains.network.models import UserBlock

    owner, _mate, candidate, application = await _setup(db)
    url = f"/api/v1/applications/{application.id}/interviews"
    outsider = await _user(db, UserRole.COMPANY, "Out Sider")
    await db.commit()
    res = await client.post(url, headers=h(owner), json={**_when(), "teammate_ids": [str(outsider.id)]})
    assert res.status_code == 422
    db.add(UserBlock(blocker_id=candidate.id, blocked_id=owner.id))
    await db.commit()
    assert (await client.post(url, headers=h(owner), json=_when())).status_code == 422
    assert (await db.scalars(select(Meeting))).all() == []

    _o, _m, _c, withdrawn = await _setup(db, "WITHDRAWN")
    res = await client.post(f"/api/v1/applications/{withdrawn.id}/interviews", headers=h(_o), json=_when())
    assert res.status_code == 409
    past = {"starts_at": (datetime.now(UTC) - timedelta(hours=2)).isoformat(),
            "ends_at": (datetime.now(UTC) - timedelta(hours=1)).isoformat()}
    assert (await client.post(url, headers=h(owner), json=past)).status_code == 422


def test_ics_escapes_and_folds():
    now = datetime(2026, 12, 1, 9, 0, tzinfo=UTC)
    m = Meeting(id=uuid.uuid4(), title="Chat; with, you\\", agenda="Line 1\nLine 2 " + "é" * 60, starts_at=now,
                ends_at=now + timedelta(hours=1), status="SCHEDULED", created_at=now, updated_at=now)
    text = meeting_ics(m, "https://app.example/#meetings", now=now)
    assert "SUMMARY:Chat\\; with\\, you\\\\\r\n" in text
    assert "DTSTART:20261201T090000Z" in text
    assert "SEQUENCE:0" in text
    unfolded = text.replace("\r\n ", "")
    assert "DESCRIPTION:Line 1\\nLine 2 " + "é" * 60 in unfolded
    assert all(len(line.encode()) <= 75 for line in _fold("x" * 300).split("\r\n"))


@pytest.mark.asyncio
async def test_scheduling_moves_an_earlier_applicant_to_the_interview_step(client: AsyncClient, db: AsyncSession):
    owner, _mate, _candidate, application = await _setup(db, status="SUBMITTED")
    res = await client.post(f"/api/v1/applications/{application.id}/interviews", headers=h(owner), json=_when())
    assert res.status_code == 201, res.text
    board = (await client.get(f"/api/v1/applications/jobs/{application.job_id}/pipeline", headers=h(owner))).json()
    assert [c["stage"] for c in board["cards"] if c["application_id"] == str(application.id)] == ["interview"]
    await db.refresh(application)
    assert application.status == "SHORTLISTED"
    # Someone already further along (an offer) stays where they are.
    application.stage = "offer"
    await db.commit()
    again = await client.post(f"/api/v1/applications/{application.id}/interviews", headers=h(owner), json=_when(48))
    assert again.status_code == 201
    await db.refresh(application)
    assert application.stage == "offer"


@pytest.mark.asyncio
async def test_applying_gives_the_organisation_the_match_at_once(client: AsyncClient, db: AsyncSession):
    from app.domains.engineers.models import EngineerProfile
    from app.domains.matching.models import JobMatch

    owner, _mate, _c, application = await _setup(db)
    job = await db.get(JobPost, application.job_id)
    job.skills = ["Python"]
    pro = await _user(db, name="Pia Pro")
    db.add(EngineerProfile(user_id=pro.id, headline="Python writer", primary_role="Writer", skills=["Python"]))
    await db.commit()
    res = await client.post(f"/api/v1/applications/jobs/{job.id}", headers=h(pro), json={"cover_note": "Hello"})
    assert res.status_code == 201, res.text
    assert await db.scalar(select(JobMatch).where(JobMatch.job_id == job.id)) is not None
    rows = (await client.get("/api/v1/applications/company", headers=h(owner), params={"job_id": str(job.id)})).json()
    assert [r["match"] is not None for r in rows if r["candidate"]["full_name"] == "Pia Pro"] == [True]
