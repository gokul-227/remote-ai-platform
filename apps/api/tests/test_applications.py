import uuid

import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_application_status_lifecycle(client: AsyncClient):
    registered = await client.post("/api/v1/auth/register", json={
        "email": "applicant@example.com",
        "password": "secure-pass",
        "full_name": "Applicant",
        "role": "ENGINEER",
    })
    assert registered.status_code == 200
    headers = {"Authorization": f"Bearer {registered.json()['access_token']}"}

    # Applications are only accepted for postings an organisation owns here.
    org = await client.post("/api/v1/auth/register", json={
        "email": "lifecycle-org@example.com",
        "password": "secure-pass",
        "full_name": "Lifecycle Org",
        "role": "COMPANY",
    })
    org_headers = {"Authorization": f"Bearer {org.json()['access_token']}"}
    company = await client.post("/api/v1/companies/me", headers=org_headers, json={"name": "Test Company"})
    assert company.status_code == 201

    from conftest import TestingSessionLocal

    from app.domains.jobs.models import JobPost

    async with TestingSessionLocal() as db:
        job = JobPost(
            company_id=uuid.UUID(company.json()["id"]),
            title="Python Engineer",
            slug="python-engineer-application-test",
            description="Build APIs",
            company_name="Test Company",
            is_remote=True,
            skills=["Python"],
        )
        db.add(job)
        await db.commit()
        job_id = str(job.id)

    applied = await client.post(f"/api/v1/applications/jobs/{job_id}", headers=headers, json={"cover_note": "Interested"})
    assert applied.status_code == 201
    assert applied.json()["status"] == "SUBMITTED"
    application_id = applied.json()["id"]

    # A-15: My applications carries the public job, never its internal columns.
    [mine] = (await client.get("/api/v1/applications/me", headers=headers)).json()
    assert set(mine) == {"application", "job", "next_interview_at"}
    assert mine["next_interview_at"] is None
    assert mine["application"]["id"] == application_id
    assert mine["job"]["title"] == "Python Engineer"
    assert not {"dedup_key", "is_deleted", "deleted_at", "last_seen_at"} & set(mine["job"])

    withdrawn = await client.patch(f"/api/v1/applications/{application_id}/withdraw", headers=headers)
    assert withdrawn.status_code == 200
    assert withdrawn.json()["status"] == "WITHDRAWN"

    second_withdraw = await client.patch(f"/api/v1/applications/{application_id}/withdraw", headers=headers)
    assert second_withdraw.status_code == 409

    # Changing your mind works: the same application starts again, counted as one applicant.
    again = await client.post(f"/api/v1/applications/jobs/{job_id}", headers=headers, json={"cover_note": "Back"})
    assert again.status_code == 201, again.text
    assert again.json()["id"] == application_id
    assert (again.json()["status"], again.json()["cover_note"]) == ("SUBMITTED", "Back")
    twice = await client.post(f"/api/v1/applications/jobs/{job_id}", headers=headers, json={})
    assert twice.status_code == 409
    async with TestingSessionLocal() as db:
        assert (await db.get(JobPost, uuid.UUID(job_id))).applicant_count == 1


@pytest.mark.asyncio
async def test_company_can_review_owned_job_application(client: AsyncClient):
    company_registered = await client.post("/api/v1/auth/register", json={
        "email": "reviewer@example.com",
        "password": "secure-pass",
        "full_name": "Hiring Company",
        "role": "COMPANY",
    })
    company_headers = {"Authorization": f"Bearer {company_registered.json()['access_token']}"}
    company_profile = await client.post("/api/v1/companies/me", headers=company_headers, json={"name": "Hiring Labs"})
    assert company_profile.status_code == 201

    engineer_registered = await client.post("/api/v1/auth/register", json={
        "email": "candidate@example.com",
        "password": "secure-pass",
        "full_name": "Candidate Engineer",
        "role": "ENGINEER",
    })
    engineer_headers = {"Authorization": f"Bearer {engineer_registered.json()['access_token']}"}
    profile = await client.post(
        "/api/v1/engineers/me",
        headers=engineer_headers,
        json={"headline": "Candidate Engineer", "skills": ["Python"]},
    )
    assert profile.status_code == 201
    profile_id = profile.json()["id"]

    from conftest import TestingSessionLocal
    from sqlalchemy import select

    from app.domains.companies.models import CompanyProfile
    from app.domains.jobs.models import JobPost

    async with TestingSessionLocal() as db:
        company = await db.scalar(select(CompanyProfile).where(CompanyProfile.name == "Hiring Labs"))
        job = JobPost(
            company_id=company.id,
            title="Reviewable Engineer",
            slug="reviewable-engineer",
            description="Build APIs",
            company_name="Hiring Labs",
            is_remote=True,
            skills=["Python"],
        )
        db.add(job)
        await db.commit()
        job_id = str(job.id)

    applied = await client.post(f"/api/v1/applications/jobs/{job_id}", headers=engineer_headers, json={})
    assert applied.status_code == 201
    application_id = applied.json()["id"]

    invited = await client.post(f"/api/v1/applications/jobs/{job_id}/invite/{profile_id}", headers=company_headers)
    assert invited.status_code == 201
    # They already applied: the application stays in the queue instead of turning into an invitation.
    assert invited.json()["status"] == "SUBMITTED"

    company_list = await client.get("/api/v1/applications/company", headers=company_headers)
    assert company_list.status_code == 200
    assert company_list.json()[0]["candidate"]["full_name"] == "Candidate Engineer"

    reviewing = await client.patch(
        f"/api/v1/applications/{application_id}/status",
        headers=company_headers,
        json={"status": "REVIEWING"},
    )
    assert reviewing.status_code == 200
    assert reviewing.json()["status"] == "REVIEWING"

    invalid = await client.patch(
        f"/api/v1/applications/{application_id}/status",
        headers=company_headers,
        json={"status": "ACCEPTED"},
    )
    assert invalid.status_code == 409


async def _company_job_and_engineer(client: AsyncClient, tag: str):
    company = await client.post("/api/v1/auth/register", json={"email": f"co-{tag}@example.com", "password": "secure-pass", "full_name": f"Co {tag}", "role": "COMPANY"})
    company_headers = {"Authorization": f"Bearer {company.json()['access_token']}"}
    await client.post("/api/v1/companies/me", headers=company_headers, json={"name": f"Invite Labs {tag}"})
    engineer = await client.post("/api/v1/auth/register", json={"email": f"eng-{tag}@example.com", "password": "secure-pass", "full_name": f"Eng {tag}", "role": "ENGINEER"})
    engineer_headers = {"Authorization": f"Bearer {engineer.json()['access_token']}"}
    profile_id = (await client.post("/api/v1/engineers/me", headers=engineer_headers, json={"headline": "Engineer", "skills": ["Go"]})).json()["id"]

    from conftest import TestingSessionLocal
    from sqlalchemy import select

    from app.domains.companies.models import CompanyProfile
    from app.domains.jobs.models import JobPost

    async with TestingSessionLocal() as db:
        co = await db.scalar(select(CompanyProfile).where(CompanyProfile.name == f"Invite Labs {tag}"))
        job = JobPost(company_id=co.id, title=f"Invited role {tag}", slug=f"invited-role-{tag}", description="x", company_name=co.name, is_remote=True, skills=["Go"])
        db.add(job)
        await db.commit()
        job_id = str(job.id)
    return company_headers, engineer_headers, profile_id, job_id


@pytest.mark.asyncio
async def test_engineer_accepts_invitation_and_company_is_notified(client: AsyncClient):
    company_headers, engineer_headers, profile_id, job_id = await _company_job_and_engineer(client, "accept")
    invited = await client.post(f"/api/v1/applications/jobs/{job_id}/invite/{profile_id}", headers=company_headers)
    assert invited.status_code == 201
    notes = (await client.get("/api/v1/notifications", headers=engineer_headers)).json()
    assert any(n["kind"] == "application_invite" for n in notes)

    accepted = await client.patch(f"/api/v1/applications/{invited.json()['id']}/respond", headers=engineer_headers, json={"accept": True, "note": "Keen!"})
    assert accepted.status_code == 200
    assert accepted.json()["status"] == "REVIEWING"
    assert accepted.json()["cover_note"] == "Keen!"
    company_notes = (await client.get("/api/v1/notifications", headers=company_headers)).json()
    assert any(n["title"] == "Invitation accepted" for n in company_notes)

    # Answering twice, or re-inviting a candidate already under review, changes nothing.
    again = await client.patch(f"/api/v1/applications/{invited.json()['id']}/respond", headers=engineer_headers, json={"accept": False})
    assert again.status_code == 409
    reinvite = await client.post(f"/api/v1/applications/jobs/{job_id}/invite/{profile_id}", headers=company_headers)
    assert reinvite.json()["status"] == "REVIEWING"


@pytest.mark.asyncio
async def test_engineer_declines_invitation_and_only_owner_can_respond(client: AsyncClient):
    company_headers, engineer_headers, profile_id, job_id = await _company_job_and_engineer(client, "decline")
    invited = await client.post(f"/api/v1/applications/jobs/{job_id}/invite/{profile_id}", headers=company_headers)
    other = await client.post("/api/v1/auth/register", json={"email": "intruder@example.com", "password": "secure-pass", "full_name": "Intruder", "role": "ENGINEER"})
    other_headers = {"Authorization": f"Bearer {other.json()['access_token']}"}
    assert (await client.patch(f"/api/v1/applications/{invited.json()['id']}/respond", headers=other_headers, json={"accept": True})).status_code == 404
    declined = await client.patch(f"/api/v1/applications/{invited.json()['id']}/respond", headers=engineer_headers, json={"accept": False})
    assert declined.json()["status"] == "WITHDRAWN"


@pytest.mark.asyncio
async def test_company_applications_include_candidate_match_and_job_filter(client: AsyncClient):
    company_headers, engineer_headers, profile_id, job_id = await _company_job_and_engineer(client, "match")
    applied = await client.post(f"/api/v1/applications/jobs/{job_id}", headers=engineer_headers, json={})
    assert applied.status_code == 201
    [row] = (await client.get("/api/v1/applications/company", headers=company_headers)).json()
    # The match is worked out when someone applies, so the organisation never sees "not calculated".
    assert row["match"] is not None
    assert row["candidate"]["engineer_profile_id"] == profile_id
    assert set(row) == {"application", "job", "candidate", "match", "stage"}
    # A-15: the job is the public JobPostResponse, not the raw row with internal columns.
    assert {"id", "title", "company_name"} <= set(row["job"])
    assert "dedup_key" not in row["job"]
    assert "is_deleted" not in row["job"]
    assert "email" not in row["candidate"]

    computed = await client.get(f"/api/v1/matching/jobs/{job_id}", headers=engineer_headers)
    assert computed.status_code == 200
    [row] = (await client.get("/api/v1/applications/company", headers=company_headers, params={"job_id": job_id})).json()
    assert row["match"]["overall_score"] == computed.json()["overall_score"]
    assert "Go" in row["match"]["matching_skills"]
    other_job = "00000000-0000-0000-0000-000000000000"
    assert (await client.get("/api/v1/applications/company", headers=company_headers, params={"job_id": other_job})).json() == []


APPLICATION_FIELDS = {
    "id", "user_id", "job_id", "status", "cover_note", "answers", "attachment_ids",
    "invite_expires_at", "decline_reason", "revised_at", "created_at", "updated_at",
}


@pytest.mark.asyncio
async def test_application_responses_follow_the_declared_contract(client: AsyncClient):
    """A-15: application responses carry exactly ApplicationOut's fields (a new column is not sent
    until added there), including updated_at after a write."""
    company_headers, engineer_headers, profile_id, job_id = await _company_job_and_engineer(client, "contract")
    applied = await client.post(f"/api/v1/applications/jobs/{job_id}", headers=engineer_headers, json={"cover_note": "Hi"})
    assert applied.status_code == 201
    assert set(applied.json()) == APPLICATION_FIELDS
    moved = await client.patch(
        f"/api/v1/applications/{applied.json()['id']}/status", headers=company_headers, json={"status": "REVIEWING"}
    )
    assert moved.status_code == 200, moved.text
    assert set(moved.json()) == APPLICATION_FIELDS
    assert moved.json()["updated_at"] is not None
    withdrawn = await client.patch(f"/api/v1/applications/{applied.json()['id']}/withdraw", headers=engineer_headers)
    assert set(withdrawn.json()) == APPLICATION_FIELDS


@pytest.mark.asyncio
async def test_a_blocked_professional_cannot_be_invited_to_apply(client: AsyncClient):
    company_headers, engineer_headers, profile_id, job_id = await _company_job_and_engineer(client, "blocked")
    company_id = (await client.get("/api/v1/auth/me", headers=company_headers)).json()["id"]
    blocked = await client.post("/api/v1/blocks", headers=engineer_headers, json={"user_id": company_id})
    assert blocked.status_code == 201
    invited = await client.post(f"/api/v1/applications/jobs/{job_id}/invite/{profile_id}", headers=company_headers)
    assert invited.status_code == 403


@pytest.mark.asyncio
async def test_applicant_messages_hiring_team_and_turns_down_offer(client: AsyncClient):
    company_headers, engineer_headers, _, job_id = await _company_job_and_engineer(client, "offer")
    applied = await client.post(f"/api/v1/applications/jobs/{job_id}", headers=engineer_headers, json={"cover_note": "Hi"})
    application_id = applied.json()["id"]

    # Before the organisation acts, there is no hiring team to write to yet.
    early = await client.post(f"/api/v1/applications/{application_id}/contact", headers=engineer_headers)
    assert early.status_code == 409

    for status_name in ("REVIEWING", "SHORTLISTED", "ACCEPTED"):
        moved = await client.patch(f"/api/v1/applications/{application_id}/status", headers=company_headers, json={"status": status_name})
        assert moved.status_code == 200, moved.text

    contact = await client.post(f"/api/v1/applications/{application_id}/contact", headers=engineer_headers)
    assert contact.status_code == 200, contact.text
    conversation_id = contact.json()["conversation_id"]
    # Asking again reopens the same conversation, and only the applicant may ask.
    again = await client.post(f"/api/v1/applications/{application_id}/contact", headers=engineer_headers)
    assert again.json()["conversation_id"] == conversation_id
    other = await client.post(f"/api/v1/applications/{application_id}/contact", headers=company_headers)
    assert other.status_code in (403, 404)

    sent = await client.post(f"/api/v1/conversations/{conversation_id}/messages", headers=engineer_headers, json={"content": "Happy to accept"})
    assert sent.status_code == 201, sent.text
    inbox = (await client.get(f"/api/v1/conversations/{conversation_id}/messages", headers=company_headers)).json()
    assert [m["content"] for m in inbox] == ["Happy to accept"]

    # Turning down the offer: the reason reaches the organisation with a notification.
    declined = await client.patch(f"/api/v1/applications/{application_id}/withdraw", headers=engineer_headers, json={"reason": "NOT_AVAILABLE"})
    assert declined.status_code == 200, declined.text
    assert declined.json()["status"] == "WITHDRAWN"
    notes = (await client.get("/api/v1/notifications", headers=company_headers)).json()
    assert any(n["title"] == "Offer turned down" for n in notes)
    rows = (await client.get("/api/v1/applications/company", headers=company_headers)).json()
    assert [r["application"]["decline_reason"] for r in rows if r["application"]["id"] == application_id] == ["NOT_AVAILABLE"]


@pytest.mark.asyncio
async def test_employer_is_told_about_a_withdrawal(client: AsyncClient):
    company_headers, engineer_headers, _, job_id = await _company_job_and_engineer(client, "withdraw-note")
    applied = await client.post(f"/api/v1/applications/jobs/{job_id}", headers=engineer_headers, json={})
    done = await client.patch(f"/api/v1/applications/{applied.json()['id']}/withdraw", headers=engineer_headers)
    assert done.status_code == 200
    notes = (await client.get("/api/v1/notifications", headers=company_headers)).json()
    assert any(n["title"] == "Application withdrawn" for n in notes)
