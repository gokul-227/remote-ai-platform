"""Monetize v2: weekly AI calls, weekly application allowance, Apply pack.

Revision ID: 081_monetize_v2
Revises: 080_billing_followups

- ai_usage_logs.billing_source (nullable): who paid for an AI call
  ("weekly" allowance, AI credit "pack", or "platform" work). Existing rows
  stay null and do not count against anyone's weekly calls.
- Seeds the `apply_pack_20` plan (EUR 4.99, 20 application credits) from
  app/domains/billing/catalog.py; an existing slug is left alone. Run
  `python -m app.scripts.stripe_sync` afterwards to create its Stripe product
  and price (lookup key rap_apply_pack_20).
- Premium plans: adds the `unlimited_applications` grant to their
  entitlements and refreshes the description (existing subscribers are
  covered by their `premium_badge` grant). AI pack descriptions now say
  "after your free weekly AI calls". Prices are not touched.

No new tables (so no new RLS), no CONCURRENTLY, nothing dropped.
"""

import json
import uuid

import sqlalchemy as sa

from alembic import op

revision = "081_monetize_v2"
down_revision = "080_billing_followups"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("ai_usage_logs", sa.Column("billing_source", sa.String(10), nullable=True))

    from app.domains.billing.catalog import CATALOG

    by_slug = {item["slug"]: item for item in CATALOG}
    item = by_slug["apply_pack_20"]
    op.execute(
        sa.text(
            "INSERT INTO plans (id, name, slug, price_cents, billing_interval, entitlements, is_active, "
            "description, audience, mode, currency, duration_days, target, trial_days, sort_order) "
            "VALUES (:id, :name, :slug, :price_cents, :billing_interval, CAST(:entitlements AS JSONB), "
            "true, :description, :audience, :mode, 'eur', :duration_days, :target, NULL, :sort_order) "
            "ON CONFLICT (slug) DO NOTHING"
        ).bindparams(
            id=uuid.uuid5(uuid.NAMESPACE_URL, f"rap-plan:{item['slug']}"),
            name=item["name"],
            slug=item["slug"],
            price_cents=item["price_cents"],
            billing_interval=item["billing_interval"],
            entitlements=json.dumps(item["grants"]),
            description=item["description"],
            audience=item["audience"],
            mode=item["mode"],
            duration_days=item["duration_days"],
            target=item["target"],
            sort_order=item["sort_order"],
        )
    )
    for slug in ("premium_monthly", "premium_yearly"):
        op.execute(
            sa.text(
                "UPDATE plans SET entitlements = CAST(entitlements AS JSONB) || "
                "CAST(:extra AS JSONB) WHERE slug = :slug"
            ).bindparams(extra=json.dumps({"unlimited_applications": True}), slug=slug)
        )
    for slug in ("premium_monthly", "ai_pack_5", "ai_pack_10", "ai_pack_25"):
        op.execute(
            sa.text("UPDATE plans SET description = :d WHERE slug = :slug").bindparams(
                d=by_slug[slug]["description"], slug=slug
            )
        )


def downgrade() -> None:
    # The Apply pack row is kept if anything references it (purchases RESTRICT).
    op.execute(
        "DELETE FROM plans WHERE slug = 'apply_pack_20' AND NOT EXISTS "
        "(SELECT 1 FROM billing_purchases WHERE billing_purchases.plan_id = plans.id) AND NOT EXISTS "
        "(SELECT 1 FROM subscriptions WHERE subscriptions.plan_id = plans.id)"
    )
    op.drop_column("ai_usage_logs", "billing_source")
