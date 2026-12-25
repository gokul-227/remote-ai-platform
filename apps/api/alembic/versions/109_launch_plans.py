"""The launch price list (owner decision OD-RAP-01, 2026-12-19): Plus, Pro, Max and Ultra.

Adds the eight launch plan rows (monthly and yearly; yearly is ten times the monthly price)
and retires the D-37 plans (Pro €9, Pro Max €29, Ultra €99) with is_active = false. Free is no
row (what a member has without a plan) and Business is agreed by contact. Retired rows stay, so
subscriptions already sold keep their benefits; they are only no longer shown or sold. New rows
are inserted, never overwritten (ON CONFLICT DO NOTHING). The values are frozen here on purpose:
this migration must not change when plans.json does (tests compare them with the catalogue).

No Stripe object is created or changed: the new rows have no stripe_price_id until the owner
creates the Prices (docs/operations/billing.md) and staff link them. Nothing is charged while
BILLING_ENABLED is off.

Revision ID: 109_launch_plans
Revises: 108_milestone_position

Rollback: `alembic downgrade 108_milestone_position` re-activates the D-37 plans and deactivates
the eight new rows (deleted only when nothing references them).
"""

import json
import uuid

import sqlalchemy as sa

from alembic import op

revision = "109_launch_plans"
down_revision = "108_milestone_position"
branch_labels = None
depends_on = None


PLANS = [
    {
        "slug": "launch_plus_monthly",
        "name": "Plus",
        "description": "More AI each day than Free, unlimited job applications, profile insights, a "
        "plan badge and 5 GB of files.",
        "audience": "member",
        "price_cents": 299,
        "billing_interval": "month",
        "sort_order": 1,
        "grants": {
            "ai_allowance_multiplier": 2,
            "unlimited_applications": True,
            "profile_insights": True,
            "premium_badge": True,
            "storage_quota_mb": 5120,
        },
    },
    {
        "slug": "launch_plus_yearly",
        "name": "Plus",
        "description": "More AI each day than Free, unlimited job applications, profile insights, a "
        "plan badge and 5 GB of files.",
        "audience": "member",
        "price_cents": 2990,
        "billing_interval": "year",
        "sort_order": 2,
        "grants": {
            "ai_allowance_multiplier": 2,
            "unlimited_applications": True,
            "profile_insights": True,
            "premium_badge": True,
            "storage_quota_mb": 5120,
        },
    },
    {
        "slug": "launch_pro_monthly",
        "name": "Pro",
        "description": "Everything in Plus with more AI, a priority applicant flag employers can "
        "see, a promoted freelancer profile, 80 proposals a month and 10 GB of files.",
        "audience": "member",
        "price_cents": 699,
        "billing_interval": "month",
        "sort_order": 3,
        "grants": {
            "ai_allowance_multiplier": 5,
            "unlimited_applications": True,
            "profile_insights": True,
            "premium_badge": True,
            "storage_quota_mb": 10240,
            "priority_applicant": True,
            "promoted_profile": True,
            "proposals_monthly": 80,
        },
    },
    {
        "slug": "launch_pro_yearly",
        "name": "Pro",
        "description": "Everything in Plus with more AI, a priority applicant flag employers can "
        "see, a promoted freelancer profile, 80 proposals a month and 10 GB of files.",
        "audience": "member",
        "price_cents": 6990,
        "billing_interval": "year",
        "sort_order": 4,
        "grants": {
            "ai_allowance_multiplier": 5,
            "unlimited_applications": True,
            "profile_insights": True,
            "premium_badge": True,
            "storage_quota_mb": 10240,
            "priority_applicant": True,
            "promoted_profile": True,
            "proposals_monthly": 80,
        },
    },
    {
        "slug": "launch_max_monthly",
        "name": "Max",
        "description": "Everything in Pro with more AI, plus hiring: up to 3 active jobs and "
        "freelance projects, an applicant pipeline, a branded company page, 10 "
        "messages a month to people you are not connected with, 2 extra team seats and 25 "
        "GB of files.",
        "audience": "employer",
        "price_cents": 1299,
        "billing_interval": "month",
        "sort_order": 5,
        "grants": {
            "ai_allowance_multiplier": 10,
            "unlimited_applications": True,
            "profile_insights": True,
            "premium_badge": True,
            "storage_quota_mb": 25600,
            "priority_applicant": True,
            "promoted_profile": True,
            "proposals_monthly": 80,
            "applicant_pipeline": True,
            "employer_branding": True,
            "active_jobs_limit": 3,
            "messaging_credits_monthly": 10,
            "team_seats": 2,
        },
    },
    {
        "slug": "launch_max_yearly",
        "name": "Max",
        "description": "Everything in Pro with more AI, plus hiring: up to 3 active jobs and "
        "freelance projects, an applicant pipeline, a branded company page, 10 "
        "messages a month to people you are not connected with, 2 extra team seats and 25 "
        "GB of files.",
        "audience": "employer",
        "price_cents": 12990,
        "billing_interval": "year",
        "sort_order": 6,
        "grants": {
            "ai_allowance_multiplier": 10,
            "unlimited_applications": True,
            "profile_insights": True,
            "premium_badge": True,
            "storage_quota_mb": 25600,
            "priority_applicant": True,
            "promoted_profile": True,
            "proposals_monthly": 80,
            "applicant_pipeline": True,
            "employer_branding": True,
            "active_jobs_limit": 3,
            "messaging_credits_monthly": 10,
            "team_seats": 2,
        },
    },
    {
        "slug": "launch_ultra_monthly",
        "name": "Ultra",
        "description": "Everything in Max with more AI, plus up to 25 active jobs, Featured and "
        "Urgent badges, talent search, 50 messages a month, one social and newsletter "
        "boost of a job a month, priority support, 5 extra team seats and 50 GB of files.",
        "audience": "employer",
        "price_cents": 1999,
        "billing_interval": "month",
        "sort_order": 7,
        "grants": {
            "ai_allowance_multiplier": 20,
            "unlimited_applications": True,
            "profile_insights": True,
            "premium_badge": True,
            "storage_quota_mb": 51200,
            "priority_applicant": True,
            "promoted_profile": True,
            "proposals_monthly": 80,
            "applicant_pipeline": True,
            "employer_branding": True,
            "active_jobs_limit": 25,
            "messaging_credits_monthly": 50,
            "featured_eligible_posts": True,
            "urgent_eligible_posts": True,
            "candidate_search": True,
            "social_boosts_monthly": 1,
            "priority_support": True,
            "team_seats": 5,
        },
    },
    {
        "slug": "launch_ultra_yearly",
        "name": "Ultra",
        "description": "Everything in Max with more AI, plus up to 25 active jobs, Featured and "
        "Urgent badges, talent search, 50 messages a month, one social and newsletter "
        "boost of a job a month, priority support, 5 extra team seats and 50 GB of files.",
        "audience": "employer",
        "price_cents": 19990,
        "billing_interval": "year",
        "sort_order": 8,
        "grants": {
            "ai_allowance_multiplier": 20,
            "unlimited_applications": True,
            "profile_insights": True,
            "premium_badge": True,
            "storage_quota_mb": 51200,
            "priority_applicant": True,
            "promoted_profile": True,
            "proposals_monthly": 80,
            "applicant_pipeline": True,
            "employer_branding": True,
            "active_jobs_limit": 25,
            "messaging_credits_monthly": 50,
            "featured_eligible_posts": True,
            "urgent_eligible_posts": True,
            "candidate_search": True,
            "social_boosts_monthly": 1,
            "priority_support": True,
            "team_seats": 5,
        },
    },
]

NEW_SLUGS = [p["slug"] for p in PLANS]
RETIRED = ["pro_monthly", "pro_max_monthly", "ultra_monthly"]


def upgrade() -> None:
    insert = sa.text(
        "INSERT INTO plans (id, name, slug, price_cents, billing_interval, entitlements, is_active, "
        "description, audience, mode, currency, duration_days, target, trial_days, sort_order) "
        "VALUES (:id, :name, :slug, :price_cents, :billing_interval, CAST(:entitlements AS JSONB), true, "
        ":description, :audience, 'subscription', 'eur', NULL, NULL, NULL, :sort_order) "
        "ON CONFLICT (slug) DO NOTHING"
    )
    for plan in PLANS:
        op.execute(
            insert.bindparams(
                id=uuid.uuid5(uuid.NAMESPACE_URL, f"rap-plan:{plan['slug']}"),
                name=plan["name"],
                slug=plan["slug"],
                price_cents=plan["price_cents"],
                billing_interval=plan["billing_interval"],
                entitlements=json.dumps(plan["grants"]),
                description=plan["description"],
                audience=plan["audience"],
                sort_order=plan["sort_order"],
            )
        )
    op.execute(
        sa.text("UPDATE plans SET is_active = false WHERE slug IN :slugs").bindparams(
            sa.bindparam("slugs", value=tuple(RETIRED), expanding=True)
        )
    )


def downgrade() -> None:
    op.execute(
        sa.text("UPDATE plans SET is_active = true WHERE slug IN :slugs").bindparams(
            sa.bindparam("slugs", value=tuple(RETIRED), expanding=True)
        )
    )
    slugs = sa.bindparam("slugs", value=tuple(NEW_SLUGS), expanding=True)
    op.execute(sa.text("UPDATE plans SET is_active = false WHERE slug IN :slugs").bindparams(slugs))
    op.execute(
        sa.text(
            "DELETE FROM plans p WHERE p.slug IN :slugs "
            "AND NOT EXISTS (SELECT 1 FROM subscriptions s WHERE s.plan_id = p.id) "
            "AND NOT EXISTS (SELECT 1 FROM billing_purchases b WHERE b.plan_id = p.id)"
        ).bindparams(sa.bindparam("slugs", value=tuple(NEW_SLUGS), expanding=True))
    )
