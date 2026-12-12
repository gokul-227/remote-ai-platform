"""Five plans (owner decision D-20): only Plus, Freelancer, Hire and Hire Pro (monthly and yearly)
are sold; earlier items are retired but keep working; the plans' new benefits are enforced."""

import uuid

import pytest
from conftest import TestingSessionLocal
from sqlalchemy import select

from app.domains.billing import grants, service
from app.domains.billing.catalog import CATALOG, PLAN_SLUGS
from app.domains.billing.models import Purchase, Subscription
from app.domains.engineers.models import EngineerProfile
from tests.test_billing_phase1 import (  # noqa: F401
    billing_on,
    checkout,
    fake_stripe,
    hdr,
    make_job,
    make_user,
    seed_catalog,
)


def test_exactly_the_five_plans_are_sellable_and_yearly_is_ten_months():
    sellable = {c["slug"]: c for c in CATALOG if c.get("enabled", True)}
    assert set(sellable) == PLAN_SLUGS
    for base in ("plus", "freelancer", "hire", "hire_pro"):
        monthly = sellable.get(f"{base}_monthly") or sellable[base]
        yearly = sellable[f"{base}_yearly"]
        assert monthly["billing_interval"] == "month"
        assert yearly["billing_interval"] == "year"
        assert yearly["price_cents"] == 10 * monthly["price_cents"]
        assert yearly["grants"] == monthly["grants"]
    assert [sellable[s]["price_cents"] for s in ("plus_monthly", "freelancer_monthly", "hire", "hire_pro")] == [
        900, 1200, 9900, 29900,
    ]
    assert sellable["freelancer_monthly"]["grants"].items() >= sellable["plus_monthly"]["grants"].items()
    hire, pro = sellable["hire"]["grants"], sellable["hire_pro"]["grants"]
    assert all(k in pro for k in hire)
    assert (hire["team_seats"], pro["team_seats"]) == (2, 5)
    assert (hire["messaging_credits_monthly"], pro["messaging_credits_monthly"]) == (10, 50)


@pytest.mark.asyncio
async def test_catalogue_and_checkout_offer_only_the_plans(client, billing_on, fake_stripe):  # noqa: F811
    await seed_catalog(sell_retired=False)
    items = (await client.get("/api/v1/billing/catalog")).json()["items"]
    assert {i["slug"] for i in items} == PLAN_SLUGS
    member = await make_user()
    assert (await client.post("/api/v1/billing/checkout", headers=hdr(member), json={"plan": "ai_pack_5"})).status_code == 404
    purchase = await checkout(client, member, "plus_yearly")
    assert purchase.plan_slug == "plus_yearly"


async def _subscribe(user, slug: str) -> None:
    async with TestingSessionLocal() as db:
        from app.domains.billing.models import Plan

        plan = await db.scalar(select(Plan).where(Plan.slug == slug))
        sub = Subscription(user_id=user.id, plan_id=plan.id, status="active", stripe_subscription_id=f"sub_{slug}_{user.id.hex[:6]}")
        db.add(sub)
        await db.flush()
        await service.sync_subscription_grants(db, sub)
        await db.commit()


@pytest.mark.asyncio
async def test_hire_benefits_urgent_seats_and_messages(client, billing_on, fake_stripe):  # noqa: F811
    await seed_catalog(sell_retired=False)
    employer = await make_user()
    job = await make_job(employer)
    urgent = f"/api/v1/billing/jobs/{job}/urgent"
    assert (await client.post(urgent, headers=hdr(employer))).status_code == 402
    await _subscribe(employer, "hire")
    res = await client.post(urgent, headers=hdr(employer))
    assert res.status_code == 200, res.text
    assert (await client.post(urgent, headers=hdr(employer))).status_code == 409
    assert (await client.post(f"/api/v1/billing/jobs/{await make_job(await make_user())}/urgent", headers=hdr(employer))).status_code == 404
    async with TestingSessionLocal() as db:
        assert await grants.has_entitlement(db, employer.id, "urgent_badge", str(job))
        assert await grants.balance(db, employer.id, "team_seats") == 2
        assert await grants.balance(db, employer.id, "messaging_credits_monthly") == 10
        assert await grants.has_entitlement(db, employer.id, "employer_branding")
    # Hire has no social boost.
    assert (await client.post(f"/api/v1/billing/jobs/{job}/social-boost", headers=hdr(employer))).status_code == 402


@pytest.mark.asyncio
async def test_hire_pro_social_boost_once_a_month_joins_the_staff_queue(client, billing_on, fake_stripe):  # noqa: F811
    await seed_catalog(sell_retired=False)
    employer = await make_user()
    job = await make_job(employer)
    await _subscribe(employer, "hire_pro")
    url = f"/api/v1/billing/jobs/{job}/social-boost"
    res = await client.post(url, headers=hdr(employer))
    assert res.status_code == 200, res.text
    assert res.json()["remaining_this_month"] == 0
    assert (await client.post(url, headers=hdr(employer))).status_code == 409
    async with TestingSessionLocal() as db:
        queued = (await db.scalars(select(Purchase).where(Purchase.user_id == employer.id))).all()
        assert [(p.plan_slug, p.fulfilment_status, p.amount_total, p.subject_id) for p in queued] == [
            ("social_boost", "queued", 0, str(job))
        ]
        assert await grants.balance(db, employer.id, "team_seats") == 5


@pytest.mark.asyncio
async def test_freelancer_subscribers_are_promoted_while_public(client, billing_on, fake_stripe):  # noqa: F811
    await seed_catalog(sell_retired=False)
    member = await make_user()
    created = await client.post("/api/v1/engineers/me", headers=hdr(member), json={"headline": "Translator"})
    profile_id = created.json()["id"]
    assert profile_id not in (await client.get("/api/v1/billing/placements/profiles")).json()
    await _subscribe(member, "freelancer_monthly")
    assert profile_id in (await client.get("/api/v1/billing/placements/profiles")).json()
    async with TestingSessionLocal() as db:
        profile = await db.get(EngineerProfile, uuid.UUID(profile_id))
        profile.is_public = False
        await db.commit()
    assert profile_id not in (await client.get("/api/v1/billing/placements/profiles")).json()
