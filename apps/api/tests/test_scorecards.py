"""RAP-F-052: scorecards and team notes are the organisation's; the candidate never sees them."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from auth_support import token_for
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.domains.applications.models import JobApplication
from app.domains.auth.models import User, UserRole
from app.domains.companies.models import CompanyProfile, OrganisationMember
from app.domains.jobs.models import JobPost


async def _user(db: AsyncSession, role=UserRole.ENGINEER, name="Pat Example") -> User:
    user = User(id=uuid.uuid4(), auth_subject=str(uuid.uuid4()), email=f"u-{uuid.uuid4().hex[:6]}@example.com",
                full_name=name, role=role, is_active=True)
    db.add(user)
    await db.flush()
    return user


def h(user: User) -> dict[str, str]:
    return {"Authorization": f"Bearer {token_for(user)}"}


async def _setup(client: AsyncClient, db: AsyncSession):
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
    application = JobApplication(user_id=candidate.id, job_id=job.id, status="REVIEWING")
    db.add(application)
    await db.commit()
    start = datetime.now(UTC) + timedelta(days=1)
    res = await client.post(
        f"/api/v1/applications/{application.id}/interviews",
        headers=h(owner),
        json={"starts_at": start.isoformat(), "ends_at": (start + timedelta(minutes=45)).isoformat()},
    )
    assert res.status_code == 201, res.text
    return org, owner, mate, candidate, application, res.json()["id"]


CARD = {"ratings": [{"criterion": "Communication", "score": 4}, {"criterion": "Craft", "score": 5}],
        "recommendation": "yes", "notes": "Clear writer"}


@pytest.mark.asyncio
async def test_team_sees_every_scorecard_and_candidate_none(client: AsyncClient, db: AsyncSession):
    org, owner, mate, candidate, application, meeting_id = await _setup(client, db)
    put = f"/api/v1/applications/interviews/{meeting_id}/scorecard"
    lst = f"/api/v1/applications/{application.id}/scorecards"
    assert (await client.put(put, headers=h(owner), json=CARD)).status_code == 200
    res = await client.put(put, headers=h(mate), json={**CARD, "recommendation": "strong_yes"})
    assert res.status_code == 200, res.text
    assert res.json()["mine"] is True
    assert res.json()["author_name"] == "Rae Recruiter"

    # Saving again replaces the author's own card; it does not add one.
    again = await client.put(put, headers=h(mate), json={"ratings": [{"criterion": "Craft", "score": 3}]})
    assert again.json()["id"] == res.json()["id"]
    cards = (await client.get(lst, headers=h(owner))).json()
    assert len(cards) == 2
    assert {c["author_name"]: c["mine"] for c in cards} == {"Olu Owner": True, "Rae Recruiter": False}
    assert next(c for c in cards if c["author_name"] == "Rae Recruiter")["ratings"] == [{"criterion": "Craft", "score": 3}]

    # The candidate and outsiders are refused, also through the interview's own route.
    for who in (candidate, await _user(db, UserRole.COMPANY, "Sam")):
        assert (await client.get(lst, headers=h(who))).status_code == 403
        assert (await client.put(put, headers=h(who), json=CARD)).status_code == 403
        assert (await client.get(f"/api/v1/applications/{application.id}/notes", headers=h(who))).status_code == 403
    # Nothing leaks through the routes the candidate does use.
    for url in (f"/api/v1/applications/{application.id}/interviews", "/api/v1/meetings", f"/api/v1/meetings/{meeting_id}"):
        assert "Clear writer" not in (await client.get(url, headers=h(candidate))).text

    # Removing your own card only.
    assert (await client.delete(put, headers=h(mate))).status_code == 204
    assert (await client.delete(put, headers=h(mate))).status_code == 404
    assert [c["author_name"] for c in (await client.get(lst, headers=h(mate))).json()] == ["Olu Owner"]


@pytest.mark.asyncio
async def test_applicant_inside_the_hiring_organisation_is_still_refused(client: AsyncClient, db: AsyncSession):
    org, owner, mate, candidate, application, meeting_id = await _setup(client, db)
    # The recruiter applies to their own organisation's job: their colleagues' assessment stays hidden.
    own = JobApplication(user_id=mate.id, job_id=application.job_id, status="REVIEWING")
    db.add(own)
    await db.commit()
    assert (await client.post(f"/api/v1/applications/{own.id}/notes", headers=h(owner), json={"body": "Hm"})).status_code == 201
    assert (await client.get(f"/api/v1/applications/{own.id}/notes", headers=h(mate))).status_code == 403
    assert (await client.get(f"/api/v1/applications/{own.id}/scorecards", headers=h(mate))).status_code == 403


@pytest.mark.asyncio
async def test_scorecard_validation(client: AsyncClient, db: AsyncSession):
    org, owner, mate, candidate, application, meeting_id = await _setup(client, db)
    put = f"/api/v1/applications/interviews/{meeting_id}/scorecard"
    bad = [
        {"ratings": []},
        {"ratings": [{"criterion": "A", "score": 6}]},
        {"ratings": [{"criterion": "A", "score": 0}]},
        {"ratings": [{"criterion": "   ", "score": 3}]},
        {"ratings": [{"criterion": "A", "score": 3}, {"criterion": "a", "score": 2}]},
        {"ratings": [{"criterion": "A", "score": 3}], "recommendation": "maybe"},
    ]
    for body in bad:
        assert (await client.put(put, headers=h(owner), json=body)).status_code == 422, body
    # A meeting that is not an interview has no scorecard.
    other = await client.post("/api/v1/meetings", headers=h(owner), json={
        "title": "Standup", "starts_at": (datetime.now(UTC) + timedelta(days=2)).isoformat(),
        "ends_at": (datetime.now(UTC) + timedelta(days=2, minutes=15)).isoformat()})
    if other.status_code == 201:
        res = await client.put(f"/api/v1/applications/interviews/{other.json()['id']}/scorecard", headers=h(owner), json=CARD)
        assert res.status_code == 404
    assert (await client.put(f"/api/v1/applications/interviews/{uuid.uuid4()}/scorecard", headers=h(owner), json=CARD)).status_code == 404


@pytest.mark.asyncio
async def test_team_notes(client: AsyncClient, db: AsyncSession):
    org, owner, mate, candidate, application, meeting_id = await _setup(client, db)
    url = f"/api/v1/applications/{application.id}/notes"
    first = await client.post(url, headers=h(owner), json={"body": "  Strong portfolio  "})
    assert first.status_code == 201
    assert first.json()["body"] == "Strong portfolio"
    await client.post(url, headers=h(mate), json={"body": "Ask about notice period"})
    assert (await client.post(url, headers=h(mate), json={"body": "   "})).status_code == 422
    notes = (await client.get(url, headers=h(mate))).json()
    assert {n["body"] for n in notes} == {"Strong portfolio", "Ask about notice period"}
    # Only the author removes a note.
    nid = first.json()["id"]
    assert (await client.delete(f"/api/v1/applications/notes/{nid}", headers=h(mate))).status_code == 403
    assert (await client.delete(f"/api/v1/applications/notes/{nid}", headers=h(candidate))).status_code == 403
    assert (await client.delete(f"/api/v1/applications/notes/{nid}", headers=h(owner))).status_code == 204
    assert [n["body"] for n in (await client.get(url, headers=h(owner))).json()] == ["Ask about notice period"]
