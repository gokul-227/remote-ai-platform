"""On a migrated PostgreSQL database: after `alembic upgrade head` exactly the launch plans (OD-RAP-01:
Plus, Pro, Max, Ultra, monthly and yearly) are sellable, with plans.json's prices and the catalogue's
benefits; the D-37 and D-20 plans are retired, never deleted."""

import os
from urllib.parse import urlsplit

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.domains.billing.catalog import CATALOG, D20_PLAN_SLUGS, D37_PLAN_SLUGS, PLAN_SLUGS
from app.domains.billing.models import Plan

URL = os.environ.get("TEST_POSTGRES_URL")
pytestmark = pytest.mark.skipif(not URL, reason="TEST_POSTGRES_URL not set")


@pytest.mark.asyncio
async def test_head_sells_exactly_the_four_plan_set():
    assert URL
    assert urlsplit(URL).hostname in {"localhost", "127.0.0.1", "::1"}
    engine = create_async_engine(URL)
    try:
        async with async_sessionmaker(engine)() as db:
            plans = {p.slug: p for p in (await db.scalars(select(Plan))).all()}
        active = {slug for slug, p in plans.items() if p.is_active}
        assert active == {"free", *PLAN_SLUGS}
        assert plans["free"].mode == "free"
        assert plans["free"].price_cents == 0
        assert D20_PLAN_SLUGS | D37_PLAN_SLUGS <= set(plans)  # retired, never deleted
        assert not any(plans[s].is_active for s in D37_PLAN_SLUGS)
        catalog = {c["slug"]: c for c in CATALOG}
        for slug in PLAN_SLUGS:
            assert plans[slug].mode == "subscription"
            assert plans[slug].price_cents == catalog[slug]["price_cents"]
            assert plans[slug].billing_interval == catalog[slug]["billing_interval"]
            assert plans[slug].trial_days is None
            assert plans[slug].entitlements == catalog[slug]["grants"]
    finally:
        await engine.dispose()
