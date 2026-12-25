"""Four plans (owner decision D-37): Free, Pro €9, Pro Max €29 and Ultra €99, monthly only, no
trials, no add-on packs. Retired by the launch price list (OD-RAP-01, test_launch_catalogue.py)
but still defined, so their subscribers keep the benefits, which stay enforced."""

import importlib.util
from pathlib import Path

import pytest
from conftest import TestingSessionLocal
from sqlalchemy import select

from app.core.config import settings
from app.domains.billing import grants, service
from app.domains.billing.catalog import CATALOG, D20_PLAN_SLUGS, D37_PLAN_SLUGS, PLAN_SLUGS
from app.domains.billing.models import Plan, Subscription
from app.domains.companies.models import CompanyProfile
from app.domains.support.models import SupportTicket
from tests.test_billing_phase1 import (  # noqa: F401
    billing_on,
    checkout,
    fake_stripe,
    hdr,
    make_job,
    make_user,
    seed_catalog,
)


def _migration():
    path = Path(__file__).resolve().parents[1] / "alembic" / "versions" / "100_four_plans.py"
    spec = importlib.util.spec_from_file_location("m100", path)
    assert spec
    assert spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_d37_plans_keep_their_benefits_but_are_retired():
    on_sale = {c["slug"] for c in CATALOG if c.get("enabled", True)}
    assert not D37_PLAN_SLUGS & on_sale
    sellable = {c["slug"]: c for c in CATALOG if c["slug"] in D37_PLAN_SLUGS}
    assert set(sellable) == D37_PLAN_SLUGS == {"pro_monthly", "pro_max_monthly", "ultra_monthly"}
    assert [sellable[s]["price_cents"] for s in ("pro_monthly", "pro_max_monthly", "ultra_monthly")] == [900, 2900, 9900]
    assert [sellable[s]["name"] for s in ("pro_monthly", "pro_max_monthly", "ultra_monthly")] == ["Pro", "Pro Max", "Ultra"]
    for item in sellable.values():
        assert item["mode"] == "subscription"
        assert item["billing_interval"] == "month"
        assert "trial_days" not in item
    pro, pro_max, ultra = (sellable[s]["grants"] for s in ("pro_monthly", "pro_max_monthly", "ultra_monthly"))
    assert pro.items() <= {**pro_max, "storage_quota_mb": pro["storage_quota_mb"]}.items()
    assert all(k in ultra for k in pro_max)
    assert "applicant_pipeline" not in pro
    assert pro_max["applicant_pipeline"]
    assert ultra["applicant_pipeline"]
    assert "candidate_search" not in pro_max
    assert ultra["candidate_search"]
    assert (pro_max["active_jobs_limit"], ultra["active_jobs_limit"]) == (3, 25)
    assert (pro_max["team_seats"], ultra["team_seats"]) == (2, 5)
    assert (pro_max["messaging_credits_monthly"], ultra["messaging_credits_monthly"]) == (10, 50)
    assert (pro["storage_quota_mb"], pro_max["storage_quota_mb"], ultra["storage_quota_mb"]) == (10240, 10240, 51200)
    assert pro["proposals_monthly"] == 80
    assert pro["promoted_profile"]
    assert pro["unlimited_applications"]
    assert ultra["featured_eligible_posts"]
    assert ultra["urgent_eligible_posts"]
    assert ultra["social_boosts_monthly"] == 1
    assert ultra["priority_support"]
    assert "priority_support" not in pro_max
    # D-20 plans are retired but still defined, so their subscribers keep their benefits.
    assert D20_PLAN_SLUGS <= {c["slug"] for c in CATALOG}
    assert not D20_PLAN_SLUGS & on_sale


def test_migration_freezes_the_catalogue_values():
    m = _migration()
    assert m.revision == "100_four_plans"
    assert len(m.revision) <= 32
    assert m.down_revision == "099_resume_parse_job"
    catalog = {c["slug"]: c for c in CATALOG}
    assert {p["slug"] for p in m.PLANS} == D37_PLAN_SLUGS
    for p in m.PLANS:
        c = catalog[p["slug"]]
        assert (p["name"], p["price_cents"], p["billing_interval"], p["grants"]) == (
            c["name"], c["price_cents"], c["billing_interval"], c["grants"],
        )
    assert set(m.RETIRED) == D20_PLAN_SLUGS


@pytest.mark.asyncio
async def test_catalogue_offers_only_the_launch_plans(client, billing_on, fake_stripe):  # noqa: F811
    await seed_catalog(sell_retired=False)
    items = (await client.get("/api/v1/billing/catalog")).json()["items"]
    assert {i["slug"] for i in items} == PLAN_SLUGS
    member = await make_user()
    for retired in ("hire", "plus_monthly", "ai_pack_5", "proposal_pack_20", *D37_PLAN_SLUGS):
        res = await client.post("/api/v1/billing/checkout", headers=hdr(member), json={"plan": retired})
        assert res.status_code == 404, retired
    purchase = await checkout(client, member, "launch_pro_monthly")
    assert purchase.plan_slug == "launch_pro_monthly"


async def _subscribe(user, slug: str) -> None:
    async with TestingSessionLocal() as db:
        plan = await db.scalar(select(Plan).where(Plan.slug == slug))
        sub = Subscription(user_id=user.id, plan_id=plan.id, status="active", stripe_subscription_id=f"sub_{slug}_{user.id.hex[:6]}")
        db.add(sub)
        await db.flush()
        await service.sync_subscription_grants(db, sub)
        await db.commit()


async def _organisation(client, owner) -> None:
    res = await client.post("/api/v1/companies/me", headers=hdr(owner), json={"name": f"Org {owner.id.hex[:6]}"})
    assert res.status_code in (200, 201), res.text


def _job_body(title: str = "Designer") -> dict:
    return {"title": title, "description": "Design work for our product team.", "location": "Remote"}


@pytest.mark.asyncio
async def test_pro_max_unlocks_hiring_with_three_active_jobs(client, billing_on, fake_stripe, monkeypatch):  # noqa: F811
    monkeypatch.setattr(settings, "HIRING_PAYWALL_ENABLED", True)
    await seed_catalog(sell_retired=False)
    owner = await make_user()
    await _organisation(client, owner)
    blocked = await client.post("/api/v1/jobs", headers=hdr(owner), json=_job_body())
    assert blocked.status_code == 402
    assert "Max or Ultra" in blocked.text
    await _subscribe(owner, "pro_max_monthly")
    ids = []
    for i in range(3):
        res = await client.post("/api/v1/jobs", headers=hdr(owner), json=_job_body(f"Designer {i}"))
        assert res.status_code == 201, res.text
        ids.append(res.json()["id"])
    fourth = await client.post("/api/v1/jobs", headers=hdr(owner), json=_job_body("Fourth"))
    assert fourth.status_code == 402
    assert "active job limit" in fourth.text
    # Closing one frees a slot; re-opening it beyond the limit is refused.
    assert (await client.patch(f"/api/v1/jobs/{ids[0]}", headers=hdr(owner), json={"is_active": False})).status_code == 200
    assert (await client.post("/api/v1/jobs", headers=hdr(owner), json=_job_body("Fourth"))).status_code == 201
    reopen = await client.patch(f"/api/v1/jobs/{ids[0]}", headers=hdr(owner), json={"is_active": True})
    assert reopen.status_code == 402
    # Talent search is Ultra's.
    async with TestingSessionLocal() as db:
        company = await db.scalar(select(CompanyProfile).where(CompanyProfile.user_id == owner.id))
        assert not await grants.has_entitlement(db, company.user_id, "candidate_search")


@pytest.mark.asyncio
async def test_ultra_benefits_storage_and_priority_support(client, billing_on, fake_stripe):  # noqa: F811
    await seed_catalog(sell_retired=False)
    member = await make_user()
    free_quota = (await client.get("/api/v1/files/quota", headers=hdr(member))).json()["limit_bytes"]
    assert free_quota == settings.FILES_USER_QUOTA_MB * 1024 * 1024
    await _subscribe(member, "ultra_monthly")
    assert (await client.get("/api/v1/files/quota", headers=hdr(member))).json()["limit_bytes"] == 50 * 1024 * 1024 * 1024
    async with TestingSessionLocal() as db:
        assert await grants.balance(db, member.id, "team_seats") == 5
        assert await grants.has_entitlement(db, member.id, "candidate_search")
    res = await client.post(
        "/api/v1/support/tickets", headers=hdr(member),
        json={"subject": "Question", "category": "ACCOUNT", "body": "How do I add a seat?"},
    )
    assert res.status_code in (200, 201), res.text
    async with TestingSessionLocal() as db:
        ticket = await db.scalar(select(SupportTicket).where(SupportTicket.requester_id == member.id))
        assert ticket.severity == "HIGH"


@pytest.mark.asyncio
async def test_pro_gives_ten_gigabytes_and_no_hiring(client, billing_on, fake_stripe):  # noqa: F811
    await seed_catalog(sell_retired=False)
    member = await make_user()
    await _subscribe(member, "pro_monthly")
    assert (await client.get("/api/v1/files/quota", headers=hdr(member))).json()["limit_bytes"] == 10 * 1024 * 1024 * 1024
    async with TestingSessionLocal() as db:
        assert not await grants.has_entitlement(db, member.id, "applicant_pipeline")
        assert await grants.has_entitlement(db, member.id, "unlimited_applications")


@pytest.mark.asyncio
async def test_stripe_sync_dry_run_describes_only_the_three_new_prices(billing_on, monkeypatch, capsys):  # noqa: F811
    import stripe

    from app.scripts import stripe_sync

    await seed_catalog(sell_retired=False)
    writes: list[str] = []

    def no_product(pid, **_):
        raise stripe.InvalidRequestError("No such product", "id")

    monkeypatch.setattr(stripe.Product, "retrieve", no_product)
    monkeypatch.setattr(stripe.Price, "list", lambda **_: {"data": []})
    for cls, name in ((stripe.Product, "create"), (stripe.Product, "modify"), (stripe.Price, "create")):
        monkeypatch.setattr(cls, name, lambda *a, _n=name, **k: writes.append(_n))

    assert await stripe_sync.run(dry_run=True, webhook_url=None) == 0
    out = capsys.readouterr().out
    assert writes == []
    would = sorted(line.split()[2] for line in out.splitlines() if line.endswith(")") and "would be created" in line)
    assert would == sorted(f"rap_{slug}" for slug in PLAN_SLUGS)
    assert "price for rap_launch_max_monthly would be created (1299 eur month)" in out
    assert "price for rap_launch_max_yearly would be created (12990 eur year)" in out
    created = [line for line in out.splitlines() if "would be created" in line]
    assert len(created) == 8


@pytest.mark.asyncio
async def test_existing_subscriber_must_change_plan_in_portal(client, billing_on, fake_stripe):  # noqa: F811
    await seed_catalog(sell_retired=False)
    member = await make_user()
    await _subscribe(member, "pro_monthly")
    for slug in PLAN_SLUGS:
        res = await client.post("/api/v1/billing/checkout", headers=hdr(member), json={"plan": slug})
        assert res.status_code == 409
        assert "Billing" in res.text
    assert not fake_stripe.named("checkout")
    async with TestingSessionLocal() as db:
        sub = await db.scalar(select(Subscription).where(Subscription.user_id == member.id))
        sub.status = "canceled"
        await db.commit()
    await checkout(client, member, "launch_ultra_monthly")
    assert len(fake_stripe.named("checkout")) == 1
