"""Read-only production smoke check of Stripe billing. Never charges, never writes.

    python -m app.scripts.billing_smoke [--webhook-url URL] [--from-catalog]

Uses STRIPE_SECRET_KEY as configured (a live key is fine: a restricted key
`rk_live_...` with read access to Products, Prices and Webhook Endpoints is
enough and preferred). It only calls Stripe *list* endpoints:

1. lists our products (`rap_*`) and their active prices;
2. checks every active plan's lookup key `rap_<slug>` resolves to an active
   price with the plan's amount, currency and interval;
3. checks the webhook endpoint for --webhook-url exists, is enabled and
   subscribes to every event billing needs (scripts/stripe_sync.WEBHOOK_EVENTS).

Plans come from the `plans` table; --from-catalog uses
app/domains/billing/catalog.py instead (no database needed). Prints ids and
names only, never secrets. Exit code 0 = all good, 1 = problems found,
2 = not configured.
"""

import argparse
import asyncio
from dataclasses import dataclass
from typing import Any

import stripe

from app.core.config import settings
from app.scripts.stripe_sync import DEFAULT_WEBHOOK_URL, WEBHOOK_EVENTS

# Billing cannot work without these; the marketplace ones are optional.
REQUIRED_EVENTS = [e for e in WEBHOOK_EVENTS if not e.startswith("payment_intent.")]


@dataclass(frozen=True)
class PlanSpec:
    slug: str
    price_cents: int
    currency: str
    interval: str | None  # None = one-off


def _specs_from_catalog() -> list[PlanSpec]:
    from app.domains.billing.catalog import CATALOG, CURRENCY

    return [
        PlanSpec(
            item["slug"],
            item["price_cents"],
            CURRENCY,
            None if item["mode"] == "payment" else item["billing_interval"],
        )
        for item in CATALOG
        if item.get("enabled", True)
    ]


async def _specs_from_db() -> list[PlanSpec]:
    from sqlalchemy import select

    from app.core import database
    from app.domains.billing.models import Plan

    async with database.AsyncSessionFactory() as db:
        plans = (
            await db.scalars(
                select(Plan).where(Plan.mode != "free", Plan.is_active.is_(True)).order_by(Plan.sort_order)
            )
        ).all()
    return [
        PlanSpec(p.slug, p.price_cents, p.currency, None if p.mode == "payment" else p.billing_interval)
        for p in plans
    ]


def _all(listing: Any) -> list[dict[str, Any]]:
    return list(listing.auto_paging_iter()) if hasattr(listing, "auto_paging_iter") else list(listing.get("data", []))


def check(key: str, specs: list[PlanSpec], webhook_url: str) -> list[str]:
    """Run the read-only checks; returns the problems found."""
    problems: list[str] = []

    products = [p for p in _all(stripe.Product.list(api_key=key, limit=100)) if str(p.get("id", "")).startswith("rap_")]
    print(f"products: {len(products)} rap_* products")
    for product in products:
        print(f"  {product['id']} {'active' if product.get('active') else 'INACTIVE'}")

    lookups = [f"rap_{s.slug}" for s in specs]
    prices: dict[str, dict[str, Any]] = {}
    for start in range(0, len(lookups), 10):  # Stripe accepts up to 10 lookup keys per call
        batch = lookups[start : start + 10]
        for price in _all(stripe.Price.list(api_key=key, lookup_keys=batch, active=True, limit=100)):
            prices[str(price.get("lookup_key"))] = price
    print(f"prices: {len(prices)} of {len(specs)} lookup keys found")
    for spec in specs:
        lookup = f"rap_{spec.slug}"
        found = prices.get(lookup)
        if found is None:
            problems.append(f"lookup key {lookup} has no active price")
            continue
        price = found
        recurring = (price.get("recurring") or {}).get("interval")
        if price.get("unit_amount") != spec.price_cents or price.get("currency") != spec.currency or recurring != spec.interval:
            problems.append(
                f"{lookup}: Stripe has {price.get('unit_amount')} {price.get('currency')} {recurring or 'one-off'}, "
                f"plan is {spec.price_cents} {spec.currency} {spec.interval or 'one-off'}"
            )
        else:
            print(f"  {lookup} -> {price['id']} ok")

    endpoints = _all(stripe.WebhookEndpoint.list(api_key=key, limit=100))
    endpoint = next((e for e in endpoints if e.get("url") == webhook_url), None)
    if endpoint is None:
        problems.append(f"no webhook endpoint for {webhook_url}")
    else:
        if endpoint.get("status") != "enabled":
            problems.append(f"webhook {endpoint['id']} is {endpoint.get('status')}, not enabled")
        events = set(endpoint.get("enabled_events") or [])
        missing = [] if "*" in events else [e for e in REQUIRED_EVENTS if e not in events]
        if missing:
            problems.append(f"webhook {endpoint['id']} misses events: {', '.join(missing)}")
        else:
            print(f"webhook {endpoint['id']} {endpoint.get('status')} with all {len(REQUIRED_EVENTS)} billing events")
    return problems


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--webhook-url", default=DEFAULT_WEBHOOK_URL)
    parser.add_argument("--from-catalog", action="store_true", help="check catalog.py instead of the plans table")
    args = parser.parse_args(argv)
    key = settings.STRIPE_SECRET_KEY or ""
    if not key.startswith(("sk_", "rk_")):
        print("not configured: STRIPE_SECRET_KEY is not a Stripe secret or restricted key")
        return 2
    print(f"mode: {'LIVE' if '_live_' in key else 'test'} (read-only; nothing is created or charged)")
    specs = _specs_from_catalog() if args.from_catalog else asyncio.run(_specs_from_db())
    try:
        problems = check(key, specs, args.webhook_url)
    except stripe.StripeError as exc:
        print(f"Stripe error: {type(exc).__name__}")
        return 1
    for problem in problems:
        print(f"PROBLEM: {problem}")
    print("OK" if not problems else f"{len(problems)} problem(s)")
    return 0 if not problems else 1


if __name__ == "__main__":
    raise SystemExit(main())
