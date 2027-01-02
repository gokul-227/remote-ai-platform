"""Organisation membership and roles: invitations, acceptance, role changes,
removal, and the hiring endpoints honouring recruiter/admin roles."""

import pytest
from httpx import AsyncClient

from tests.org_invites import invitation_id

ORG = {
    "name": "Acme Remote",
    "industry": "Software",
    "company_size": "11-50",
    "hiring_status": "actively_hiring",
}
JOB = {
    "title": "Platform Engineer",
    "description": "Build things remotely with a small team.",
    "company_name": "Acme Remote",
    "is_remote": True,
    "job_type": "full-time",
    "skills": ["python"],
}


async def _signup(client: AsyncClient, email: str, role: str = "ENGINEER") -> dict[str, str]:
    res = await client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "x", "full_name": email.split("@")[0], "role": role},
    )
    assert res.status_code == 200, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


@pytest.mark.asyncio
async def test_team_audit_is_scoped_and_survives_member_removal(client: AsyncClient):
    owner = await _signup(client, "audit-owner@acme.example.com", "COMPANY")
    teammate = await _signup(client, "audit-member@acme.example.com")
    outsider = await _signup(client, "audit-outsider@elsewhere.example.com", "COMPANY")
    org_id = (await client.post("/api/v1/companies/me", json=ORG, headers=owner)).json()["id"]
    other_org = (await client.post("/api/v1/companies/me", json=ORG, headers=outsider)).json()["id"]
    base = f"/api/v1/organisations/{org_id}"
    invite = await client.post(
        f"{base}/members",
        json={"email": "audit-member@acme.example.com", "role": "member"},
        headers=owner,
    )
    assert invite.status_code == 202
    member_id = await invitation_id(client, teammate, org_id)
    assert (await client.get(f"{base}/audit", headers=teammate)).status_code == 404
    assert (await client.get(f"{base}/audit", headers=outsider)).status_code == 404
    assert (await client.get(f"{base}/audit")).status_code in (401, 403)
    await client.post(f"/api/v1/organisations/invitations/{member_id}/accept", headers=teammate)
    assert (await client.get(f"{base}/audit", headers=teammate)).status_code == 403
    await client.patch(f"{base}/members/{member_id}", headers=owner, json={"role": "admin"})
    admin_log = await client.get(f"{base}/audit", headers=teammate)
    assert admin_log.status_code == 200
    changed = next(e for e in admin_log.json()["events"] if e["action"] == "team.role_changed")
    assert changed["previous_role"] == "member"
    assert changed["role"] == "admin"
    assert changed["member_name"] == "audit-member"
    # A no-op role change must not create another history entry.
    await client.patch(f"{base}/members/{member_id}", headers=owner, json={"role": "admin"})
    await client.delete(f"{base}/members/{member_id}", headers=owner)
    assert (await client.get(f"{base}/audit", headers=teammate)).status_code == 404
    history = (await client.get(f"{base}/audit", headers=owner)).json()
    assert history["total"] == 4
    assert {e["action"] for e in history["events"]} == {
        "team.invited",
        "team.accepted",
        "team.role_changed",
        "team.removed",
    }
    assert "@acme" not in str(history)
    assert "payload" not in str(history)
    assert "ip_address" not in str(history)
    page = (await client.get(f"{base}/audit?limit=2", headers=owner)).json()
    next_page = (await client.get(f"{base}/audit?skip=2&limit=2", headers=owner)).json()
    assert page["has_more"] is True
    assert next_page["has_more"] is False
    assert {e["id"] for e in page["events"]}.isdisjoint(e["id"] for e in next_page["events"])
    assert (await client.get(f"/api/v1/organisations/{other_org}/audit", headers=outsider)).json()[
        "events"
    ] == []


@pytest.mark.asyncio
async def test_owner_invites_recruiter_who_can_then_hire(client: AsyncClient):
    owner = await _signup(client, "owner@acme.example.com", "COMPANY")
    recruiter = await _signup(client, "recruiter@acme.example.com")
    outsider = await _signup(client, "outsider@elsewhere.example.com")

    org = await client.post("/api/v1/companies/me", json=ORG, headers=owner)
    assert org.status_code == 201
    org_id = org.json()["id"]

    # Before membership, the recruiter has no organisation and cannot post jobs.
    assert (await client.post("/api/v1/jobs", json=JOB, headers=recruiter)).status_code == 404
    assert (
        await client.get(f"/api/v1/organisations/{org_id}/members", headers=recruiter)
    ).status_code == 404

    # Unknown email is not revealed: same answer as a real invitation; owner-only management.
    ghost = await client.post(
        f"/api/v1/organisations/{org_id}/members",
        json={"email": "ghost@nowhere.example.com", "role": "recruiter"},
        headers=owner,
    )
    assert ghost.status_code == 202
    assert (
        await client.post(
            f"/api/v1/organisations/{org_id}/members",
            json={"email": "recruiter@acme.example.com", "role": "recruiter"},
            headers=outsider,
        )
    ).status_code == 404

    invite = await client.post(
        f"/api/v1/organisations/{org_id}/members",
        json={"email": "recruiter@acme.example.com", "role": "recruiter"},
        headers=owner,
    )
    assert invite.status_code == 202
    assert invite.json() == ghost.json()
    member_id = await invitation_id(client, recruiter, org_id)

    # An invitation grants nothing until accepted.
    assert (await client.post("/api/v1/jobs", json=JOB, headers=recruiter)).status_code == 404
    mine = await client.get("/api/v1/organisations/memberships/me", headers=recruiter)
    assert [m["status"] for m in mine.json()] == ["invited"]
    # Only the invitee can accept.
    assert (
        await client.post(f"/api/v1/organisations/invitations/{member_id}/accept", headers=outsider)
    ).status_code == 404
    accepted = await client.post(
        f"/api/v1/organisations/invitations/{member_id}/accept", headers=recruiter
    )
    assert accepted.status_code == 200
    assert accepted.json()["status"] == "active"

    # Recruiter: sees the organisation, posts a job for it, reviews applicants; cannot manage members.
    me_org = await client.get("/api/v1/companies/me", headers=recruiter)
    assert me_org.status_code == 200
    assert me_org.json()["id"] == org_id
    job = await client.post("/api/v1/jobs", json=JOB, headers=recruiter)
    assert job.status_code == 201, job.text
    assert job.json()["company_id"] == org_id
    assert (await client.get("/api/v1/applications/company", headers=recruiter)).status_code == 200
    assert (
        await client.post(
            f"/api/v1/organisations/{org_id}/members",
            json={"email": "outsider@elsewhere.example.com", "role": "member"},
            headers=recruiter,
        )
    ).status_code == 403
    members = await client.get(f"/api/v1/organisations/{org_id}/members", headers=recruiter)
    assert members.status_code == 200
    assert {m["role"] for m in members.json()} == {"owner", "recruiter"}

    # Outsider still sees nothing; a plain member cannot hire.
    assert (
        await client.get(f"/api/v1/organisations/{org_id}/members", headers=outsider)
    ).status_code == 404
    demoted = await client.patch(
        f"/api/v1/organisations/{org_id}/members/{member_id}",
        json={"role": "member"},
        headers=owner,
    )
    assert demoted.status_code == 200
    assert (await client.post("/api/v1/jobs", json=JOB, headers=recruiter)).status_code == 404
    assert (await client.get("/api/v1/applications/company", headers=recruiter)).status_code == 404

    # Removal revokes everything.
    assert (
        await client.delete(f"/api/v1/organisations/{org_id}/members/{member_id}", headers=owner)
    ).status_code == 204
    assert (await client.get("/api/v1/companies/me", headers=recruiter)).status_code == 404
    assert (
        await client.get(f"/api/v1/organisations/{org_id}/members", headers=recruiter)
    ).status_code == 404


@pytest.mark.asyncio
async def test_member_can_leave_and_invitee_can_decline(client: AsyncClient):
    owner = await _signup(client, "owner2@acme.example.com", "COMPANY")
    person = await _signup(client, "person@acme.example.com")
    org_id = (await client.post("/api/v1/companies/me", json=ORG, headers=owner)).json()["id"]
    invite = await client.post(
        f"/api/v1/organisations/{org_id}/members",
        json={"email": "person@acme.example.com", "role": "admin"},
        headers=owner,
    )
    assert invite.status_code == 202
    member_id = await invitation_id(client, person, org_id)
    assert (
        await client.post(f"/api/v1/organisations/invitations/{member_id}/decline", headers=person)
    ).status_code == 204
    assert (await client.get("/api/v1/organisations/memberships/me", headers=person)).json() == []
    # Re-invite, accept, then leave on their own.
    await client.post(
        f"/api/v1/organisations/{org_id}/members",
        json={"email": "person@acme.example.com", "role": "admin"},
        headers=owner,
    )
    member_id = await invitation_id(client, person, org_id)
    await client.post(f"/api/v1/organisations/invitations/{member_id}/accept", headers=person)
    # An admin may invite others but cannot invite the owner.
    assert (
        await client.post(
            f"/api/v1/organisations/{org_id}/members",
            json={"email": "owner2@acme.example.com", "role": "member"},
            headers=person,
        )
    ).status_code == 409
    assert (
        await client.delete(f"/api/v1/organisations/{org_id}/members/{member_id}", headers=person)
    ).status_code == 204
    assert (await client.get("/api/v1/companies/me", headers=person)).status_code == 404


@pytest.mark.asyncio
async def test_team_log_records_work_done_for_the_organisation(client: AsyncClient):
    """D-21: company page edits, job posts/closures and contract offers by team members."""
    owner = await _signup(client, "work-owner@acme.example.com", "COMPANY")
    recruiter = await _signup(client, "work-recruiter@acme.example.com")
    freelancer = await _signup(client, "work-freelancer@elsewhere.example.com")
    solo = await _signup(client, "work-solo@elsewhere.example.com")
    org_id = (await client.post("/api/v1/companies/me", json=ORG, headers=owner)).json()["id"]
    base = f"/api/v1/organisations/{org_id}"
    await client.post(f"{base}/members", json={"email": "work-recruiter@acme.example.com", "role": "recruiter"}, headers=owner)
    await client.post(f"/api/v1/organisations/invitations/{await invitation_id(client, recruiter, org_id)}/accept", headers=recruiter)

    job = await client.post("/api/v1/jobs", json=JOB, headers=recruiter)
    assert job.status_code == 201, job.text
    closed = await client.patch(f"/api/v1/jobs/{job.json()['id']}", json={"is_active": False}, headers=recruiter)
    assert closed.status_code == 200, closed.text
    # Editing a closed job again is not another closure.
    await client.patch(f"/api/v1/jobs/{job.json()['id']}", json={"title": "Platform Lead"}, headers=recruiter)
    assert (await client.put("/api/v1/companies/me", json={"tagline": "Remote first"}, headers=owner)).status_code == 200
    worker_id = (await client.get("/api/v1/auth/me", headers=freelancer)).json()["id"]
    offer = await client.post(
        "/api/v1/contracts",
        json={"worker_id": worker_id, "title": "Website rebuild", "scope_description": "Rebuild the site", "rate_amount": 500},
        headers=recruiter,
    )
    assert offer.status_code == 201, offer.text
    # A member without an organisation records nothing anywhere.
    await client.post(
        "/api/v1/contracts",
        json={"worker_id": worker_id, "title": "Logo", "scope_description": "A logo", "rate_amount": 50},
        headers=solo,
    )

    events = (await client.get(f"{base}/audit", headers=owner)).json()["events"]
    work = [(e["action"], e["actor_name"], e["subject"]) for e in events if e["action"] not in (
        "team.invited", "team.accepted")]
    assert sorted(work) == sorted([
        ("team.job_posted", "work-recruiter", "Platform Engineer"),
        ("team.job_closed", "work-recruiter", "Platform Engineer"),
        ("team.company_updated", "work-owner", None),
        ("team.contract_offered", "work-recruiter", "Website rebuild"),
    ])


@pytest.mark.asyncio
async def test_hiring_summary_counts_open_jobs_and_new_applicants(client: AsyncClient):
    """Home's hiring tile: always 200; counts only the caller's organisation's open direct jobs."""
    solo = await _signup(client, "summary-solo@elsewhere.example.com")
    empty = await client.get("/api/v1/companies/me/hiring-summary", headers=solo)
    assert empty.status_code == 200, empty.text
    assert empty.json() == {"organisation": None, "open_jobs": 0, "new_applicants": 0}

    owner = await _signup(client, "summary-owner@acme.example.com", "COMPANY")
    org_id = (await client.post("/api/v1/companies/me", json=ORG, headers=owner)).json()["id"]
    open_job = (await client.post("/api/v1/jobs", json=JOB, headers=owner)).json()["id"]
    closed_job = (await client.post("/api/v1/jobs", json={**JOB, "title": "Closed role"}, headers=owner)).json()["id"]
    assert (await client.patch(f"/api/v1/jobs/{closed_job}", json={"is_active": False}, headers=owner)).status_code == 200
    applicant = await _signup(client, "summary-applicant@elsewhere.example.com")
    applied = await client.post(f"/api/v1/applications/jobs/{open_job}", json={}, headers=applicant)
    assert applied.status_code in (200, 201), applied.text

    summary = (await client.get("/api/v1/companies/me/hiring-summary", headers=owner)).json()
    assert summary == {
        "organisation": {"id": org_id, "name": ORG["name"]},
        "open_jobs": 1,
        "new_applicants": 1,
    }
    # Another organisation sees only its own numbers.
    other = await _signup(client, "summary-other@elsewhere.example.com", "COMPANY")
    await client.post("/api/v1/companies/me", json=ORG, headers=other)
    theirs = (await client.get("/api/v1/companies/me/hiring-summary", headers=other)).json()
    assert (theirs["open_jobs"], theirs["new_applicants"]) == (0, 0)


@pytest.mark.asyncio
async def test_invites_answer_alike_and_are_capped_per_organisation(client: AsyncClient, monkeypatch):
    from app.core.config import settings

    monkeypatch.setattr(settings, "ORG_INVITES_PER_DAY", 3)
    owner = await _signup(client, "cap-owner@acme.example.com", "COMPANY")
    await _signup(client, "cap-real@acme.example.com")
    org_id = (await client.post("/api/v1/companies/me", json=ORG, headers=owner)).json()["id"]
    url = f"/api/v1/organisations/{org_id}/members"
    real = await client.post(url, json={"email": "cap-real@acme.example.com"}, headers=owner)
    ghost = await client.post(url, json={"email": "cap-ghost@nowhere.example.com"}, headers=owner)
    assert (real.status_code, real.json()) == (ghost.status_code, ghost.json())
    assert real.json() == {"detail": "If they have an account, they'll get an invitation."}
    # Unknown addresses count toward the cap too, so probing is bounded.
    assert (await client.post(url, json={"email": "cap-ghost2@nowhere.example.com"}, headers=owner)).status_code == 202
    capped = await client.post(url, json={"email": "cap-ghost3@nowhere.example.com"}, headers=owner)
    assert capped.status_code == 429
    # The attempts never show up in the team history, and no email is stored.
    history = (await client.get(f"/api/v1/organisations/{org_id}/audit", headers=owner)).json()
    assert {e["action"] for e in history["events"]} == {"team.invited"}
    assert "nowhere" not in str(history)


@pytest.mark.asyncio
async def test_an_admin_can_edit_the_page_and_a_recruiter_cannot(client: AsyncClient):
    owner = await _signup(client, "owner@page.example.com", "COMPANY")
    admin = await _signup(client, "admin@page.example.com")
    recruiter = await _signup(client, "rec@page.example.com")
    org_id = (await client.post("/api/v1/companies/me", json=ORG, headers=owner)).json()["id"]
    for email, who, role in (("admin@page.example.com", admin, "admin"), ("rec@page.example.com", recruiter, "recruiter")):
        await client.post(f"/api/v1/organisations/{org_id}/members", json={"email": email, "role": role}, headers=owner)
        member_id = await invitation_id(client, who, org_id)
        assert (await client.post(f"/api/v1/organisations/invitations/{member_id}/accept", headers=who)).status_code == 200

    # Both see the organisation as theirs.
    assert (await client.get("/api/v1/companies/me", headers=recruiter)).json()["id"] == org_id
    saved = await client.put("/api/v1/companies/me", json={"description": "We build remote tools."}, headers=admin)
    assert saved.status_code == 200, saved.text
    assert saved.json()["id"] == org_id
    assert saved.json()["description"] == "We build remote tools."
    assert (await client.put("/api/v1/companies/me", json={"description": "x"}, headers=recruiter)).status_code == 404
    assert (await client.get("/api/v1/companies/me", headers=owner)).json()["description"] == "We build remote tools."
