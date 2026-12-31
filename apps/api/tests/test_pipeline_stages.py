"""RAP-F-050: hiring pipeline stages with history; the professional sees only the coarse status."""

import uuid

import pytest
from auth_support import token_for
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.domains.applications.models import JobApplication
from app.domains.applications.pipeline import effective_stage
from app.domains.auth.models import User, UserRole
from app.domains.companies.models import CompanyProfile
from app.domains.jobs.models import JobPost


async def _user(db: AsyncSession, role=UserRole.ENGINEER, name="Pat Example") -> User:
    user = User(id=uuid.uuid4(), auth_subject=str(uuid.uuid4()), email=f"u-{uuid.uuid4().hex[:6]}@example.com",
                full_name=name, role=role, is_active=True)
    db.add(user)
    await db.flush()
    return user


async def _setup(db: AsyncSession):
    owner = await _user(db, UserRole.COMPANY, "Olu Owner")
    org = CompanyProfile(user_id=owner.id, name="Acme")
    db.add(org)
    await db.flush()
    job = JobPost(company_id=org.id, title="Writer", slug=f"w-{uuid.uuid4().hex[:6]}", description="x",
                  company_name="Acme", source="DIRECT", skills=[])
    db.add(job)
    await db.flush()
    apps = {}
    for status in ("SUBMITTED", "REVIEWING", "SHORTLISTED", "ACCEPTED", "WITHDRAWN", "INVITED"):
        candidate = await _user(db, name=f"Cand {status.title()}")
        a = JobApplication(user_id=candidate.id, job_id=job.id, status=status)
        db.add(a)
        apps[status] = (a, candidate)
    await db.commit()
    return owner, job, apps


def h(user: User) -> dict[str, str]:
    return {"Authorization": f"Bearer {token_for(user)}"}


def test_old_statuses_map_to_stages():
    job = JobPost(title="x", slug="x", description="x", company_name="x", source="DIRECT")
    stage = lambda status: effective_stage(JobApplication(status=status), job)  # noqa: E731
    assert [stage(s) for s in ("SUBMITTED", "APPLIED", "INVITED", "REVIEWING", "SHORTLISTED", "ACCEPTED", "REJECTED")] == [
        "applied", "applied", "applied", "screen", "interview", "hired", "rejected"
    ]
    assert stage("WITHDRAWN") is None
    job.stages = [{"key": "call", "label": "Phone call"}, {"key": "task", "label": "Take-home"}]
    assert stage("REVIEWING") == "call"
    assert stage("SHORTLISTED") == "task"


@pytest.mark.asyncio
async def test_existing_applications_appear_in_the_right_stage_and_moves_are_recorded(client: AsyncClient, db: AsyncSession):
    owner, job, apps = await _setup(db)
    res = await client.get(f"/api/v1/applications/jobs/{job.id}/pipeline", headers=h(owner))
    assert res.status_code == 200, res.text
    body = res.json()
    assert [s["key"] for s in body["stages"]] == ["applied", "screen", "interview", "offer", "hired", "rejected"]
    by_name = {c["full_name"]: c["stage"] for c in body["cards"]}
    assert by_name == {"Cand Submitted": "applied", "Cand Reviewing": "screen", "Cand Shortlisted": "interview",
                       "Cand Accepted": "hired", "Cand Invited": "applied"}
    assert [c["full_name"] for c in body["closed"]] == ["Cand Withdrawn"]

    app, candidate = apps["SUBMITTED"]
    url = f"/api/v1/applications/{app.id}/stage"
    moved = await client.patch(url, headers=h(owner), json={"stage": "interview", "note": "Strong portfolio"})
    assert moved.json() == {"application_id": str(app.id), "stage": "interview", "status": "SHORTLISTED"}
    # Back to screening: the stage moves, the professional's status does not go backwards.
    back = await client.patch(url, headers=h(owner), json={"stage": "screen"})
    assert back.json()["status"] == "SHORTLISTED"
    hist = (await client.get(f"/api/v1/applications/{app.id}/stage-history", headers=h(owner))).json()
    assert [(e["from_stage"], e["to_stage"], e["note"], e["actor_name"]) for e in hist] == [
        ("applied", "interview", "Strong portfolio", "Olu Owner"),
        ("interview", "screen", None, "Olu Owner"),
    ]
    # The professional sees the coarse status only, never the stage or its history.
    mine = (await client.get("/api/v1/applications/me", headers=h(candidate))).json()
    assert mine[0]["application"]["status"] == "SHORTLISTED"
    assert "stage" not in mine[0]["application"]
    assert (await client.get(f"/api/v1/applications/{app.id}/stage-history", headers=h(candidate))).status_code == 403
    hired = await client.patch(url, headers=h(owner), json={"stage": "hired"})
    assert hired.json()["status"] == "ACCEPTED"
    assert (await client.patch(url, headers=h(owner), json={"stage": "screen"})).status_code == 409

    for status in ("WITHDRAWN", "INVITED"):
        a, _ = apps[status]
        res = await client.patch(f"/api/v1/applications/{a.id}/stage", headers=h(owner), json={"stage": "screen"})
        assert res.status_code == 409
    a, _ = apps["REVIEWING"]
    assert (await client.patch(f"/api/v1/applications/{a.id}/stage", headers=h(owner), json={"stage": "nope"})).status_code == 422
    # The list for the organisation carries the stage.
    listed = (await client.get(f"/api/v1/applications/company?job_id={job.id}", headers=h(owner))).json()
    assert {x["candidate"]["full_name"]: x["stage"] for x in listed}["Cand Accepted"] == "hired"


@pytest.mark.asyncio
async def test_only_the_organisation_and_custom_stages(client: AsyncClient, db: AsyncSession):
    owner, job, apps = await _setup(db)
    stranger = await _user(db, UserRole.COMPANY, "Sam Stranger")
    db.add(CompanyProfile(user_id=stranger.id, name="Other Co"))
    await db.commit()
    a, _ = apps["REVIEWING"]
    assert (await client.get(f"/api/v1/applications/jobs/{job.id}/pipeline", headers=h(stranger))).status_code == 403
    assert (await client.patch(f"/api/v1/applications/{a.id}/stage", headers=h(stranger), json={"stage": "offer"})).status_code == 403

    url = f"/api/v1/applications/jobs/{job.id}/stages"
    # Removing a stage that still holds applications is refused.
    refused = await client.put(url, headers=h(owner), json={"working": [{"key": "screen", "label": "Screen"}]})
    assert refused.status_code == 409
    assert "interview" in refused.json()["detail"]
    bad = await client.put(url, headers=h(owner), json={"working": [{"key": "hired", "label": "x"}]})
    assert bad.status_code == 422
    ok = await client.put(url, headers=h(owner), json={"working": [
        {"key": "screen", "label": "Phone screen"}, {"key": "interview", "label": "Panel"}, {"key": "task", "label": "Task"}]})
    assert [s["label"] for s in ok.json()] == ["Applied", "Phone screen", "Panel", "Task", "Hired", "Rejected"]
    moved = await client.patch(f"/api/v1/applications/{a.id}/stage", headers=h(owner), json={"stage": "task"})
    assert moved.json()["status"] == "SHORTLISTED"


@pytest.mark.asyncio
async def test_the_status_endpoint_records_the_move(client: AsyncClient, db: AsyncSession):
    owner, job, apps = await _setup(db)
    a, _ = apps["SUBMITTED"]
    res = await client.patch(f"/api/v1/applications/{a.id}/status", headers=h(owner), json={"status": "REVIEWING"})
    assert res.status_code == 200, res.text
    hist = (await client.get(f"/api/v1/applications/{a.id}/stage-history", headers=h(owner))).json()
    assert [(e["from_stage"], e["to_stage"]) for e in hist] == [("applied", "screen")]
