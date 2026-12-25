"""RAP-F-046: job scam score at import and on posting; high scores are hidden until staff review."""

import uuid
from unittest.mock import AsyncMock

import pytest
from auth_support import token_for
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domains.admin.models import RiskFlag
from app.domains.auth.models import User, UserRole
from app.domains.jobs.models import JobPost
from app.domains.jobs.repository import JobRepository
from app.domains.jobs.scam import score_job

LEGIT = (
    "We build payments software. You will design APIs in Python and Go. We never charge a "
    "registration fee or ask you to pay for equipment: we ship you a laptop. Questions? jobs@acme.io"
)


def _rules(**kw) -> set[str]:
    kw.setdefault("title", "Engineer")
    return {r["rule"] for r in score_job(**kw).reasons}


@pytest.mark.parametrize(
    ("kw", "rule"),
    [
        ({"description": "Before you start, pay the training fee of $45."}, "upfront_fee"),
        ({"description": "A refundable deposit secures your place."}, "upfront_fee"),
        ({"description": "No experience needed, just pay the training fee."}, "upfront_fee"),
        ({"description": "Salary is paid weekly in USDT to your wallet."}, "crypto_payment"),
        ({"description": "Payment via gift cards every Friday."}, "crypto_payment"),
        ({"description": "To apply, contact the recruiter on Telegram."}, "off_platform_chat"),
        ({"description": "Send your CV to hiring.team.acme@gmail.com"}, "free_mail"),
        (
            {"description": "x", "external_url": "https://apply-now.example/form", "company_domain": "acme.io"},
            "apply_domain",
        ),
        ({"description": "x", "currency": "USD", "salary_min_yearly": 900_000}, "pay_too_good"),
        ({"description": "Earn $500 per day from home."}, "pay_too_good"),
    ],
)
def test_each_rule_has_a_fixture(kw, rule):
    result = score_job(title="Data entry", **kw)
    assert rule in {r["rule"] for r in result.reasons}
    assert result.score > 0
    assert result.reasons[0]["reason"]


def test_legitimate_job_scores_zero():
    # False-positive fixture: fees mentioned only to deny them, a crypto company, ATS links, real pay.
    assert score_job(title="Backend engineer", description=LEGIT).score == 0
    assert _rules(description="Build Bitcoin wallet infrastructure; equity and salary in EUR.") == set()
    assert _rules(description="x", external_url="https://boards.greenhouse.io/acme/1", company_domain="acme.io") == set()
    assert _rules(description="x", external_url="https://careers.acme.io/1", company_domain="acme.io") == set()
    assert _rules(description="x", currency="INR", salary_min_yearly=2_500_000) == set()
    assert _rules(description="x", currency="USD", salary_min_yearly=180_000) == set()


def test_score_adds_up_and_caps():
    result = score_job(
        title="Assistant",
        description="Pay the registration fee, salary in bitcoin, whatsapp: +1 555, write to a@gmail.com",
    )
    assert result.score == 100
    assert "Scam score 100" in result.summary()


def _fixture_source(jobs):
    return type("Fixture", (), {"source_name": "REMOTIVE", "fetch_jobs": AsyncMock(return_value=jobs)})()


@pytest.mark.asyncio
async def test_import_holds_high_scores_and_flags_them(db: AsyncSession, monkeypatch):
    from app.domains.jobs import service as svc
    from app.domains.jobs.schemas import JobPostCreate

    def job(i: int, description: str) -> JobPostCreate:
        return JobPostCreate(
            title=f"Role {i}", description=description, company_name="Acme", source="REMOTIVE", external_id=f"sc_{i}"
        )

    service = svc.JobService(JobRepository(db))
    service.aggregators = [
        _fixture_source(
            [
                job(1, LEGIT),
                job(2, "Pay a small fee for your starter kit; salary paid in USDT."),
                job(3, "Apply by writing to recruiting.acme@gmail.com"),
            ]
        )
    ]
    monkeypatch.setattr(svc, "notify_new_jobs", AsyncMock(return_value={}))
    await service.sync_all_job_sources(source_name="REMOTIVE", run_maintenance=False)

    rows = {j.external_id: j for j in (await db.scalars(select(JobPost))).all()}
    assert rows["sc_1"].risk_score == 0
    assert rows["sc_1"].is_active
    assert rows["sc_1"].risk_status is None
    assert rows["sc_2"].risk_score == 100
    assert not rows["sc_2"].is_active
    assert rows["sc_2"].risk_status == "HELD"
    # Flagged for staff but still shown (below the hold score).
    assert rows["sc_3"].risk_score == 30
    assert rows["sc_3"].is_active
    assert rows["sc_3"].risk_status is None
    flags = {f.target_id: f for f in (await db.scalars(select(RiskFlag))).all()}
    assert set(flags) == {str(rows["sc_2"].id), str(rows["sc_3"].id)}
    assert "Hidden until reviewed" in flags[str(rows["sc_2"].id)].reason
    assert {r["rule"] for r in rows["sc_2"].risk_reasons} == {"upfront_fee", "crypto_payment"}

    # A second import (same jobs) adds no flag and keeps the held job hidden.
    await service.sync_all_job_sources(source_name="REMOTIVE", run_maintenance=False)
    assert len((await db.scalars(select(RiskFlag))).all()) == 2
    await db.refresh(rows["sc_2"])
    assert not rows["sc_2"].is_active


async def _admin(db: AsyncSession) -> dict[str, str]:
    admin = User(
        id=uuid.uuid4(), auth_subject=str(uuid.uuid4()), email=f"a-{uuid.uuid4().hex[:6]}@example.com",
        full_name="Sam Staff", role=UserRole.ADMIN, is_active=True,
    )
    db.add(admin)
    await db.commit()
    return {"Authorization": f"Bearer {token_for(admin)}"}


@pytest.mark.asyncio
async def test_posted_job_is_held_the_owner_cannot_publish_and_staff_decide(client: AsyncClient, db: AsyncSession):
    reg = await client.post(
        "/api/v1/auth/register", json={"email": f"co-{uuid.uuid4().hex[:6]}@example.com", "full_name": "Co", "role": "COMPANY"}
    )
    owner = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    await client.post("/api/v1/companies/me", headers=owner, json={"name": "Scam Co"})
    created = await client.post(
        "/api/v1/jobs",
        headers=owner,
        json={"title": "Data entry", "description": "Pay the onboarding fee, then contact us on WhatsApp."},
    )
    assert created.status_code == 201, created.text
    body = created.json()
    assert body["is_active"] is False
    assert body["risk_status"] == "HELD"
    assert "risk_reasons" not in body
    assert "risk_score" not in body
    job_id = body["id"]

    # The public cannot see it; the owner can, with the review state; the owner cannot publish it.
    assert (await client.get(f"/api/v1/jobs/{job_id}")).status_code == 404
    assert (await client.get(f"/api/v1/jobs/{job_id}", headers=owner)).json()["risk_status"] == "HELD"
    publish = await client.patch(f"/api/v1/jobs/{job_id}", headers=owner, json={"is_active": True})
    assert publish.status_code == 409

    staff = await _admin(db)
    [flag] = (await client.get("/api/v1/moderation/risk-flags", headers=staff)).json()
    assert flag["rule"] == "job_scam"
    assert flag["target_label"] == "Data entry"
    done = await client.patch(
        f"/api/v1/moderation/risk-flags/{flag['id']}", headers=staff, json={"status": "DISMISSED", "note": "known employer"}
    )
    assert done.status_code == 200, done.text
    shown = await client.get(f"/api/v1/jobs/{job_id}")
    assert shown.status_code == 200
    assert shown.json()["is_active"] is True
    assert shown.json()["risk_status"] is None  # cleared is not shown to anyone

    # An unchanged-score edit after staff cleared it does not hold it again.
    edit = await client.patch(f"/api/v1/jobs/{job_id}", headers=owner, json={"title": "Data entry clerk"})
    assert edit.status_code == 200
    assert edit.json()["is_active"] is True


@pytest.mark.asyncio
async def test_confirmed_scam_stays_hidden(client: AsyncClient, db: AsyncSession):
    reg = await client.post(
        "/api/v1/auth/register", json={"email": f"co-{uuid.uuid4().hex[:6]}@example.com", "full_name": "Co", "role": "COMPANY"}
    )
    owner = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    await client.post("/api/v1/companies/me", headers=owner, json={"name": "Clean Co"})
    created = await client.post("/api/v1/jobs", headers=owner, json={"title": "Writer", "description": "Write docs."})
    assert created.json()["is_active"] is True
    assert created.json()["risk_status"] is None
    job_id = created.json()["id"]
    # Editing in a fee demand holds it.
    edited = await client.patch(
        f"/api/v1/jobs/{job_id}", headers=owner, json={"description": "Write docs. Pay the registration fee first; paid in bitcoin."}
    )
    assert edited.status_code == 200
    assert edited.json()["risk_status"] == "HELD"
    assert edited.json()["is_active"] is False

    staff = await _admin(db)
    [flag] = (await client.get("/api/v1/moderation/risk-flags", headers=staff)).json()
    done = await client.patch(f"/api/v1/moderation/risk-flags/{flag['id']}", headers=staff, json={"status": "REVIEWED"})
    assert done.status_code == 200
    assert (await client.get(f"/api/v1/jobs/{job_id}")).status_code == 404
    assert (await client.get(f"/api/v1/jobs/{job_id}", headers=owner)).json()["risk_status"] == "REMOVED"
    assert (await client.patch(f"/api/v1/jobs/{job_id}", headers=owner, json={"is_active": True})).status_code == 409
