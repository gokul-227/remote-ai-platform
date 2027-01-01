"""Paid hiring (D-24…D-26): with billing on, employer-side hiring needs the organisation's Hire plan."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from conftest import TestingSessionLocal
from httpx import AsyncClient
from sqlalchemy import select
from test_billing_phase1 import billing_on, hdr, make_job, make_user  # noqa: F401

from app.core.config import Settings, settings
from app.domains.auth.models import UserRole
from app.domains.billing import grants

pytestmark = pytest.mark.asyncio


@pytest.fixture
def paywall_on(billing_on, monkeypatch):  # noqa: F811
    monkeypatch.setattr(settings, "HIRING_PAYWALL_ENABLED", True)


JOB = {"title": "Copy editor", "description": "Edit our copy.", "is_remote": True, "skills": []}


async def _grant(user_id: uuid.UUID, key: str = "applicant_pipeline") -> None:
    async with TestingSessionLocal() as db:
        await grants.grant(
            db,
            user_id=user_id,
            key=key,
            quantity=1,
            source="subscription",
            source_ref=f"test-{uuid.uuid4().hex[:8]}",
            expires_at=datetime.now(UTC) + timedelta(days=30),
        )
        await db.commit()


async def _company_of(owner) -> uuid.UUID:
    from app.domains.companies.models import CompanyProfile

    async with TestingSessionLocal() as db:
        return await db.scalar(select(CompanyProfile.id).where(CompanyProfile.user_id == owner.id))


async def _add_member(
    company_id: uuid.UUID, user, role: str = "recruiter", joined_days_ago: int = 0
) -> None:
    from app.domains.companies.models import OrganisationMember

    async with TestingSessionLocal() as db:
        db.add(
            OrganisationMember(
                company_id=company_id,
                user_id=user.id,
                role=role,
                status="active",
                created_at=datetime.now(UTC) - timedelta(days=joined_days_ago),
            )
        )
        await db.commit()


async def _listed(job_id: uuid.UUID) -> bool:
    from app.domains.jobs.repository import JobRepository

    async with TestingSessionLocal() as db:
        return job_id in {j.id for j in await JobRepository(db).search(skip=0, limit=500)}


async def test_paywall_is_off_by_default_even_with_billing_on(client: AsyncClient, billing_on):  # noqa: F811
    # Off until the billing go-live switches it on explicitly (D-34).
    assert Settings.model_fields["HIRING_PAYWALL_ENABLED"].default is False
    assert settings.HIRING_PAYWALL_ENABLED is False
    employer = await make_user(UserRole.COMPANY)
    job = await make_job(employer)
    assert (
        await client.get("/api/v1/applications/company", headers=hdr(employer))
    ).status_code == 200
    assert await _listed(job)


async def test_paywall_off_while_billing_is_off(client: AsyncClient, monkeypatch):
    monkeypatch.setattr(settings, "HIRING_PAYWALL_ENABLED", True)
    monkeypatch.setattr(settings, "BILLING_ENABLED", False)
    employer = await make_user(UserRole.COMPANY)
    job = await make_job(employer)
    assert (
        await client.get("/api/v1/applications/company", headers=hdr(employer))
    ).status_code == 200
    assert (await client.get("/api/v1/jobs/company", headers=hdr(employer))).status_code == 200
    assert await _listed(job)


async def test_switch_keeps_hiring_free_with_billing_on(
    client: AsyncClient,
    billing_on,  # noqa: F811
    monkeypatch,
):
    monkeypatch.setattr(settings, "HIRING_PAYWALL_ENABLED", False)
    employer = await make_user(UserRole.COMPANY)
    job = await make_job(employer)
    assert (
        await client.get("/api/v1/applications/company", headers=hdr(employer))
    ).status_code == 200
    assert await _listed(job)


async def test_unpaid_organisation_is_locked_and_paying_unlocks(client: AsyncClient, paywall_on):
    employer = await make_user(UserRole.COMPANY)
    job = await make_job(employer)
    h = hdr(employer)

    # Locked: applicants, job management, posting, and its existing posts pause in listings (D-25).
    for path in ("/api/v1/applications/company", "/api/v1/jobs/company"):
        r = await client.get(path, headers=h)
        assert r.status_code == 402, path
        assert "Max or Ultra" in r.json()["detail"]
    assert (await client.post("/api/v1/jobs", headers=h, json=JOB)).status_code == 402
    assert (
        await client.patch(f"/api/v1/jobs/{job}", headers=h, json={"title": "New"})
    ).status_code == 402
    assert not await _listed(job)

    # Closing a job is always allowed.
    assert (
        await client.patch(f"/api/v1/jobs/{job}", headers=h, json={"is_active": False})
    ).status_code == 200

    await _grant(employer.id)
    assert (await client.get("/api/v1/applications/company", headers=h)).status_code == 200
    assert (await client.get("/api/v1/jobs/company", headers=h)).status_code == 200
    assert (await client.post("/api/v1/jobs", headers=h, json=JOB)).status_code == 201


async def test_paid_posts_stay_listed_and_imported_jobs_are_untouched(
    client: AsyncClient, paywall_on
):
    from app.domains.jobs.models import JobPost

    paid = await make_user(UserRole.COMPANY)
    await _grant(paid.id)
    job = await make_job(paid)
    async with TestingSessionLocal() as db:
        imported = JobPost(
            title="Imported",
            slug=f"i-{uuid.uuid4().hex[:6]}",
            description="x",
            company_name="Elsewhere",
            is_remote=True,
            skills=[],
            source="greenhouse",
            job_type="full-time",
        )
        db.add(imported)
        await db.commit()
    assert await _listed(job)
    assert await _listed(imported.id)


async def test_recruiters_share_the_plan_within_seats(client: AsyncClient, paywall_on):
    employer = await make_user(UserRole.COMPANY)
    await make_job(employer)
    await _grant(employer.id)
    company = await _company_of(employer)
    recruiter = await make_user(UserRole.COMPANY)
    await _add_member(company, recruiter, joined_days_ago=2)

    from app.domains.billing import team

    async def seats(db, c):
        return {"included": 1}

    original = team.seat_status
    team.seat_status = seats
    try:
        assert (
            await client.get("/api/v1/applications/company", headers=hdr(recruiter))
        ).status_code == 200
        extra = await make_user(UserRole.COMPANY)
        await _add_member(company, extra)
        r = await client.get("/api/v1/applications/company", headers=hdr(extra))
        assert r.status_code == 402
        assert r.json()["code"] == "NO_SEAT"
        assert "seat" in r.json()["detail"]
    finally:
        team.seat_status = original


async def test_contract_offer_needs_an_organisation_with_hire(client: AsyncClient, paywall_on):
    from app.domains.billing.hiring import PLAN_REQUIRED, require_hiring_for

    solo = await make_user(UserRole.COMPANY)
    from app.core.exceptions import PaymentRequired

    with pytest.raises(PaymentRequired, match="Max or Ultra") as exc:
        async with TestingSessionLocal() as db:
            await require_hiring_for(db, solo, strict=True)
    assert exc.value.code == "HIRE_REQUIRED"
    assert exc.value.message == PLAN_REQUIRED

    staff = await make_user(UserRole.ADMIN)
    async with TestingSessionLocal() as db:
        assert await require_hiring_for(db, staff, strict=True) is None


async def test_candidate_search_uses_the_organisation_plan_and_is_logged(
    client: AsyncClient, paywall_on
):
    from app.core.audit import AuditEvent  # noqa: F401  (model import for the query below)
    from app.domains.companies.team_log import HIRING_BENEFIT_USED

    employer = await make_user(UserRole.COMPANY)
    await make_job(employer)
    company = await _company_of(employer)
    recruiter = await make_user(UserRole.COMPANY)
    await _add_member(company, recruiter)

    await _grant(employer.id)  # Hire, not Hire Pro
    r = await client.get("/api/v1/billing/candidates", headers=hdr(recruiter))
    assert r.status_code == 402
    assert r.json()["code"] == "HIRE_PRO_REQUIRED"
    assert "Ultra" in r.json()["detail"]

    await _grant(employer.id, "candidate_search")
    assert (
        await client.get("/api/v1/billing/candidates?q=writer", headers=hdr(recruiter))
    ).status_code == 200

    async with TestingSessionLocal() as db:
        rows = (
            await db.scalars(select(AuditEvent).where(AuditEvent.action == HIRING_BENEFIT_USED))
        ).all()
    assert any(row.resource_id == str(company) for row in rows)


async def test_paused_post_is_hidden_and_takes_no_applications(client: AsyncClient, paywall_on):
    employer = await make_user(UserRole.COMPANY)
    job_id = await make_job(employer)
    seeker = await make_user(UserRole.ENGINEER)
    assert (await client.get(f"/api/v1/jobs/{job_id}", headers=hdr(seeker))).status_code == 404
    assert (await client.get(f"/api/v1/jobs/{job_id}", headers=hdr(employer))).status_code == 200
    r = await client.post(f"/api/v1/applications/jobs/{job_id}", json={}, headers=hdr(seeker))
    assert r.status_code == 409
    await _grant(employer.id)
    assert (await client.get(f"/api/v1/jobs/{job_id}", headers=hdr(seeker))).status_code == 200
    r = await client.post(f"/api/v1/applications/jobs/{job_id}", json={}, headers=hdr(seeker))
    assert r.status_code != 409


async def test_recruiter_features_a_job_with_the_owners_plan(client: AsyncClient, paywall_on):
    from app.core.audit import AuditEvent  # noqa: F401  (model import for the query below)
    from app.domains.billing.models import Entitlement
    from app.domains.companies.team_log import HIRING_BENEFIT_USED

    employer = await make_user(UserRole.COMPANY)
    job_id = await make_job(employer)
    company = await _company_of(employer)
    recruiter, viewer, outsider = [await make_user(UserRole.COMPANY) for _ in range(3)]
    await _add_member(company, recruiter)
    await _add_member(company, viewer, role="viewer")
    await _grant(employer.id)
    await _grant(employer.id, "featured_eligible_posts")

    url = f"/api/v1/billing/jobs/{job_id}/feature"
    assert (await client.post(url, headers=hdr(outsider))).status_code == 404
    assert (await client.post(url, headers=hdr(viewer))).status_code == 404
    assert (await client.post(url, headers=hdr(recruiter))).status_code == 200

    async with TestingSessionLocal() as db:
        owners = (
            await db.scalars(select(Entitlement.user_id).where(Entitlement.key == "featured_job"))
        ).all()
        logged = (
            await db.scalars(select(AuditEvent).where(AuditEvent.action == HIRING_BENEFIT_USED))
        ).all()
    assert owners == [employer.id]  # the owner's plan pays, not the recruiter
    assert any("Featured" in str(row.payload) for row in logged)


async def test_catalog_says_whether_hiring_is_paid(client: AsyncClient, billing_on, monkeypatch):  # noqa: F811
    """F022: billing on without the paywall must be safe to switch on: the catalogue tells the
    pricing pages that hiring is free, so they never sell it."""
    assert (await client.get("/api/v1/billing/catalog")).json()["hiring_paywall"] is False
    monkeypatch.setattr(settings, "HIRING_PAYWALL_ENABLED", True)
    assert (await client.get("/api/v1/billing/catalog")).json()["hiring_paywall"] is True
    monkeypatch.setattr(settings, "BILLING_ENABLED", False)
    assert (await client.get("/api/v1/billing/catalog")).json()["hiring_paywall"] is False


async def test_candidate_search_names_a_plan_on_sale_with_paywall_off(client: AsyncClient, billing_on):  # noqa: F811
    employer = await make_user(UserRole.COMPANY)
    r = await client.get("/api/v1/billing/candidates", headers=hdr(employer))
    assert r.status_code == 402
    assert "Hire Pro" not in r.json()["detail"]
    assert "Ultra" in r.json()["detail"]


def test_hiring_messages_name_plans_from_the_price_list():
    """F070: plan names in hiring messages come from plans.json through the launch catalogue."""
    from app.domains.billing import hiring
    from app.domains.billing.catalog import LAUNCH_ITEMS

    hire = [i["name"] for i in LAUNCH_ITEMS if i["billing_interval"] == "month" and i["grants"].get("applicant_pipeline")]
    assert hire == ["Max", "Ultra"]
    assert "needs Max or Ultra for your organisation" in hiring.PLAN_REQUIRED
    assert hiring.PRO_REQUIRED == "Searching all candidates is part of Ultra. Choose Ultra on the Pricing page."
    assert "choose Ultra for up to 25 active jobs" in hiring.JOB_LIMIT_REACHED
