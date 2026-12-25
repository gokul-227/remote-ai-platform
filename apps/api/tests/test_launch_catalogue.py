"""The launch price list (OD-RAP-01) is the one source of prices, and while billing is off no
feature is blocked behind a paid plan (OD-RAP-02, "Free during launch").

plans.json feeds the pricing pages (shared/plans.ts) and the sellable `plans` rows (catalog.py,
seeded by migration 109_launch_plans), so the price a member sees is the price checkout charges.
"""

import importlib.util
import json
import uuid
from pathlib import Path

import pytest
from conftest import TestingSessionLocal
from sqlalchemy import select

from app.core.config import settings
from app.domains.auth.models import UserRole
from app.domains.billing import applications, hiring, team
from app.domains.billing.catalog import (
    CATALOG,
    D37_PLAN_SLUGS,
    LAUNCH_ITEMS,
    PLAN_SLUGS,
    launch_slug,
)
from app.domains.billing.models import Plan, Purchase
from app.domains.payments.plans import PLANS
from tests.test_billing_phase1 import (  # noqa: F401
    billing_on,
    checkout,
    fake_stripe,
    hdr,
    make_user,
    seed_catalog,
)

ROOT = Path(__file__).resolve().parents[1]


def _migration():
    path = ROOT / "alembic" / "versions" / "109_launch_plans.py"
    spec = importlib.util.spec_from_file_location("m109", path)
    assert spec
    assert spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_sellable_plans_are_the_launch_list_from_plans_json():
    on_sale = {c["slug"]: c for c in CATALOG if c.get("enabled", True)}
    assert set(on_sale) == PLAN_SLUGS
    paid = [p for p in PLANS.values() if p.monthly_cents]
    assert [p.name for p in paid] == ["Plus", "Pro", "Max", "Ultra"]
    for plan in paid:
        monthly, yearly = on_sale[launch_slug(plan.name, False)], on_sale[launch_slug(plan.name, True)]
        assert (monthly["name"], monthly["price_cents"], monthly["billing_interval"]) == (plan.name, plan.monthly_cents, "month")
        assert (yearly["name"], yearly["price_cents"], yearly["billing_interval"]) == (plan.name, plan.yearly_cents, "year")
        assert monthly["grants"] == yearly["grants"]
        assert monthly["grants"]["storage_quota_mb"] == plan.limits["storage_gb"] * 1024
    # Free and Business (contact us) are never sold; no retired price is on sale.
    assert not {c["slug"] for c in on_sale.values() if c["name"] in ("Free", "Business")}
    assert {c["price_cents"] for c in on_sale.values()} == {299, 2990, 699, 6990, 1299, 12990, 1999, 19990}
    assert not D37_PLAN_SLUGS & set(on_sale)
    # The plans stack: each one gives at least what the cheaper one does.
    grants = [on_sale[launch_slug(p.name, False)]["grants"] for p in paid]
    for lower, higher in zip(grants, grants[1:], strict=False):
        assert set(lower) <= set(higher)
    assert "applicant_pipeline" not in grants[1]
    assert grants[2]["applicant_pipeline"]
    assert "candidate_search" not in grants[2]
    assert grants[3]["candidate_search"]
    # Extra seats on top of the free ones, as plans.json lists them: Max 2, Ultra 5.
    assert (grants[2]["team_seats"], grants[3]["team_seats"]) == (2, 5)


def test_migration_freezes_the_launch_values():
    m = _migration()
    assert m.revision == "109_launch_plans"
    assert len(m.revision) <= 32
    assert m.down_revision == "108_milestone_position"
    assert set(m.RETIRED) == D37_PLAN_SLUGS
    items = {c["slug"]: c for c in LAUNCH_ITEMS}
    assert {p["slug"] for p in m.PLANS} == set(items) == PLAN_SLUGS
    for p in m.PLANS:
        c = items[p["slug"]]
        assert (p["name"], p["price_cents"], p["billing_interval"], p["grants"], p["description"]) == (
            c["name"], c["price_cents"], c["billing_interval"], c["grants"], c["description"],
        )
        json.dumps(p["grants"])


def test_pricing_page_and_admin_console_read_plans_json():
    shared = (ROOT.parents[1] / "shared" / "plans.ts").read_text()
    assert "apps/api/app/domains/payments/plans.json" in shared
    assert "launch_" in shared  # the frontends build the same slugs as launch_slug()


@pytest.mark.asyncio
async def test_catalogue_and_checkout_charge_the_listed_price(client, billing_on, fake_stripe):  # noqa: F811
    await seed_catalog(sell_retired=False)
    catalog = (await client.get("/api/v1/billing/catalog")).json()
    listed = {i["slug"]: i["price_cents"] for i in catalog["items"]}
    assert set(listed) == PLAN_SLUGS
    member = await make_user()
    purchase = await checkout(client, member, "launch_plus_yearly")
    async with TestingSessionLocal() as db:
        plan = await db.scalar(select(Plan).where(Plan.slug == "launch_plus_yearly"))
        assert plan.price_cents == listed["launch_plus_yearly"] == PLANS["Plus"].yearly_cents
        row = await db.get(Purchase, purchase.id)
        assert row.plan_id == plan.id
    session = fake_stripe.named("checkout")[0]
    assert session["line_items"][0]["price"] == "price_launch_plus_yearly"


@pytest.mark.asyncio
async def test_staff_cannot_reprice_a_launch_plan_outside_plans_json(client, billing_on, fake_stripe):  # noqa: F811
    await seed_catalog(sell_retired=False)
    h = hdr(await make_user(UserRole.ADMIN))
    url = "/api/v1/admin/billing/plans/launch_pro_monthly"
    refused = await client.patch(url, headers=h, json={"reason": "discount", "price_cents": 499})
    assert refused.status_code == 409
    assert "plans.json" in refused.text
    assert (await client.patch(url, headers=h, json={"reason": "rename", "name": "Pro+"})).status_code == 409
    # Availability and wording stay editable; so does the price of everything else.
    paused = await client.patch(url, headers=h, json={"reason": "pause", "is_active": False, "price_cents": 699})
    assert paused.status_code == 200
    assert paused.json()["is_active"] is False
    other = await client.patch("/api/v1/admin/billing/plans/featured_job", headers=h, json={"reason": "Launch price", "price_cents": 3900})
    assert other.status_code == 200
    assert not fake_stripe.named("checkout")


@pytest.mark.asyncio
async def test_billing_off_blocks_nothing_behind_a_paid_plan(monkeypatch):
    """OD-RAP-02: every plan is free during launch; plan limits apply only once billing is on."""
    monkeypatch.setattr(settings, "BILLING_ENABLED", False)
    monkeypatch.setattr(settings, "HIRING_PAYWALL_ENABLED", True)
    member = await make_user()

    class Company:
        id = uuid.uuid4()
        user_id = uuid.uuid4()  # an organisation whose owner holds no plan

    async with TestingSessionLocal() as db:
        assert hiring.paywall_on() is False
        assert await hiring.has_hiring_plan(db, Company())
        for key in (hiring.HIRE, hiring.HIRE_PRO):
            await hiring.require_hiring(db, member, Company(), key=key, strict=True)
        await hiring.require_job_slot(db, member, Company())
        await team.require_seat(db, Company())
        assert not await team.message_credit_needed(db, member.id, uuid.uuid4(), None)
        for _ in range(settings.BILLING_FREE_APPLICATIONS_WEEKLY + 3):
            await applications.spend_application(db, member.id)
        assert (await applications.application_status(db, member.id))["enforced"] is False
