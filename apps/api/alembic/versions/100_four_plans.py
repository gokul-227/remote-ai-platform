"""Four plans (owner decision D-37): Free, Pro, Pro Max and Ultra, monthly only.

Adds the three paid plan rows (Free is no row: it is what a member has without a plan) and
retires the D-20 plans (Plus, Freelancer, Hire, Hire Pro, monthly and yearly) with
is_active = false. Retired rows stay, so subscriptions already sold keep their benefits; they
are only no longer shown or sold. New rows are inserted, never overwritten (ON CONFLICT DO
NOTHING). The values are frozen here on purpose: this migration must not change when
catalog.py does. No trials, no add-on packs.

No Stripe object is created or changed: the new rows have no stripe_price_id until the owner
creates the three Prices (docs/operations/billing.md) and staff link them.

Revision ID: 100_four_plans
Revises: 099_resume_parse_job

Rollback: `alembic downgrade 099_resume_parse_job` re-activates the D-20 plans and deactivates
the three new rows (deleted only when nothing references them).
"""

import json
import uuid

import sqlalchemy as sa

from alembic import op

revision = "100_four_plans"
down_revision = "099_resume_parse_job"
branch_labels = None
depends_on = None

PLANS = [
    {
        "slug": "pro_monthly",
        "name": "Pro",
        "description": "Unlimited job applications, 80 proposals a month and a promoted freelancer profile, 12 AI calls a week, profile insights, a Pro badge, a priority applicant flag employers can see and 10 GB of files.",
        "audience": "member",
        "price_cents": 900,
        "billing_interval": "month",
        "sort_order": 1,
        "grants": {
            "ai_allowance_multiplier": 12,
            "unlimited_applications": True,
            "profile_insights": True,
            "premium_badge": True,
            "priority_applicant": True,
            "promoted_profile": True,
            "proposals_monthly": 80,
            "storage_quota_mb": 10240,
        },
    },
    {
        "slug": "pro_max_monthly",
        "name": "Pro Max",
        "description": "Everything in Pro, plus hiring: up to 3 active jobs and freelance projects, an applicant pipeline with AI match scores, a branded company page, 10 messages a month to people you are not connected with and 2 team seats.",
        "audience": "employer",
        "price_cents": 2900,
        "billing_interval": "month",
        "sort_order": 2,
        "grants": {
            "ai_allowance_multiplier": 12,
            "unlimited_applications": True,
            "profile_insights": True,
            "premium_badge": True,
            "priority_applicant": True,
            "promoted_profile": True,
            "proposals_monthly": 80,
            "storage_quota_mb": 10240,
            "applicant_pipeline": True,
            "employer_branding": True,
            "active_jobs_limit": 3,
            "team_seats": 2,
            "messaging_credits_monthly": 10,
        },
    },
    {
        "slug": "ultra_monthly",
        "name": "Ultra",
        "description": "Everything in Pro Max, plus up to 25 active jobs, Featured and Urgent badges, talent search, 50 messages a month, 5 team seats, one social and newsletter boost of a job a month, priority support and 50 GB of files.",
        "audience": "employer",
        "price_cents": 9900,
        "billing_interval": "month",
        "sort_order": 3,
        "grants": {
            "ai_allowance_multiplier": 12,
            "unlimited_applications": True,
            "profile_insights": True,
            "premium_badge": True,
            "priority_applicant": True,
            "promoted_profile": True,
            "proposals_monthly": 80,
            "storage_quota_mb": 51200,
            "applicant_pipeline": True,
            "employer_branding": True,
            "active_jobs_limit": 25,
            "team_seats": 5,
            "messaging_credits_monthly": 50,
            "featured_eligible_posts": True,
            "urgent_eligible_posts": True,
            "candidate_search": True,
            "social_boosts_monthly": 1,
            "priority_support": True,
        },
    },
]

RETIRED = [
    "freelancer_monthly",
    "freelancer_yearly",
    "hire",
    "hire_pro",
    "hire_pro_yearly",
    "hire_yearly",
    "plus_monthly",
    "plus_yearly",
]

NEW_SLUGS = [p["slug"] for p in PLANS]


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
