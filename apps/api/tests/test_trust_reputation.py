import uuid

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.domains.auth.models import User, UserRole
from app.domains.companies.models import CompanyProfile
from app.domains.contracts.models import Contract
from app.domains.projects.models import Project, ProjectMember


@pytest.mark.asyncio
async def test_get_trust_score(client: AsyncClient, test_user: User, auth_headers: dict[str, str]):
    # Fetch trust score for test user
    res = await client.get(f"/api/v1/trust/scores/{test_user.id}", headers=auth_headers)
    assert res.status_code == 200
    data = res.json()
    assert "overall_score" in data
    assert data["overall_score"] >= 0
    assert "score_breakdown" in data
    assert "factors" in data["score_breakdown"]


@pytest.mark.asyncio
async def test_add_verification_badge_starts_self_reported(
    client: AsyncClient, test_user: User, auth_headers: dict[str, str]
):
    res = await client.post(
        "/api/v1/trust/verifications",
        json={"verification_type": "GITHUB", "verifier_notes": "Connected GitHub account"},
        headers=auth_headers,
    )
    assert res.status_code == 201
    assert res.json()["verification_type"] == "GITHUB"
    # A self-submitted credential is NOT auto-verified — no evidence has been checked yet.
    assert res.json()["status"] == "SELF_REPORTED"

    # A self-reported (unverified) badge must not count toward the trust score.
    score_res = await client.get(f"/api/v1/trust/scores/{test_user.id}", headers=auth_headers)
    assert score_res.status_code == 200
    assert score_res.json()["verified_skills_count"] == 0


@pytest.mark.asyncio
async def test_non_admin_cannot_review_verification(
    client: AsyncClient, test_user: User, auth_headers: dict[str, str]
):
    create_res = await client.post(
        "/api/v1/trust/verifications",
        json={"verification_type": "IDENTITY"},
        headers=auth_headers,
    )
    verification_id = create_res.json()["id"]

    review_res = await client.patch(
        f"/api/v1/trust/verifications/{verification_id}/review",
        json={"status": "VERIFIED"},
        headers=auth_headers,
    )
    assert review_res.status_code == 403


@pytest.mark.asyncio
async def test_admin_review_verifies_badge_and_updates_score(
    client: AsyncClient, test_user: User, auth_headers: dict[str, str], db: AsyncSession
):
    create_res = await client.post(
        "/api/v1/trust/verifications",
        json={"verification_type": "IDENTITY"},
        headers=auth_headers,
    )
    verification_id = create_res.json()["id"]

    test_user.role = UserRole.ADMIN
    await db.commit()

    review_res = await client.patch(
        f"/api/v1/trust/verifications/{verification_id}/review",
        json={"status": "VERIFIED", "verifier_notes": "Confirmed government ID"},
        headers=auth_headers,
    )
    assert review_res.status_code == 200
    assert review_res.json()["status"] == "VERIFIED"
    assert review_res.json()["reviewed_by_id"] == str(test_user.id)
    assert review_res.json()["verified_at"] is not None

    score_res = await client.get(f"/api/v1/trust/scores/{test_user.id}", headers=auth_headers)
    assert score_res.json()["verified_skills_count"] == 1


@pytest.mark.asyncio
async def test_submit_project_review(client: AsyncClient, test_user: User, auth_headers: dict[str, str], db: AsyncSession):
    # Setup company & project
    test_user.role = UserRole.COMPANY
    await db.commit()

    company = CompanyProfile(
        user_id=test_user.id,
        name="Trust Review Test Corp",
    )
    db.add(company)
    await db.flush()

    project = Project(
        company_id=company.id,
        title="Trust Test Project",
        description="Description for trust testing",
        status="COMPLETED",
    )
    db.add(project)
    await db.flush()

    # Create worker
    worker_res = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "reviewee_worker@example.com",
            "password": "Password123!",
            "full_name": "Reviewee Worker",
            "role": "ENGINEER",
        },
    )
    worker_id = worker_res.json()["user"]["id"]

    # Worker must actually be a member of the project to be reviewable
    db.add(ProjectMember(project_id=project.id, user_id=uuid.UUID(worker_id)))
    # Only reviews backed by a signed contract count toward the trust score.
    db.add(
        Contract(
            project_id=project.id,
            client_id=test_user.id,
            worker_id=uuid.UUID(worker_id),
            title="Trust Test Contract",
            scope_description="Scope",
            rate_amount=100,
            status="COMPLETED",
        )
    )
    await db.flush()

    # Submit review
    review_res = await client.post(
        "/api/v1/trust/reviews",
        json={
            "project_id": str(project.id),
            "reviewee_id": worker_id,
            "rating": 5,
            "comment": "Outstanding work delivered ahead of schedule!",
        },
        headers=auth_headers,
    )
    assert review_res.status_code == 201
    assert review_res.json()["rating"] == 5
    assert review_res.json()["counts_toward_trust"] is True

    # Check reviewee trust score
    worker_score_res = await client.get(
        f"/api/v1/trust/scores/{worker_id}",
        headers={"Authorization": f"Bearer {worker_res.json()['access_token']}"},  # score is visible to its owner
    )
    assert worker_score_res.status_code == 200
    assert worker_score_res.json()["rating_avg"] == 5.0
    assert worker_score_res.json()["review_count"] == 1


@pytest.mark.asyncio
async def test_cannot_review_uninvolved_user_on_unrelated_project(
    client: AsyncClient, test_user: User, auth_headers: dict[str, str], db: AsyncSession
):
    """A user with no relationship to a project must not be able to submit a
    review for it — this would otherwise let anyone manipulate an arbitrary
    user's trust score (IDOR)."""
    # test_user stays ENGINEER and has no membership on this project at all.
    other_company_owner = User(
        email="unrelated_company_owner@example.com",
        full_name="Unrelated Company Owner",
        role=UserRole.COMPANY,
    )
    db.add(other_company_owner)
    await db.flush()

    company = CompanyProfile(user_id=other_company_owner.id, name="Unrelated Corp")
    db.add(company)
    await db.flush()

    project = Project(
        company_id=company.id,
        title="Unrelated Project",
        description="A project test_user has no relation to",
        status="COMPLETED",
    )
    db.add(project)
    await db.flush()

    # An uninvolved reviewee, also with no membership on this project.
    victim_res = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "uninvolved_victim@example.com",
            "password": "Password123!",
            "full_name": "Uninvolved Victim",
            "role": "ENGINEER",
        },
    )
    victim_id = victim_res.json()["user"]["id"]

    review_res = await client.post(
        "/api/v1/trust/reviews",
        json={
            "project_id": str(project.id),
            "reviewee_id": victim_id,
            "rating": 1,
            "comment": "Trying to tank a stranger's trust score.",
        },
        headers=auth_headers,
    )
    assert review_res.status_code == 403

    # No review was recorded and the victim's trust score is unaffected.
    victim_score_res = await client.get(
        f"/api/v1/trust/scores/{victim_id}",
        headers={"Authorization": f"Bearer {victim_res.json()['access_token']}"},  # visible to its owner
    )
    assert victim_score_res.json()["review_count"] == 0


@pytest.mark.asyncio
async def test_email_evidence(client, auth_headers, monkeypatch):
    from dataclasses import replace

    from app.domains.auth import supabase_auth

    verify = supabase_auth.verify_access_token
    url = "/api/v1/trust/verifications"
    for confirmed in (False, True, True):
        monkeypatch.setattr(supabase_auth, "verify_access_token",
                            lambda token, confirmed=confirmed: replace(verify(token), confirmed_email=confirmed))
        res = await client.post(url, headers=auth_headers, json={"verification_type": "EMAIL"})
        if not confirmed:
            assert res.status_code == 409
        else:
            assert res.status_code == 201
            assert res.json()["verified_at"]
            assert res.json()["status"] == "VERIFIED"


@pytest.mark.asyncio
@pytest.mark.parametrize(("provider", "kind"), [("github", "GITHUB"), ("LinkedInOAuth", "LINKEDIN")])
async def test_provider_evidence(client, auth_headers, monkeypatch, provider, kind):
    from dataclasses import replace

    from app.domains.auth import supabase_auth

    verify = supabase_auth.verify_access_token
    monkeypatch.setattr(supabase_auth, "verify_access_token",
                        lambda token: replace(verify(token), sign_in_provider=provider))
    res = await client.post("/api/v1/trust/verifications", headers=auth_headers,
                            json={"verification_type": kind})
    assert res.json()["status"] == "VERIFIED"


@pytest.mark.asyncio
async def test_waiting_account_check_completes_at_sign_in(client, test_user, auth_headers, db, monkeypatch):
    from dataclasses import replace

    from app.domains.auth import supabase_auth

    url = "/api/v1/trust/verifications"
    assert (await client.post(f"{url}/complete", headers=auth_headers)).json() == []
    res = await client.post(url, headers=auth_headers, json={"verification_type": "GITHUB"})
    assert res.json()["status"] == "SELF_REPORTED"

    verify = supabase_auth.verify_access_token
    monkeypatch.setattr(supabase_auth, "verify_access_token",
                        lambda token: replace(verify(token), sign_in_provider="LinkedInOAuth"))
    assert (await client.post(f"{url}/complete", headers=auth_headers)).json() == []  # other account
    monkeypatch.setattr(supabase_auth, "verify_access_token",
                        lambda token: replace(verify(token), sign_in_provider="GitHubOAuth"))
    done = (await client.post(f"{url}/complete", headers=auth_headers)).json()
    assert [(d["id"], d["status"]) for d in done] == [(res.json()["id"], "VERIFIED")]
    assert (await client.post(f"{url}/complete", headers=auth_headers)).json() == []

    # Staff keep the last word: a rejected check is not turned back on by signing in.
    test_user.role = UserRole.ADMIN
    await db.commit()
    await client.patch(f"{url}/{res.json()['id']}/review", headers=auth_headers,
                       json={"status": "REJECTED", "verifier_notes": "Revoked"})
    assert (await client.post(f"{url}/complete", headers=auth_headers)).json() == []


@pytest.mark.asyncio
async def test_unfinished_account_checks_close_after_two_weeks(client, test_user, auth_headers, db):
    from datetime import UTC, datetime, timedelta

    from sqlalchemy import select

    from app.domains.notifications.models import Notification
    from app.domains.trust.models import UserVerification
    from app.domains.trust.service import close_unfinished_account_checks

    url = "/api/v1/trust/verifications"
    for kind in ("GITHUB", "LINKEDIN", "IDENTITY"):
        await client.post(url, headers=auth_headers, json={"verification_type": kind})
    for row in (await db.scalars(select(UserVerification))).all():
        if row.verification_type != "LINKEDIN":
            row.created_at = datetime.now(UTC) - timedelta(days=15)
    await db.commit()
    assert await close_unfinished_account_checks(db) == 1
    await db.commit()
    left = (await db.scalars(select(UserVerification.verification_type))).all()
    assert sorted(left) == ["IDENTITY", "LINKEDIN"]
    note = await db.scalar(select(Notification).where(Notification.title == "GitHub check closed"))
    assert note is not None
    assert note.user_id == test_user.id


@pytest.mark.asyncio
async def test_proof_expiry_and_staff_revocation(client, test_user, auth_headers, db, monkeypatch):
    from dataclasses import replace
    from datetime import UTC, datetime, timedelta

    from sqlalchemy import select

    from app.domains.auth import supabase_auth
    from app.domains.trust.models import UserVerification

    verify = supabase_auth.verify_access_token
    monkeypatch.setattr(supabase_auth, "verify_access_token",
                        lambda token: replace(verify(token), sign_in_provider="github"))
    url = "/api/v1/trust/verifications"
    data = {"verification_type": "GITHUB"}
    first = await client.post(url, headers=auth_headers, json=data)
    assert first.status_code == 201
    badge = await db.scalar(select(UserVerification).where(UserVerification.user_id == test_user.id))
    badge.verified_at = datetime.now(UTC) - timedelta(days=366)
    await db.commit()
    assert (await client.get(f"{url}/{test_user.id}", headers=auth_headers)).json() == []
    renewed = await client.post(url, headers=auth_headers, json=data)
    assert renewed.json()["id"] == first.json()["id"]
    test_user.role = UserRole.ADMIN
    await db.commit()
    review = await client.patch(f"{url}/{badge.id}/review", headers=auth_headers,
                                json={"status": "REJECTED", "verifier_notes": "Revoked"})
    assert review.status_code == 200
    assert (await client.post(url, headers=auth_headers, json=data)).status_code == 409


@pytest.mark.asyncio
async def test_mismatched_confirmed_email_refused(client, auth_headers, monkeypatch):
    from dataclasses import replace

    from app.domains.auth import supabase_auth

    verify = supabase_auth.verify_access_token
    monkeypatch.setattr(supabase_auth, "verify_access_token",
                        lambda token: replace(verify(token), confirmed_email=True, email=None))
    res = await client.post("/api/v1/trust/verifications", headers=auth_headers,
                            json={"verification_type": "EMAIL"})
    assert res.status_code == 409
