"""Five plans (owner decision D-20): Plus, Freelancer, Hire and Hire Pro, monthly and yearly.

Adds the six new plan rows, gives Hire and Hire Pro their new benefits, and retires
every other sellable item (is_active = false). Retired rows stay, so what members
already bought keeps working; they are only no longer shown or sold. Prices are
inserted, never overwritten (ON CONFLICT DO NOTHING for new rows; existing Hire and
Hire Pro keep the price staff set). The values are frozen here on purpose: this
migration must not change when catalog.py does.

No Stripe object is created or changed: the new rows have no stripe_price_id until
the owner creates the Prices (docs/operations/billing.md) and staff link them.

Revision ID: 098_five_plans
Revises: 097_profile_images

Rollback: `alembic downgrade 097_profile_images` re-activates the retired items,
restores Hire and Hire Pro's earlier benefits and descriptions, and deactivates the
six new rows (deleted only when nothing references them).
"""

import json
import uuid

import sqlalchemy as sa

from alembic import op

revision = "098_five_plans"
down_revision = "097_profile_images"
branch_labels = None
depends_on = None

PLANS = [
    {
        "slug": "hire",
        "name": "Hire",
        "description": "Feature or mark Urgent any of your job posts, an applicant pipeline, a branded and featured company page, 2 extra team seats and 10 messages a month to people you are not connected with.",
        "audience": "employer",
        "price_cents": 9900,
        "billing_interval": "month",
        "sort_order": 5,
        "grants": {
            "featured_eligible_posts": True,
            "urgent_eligible_posts": True,
            "applicant_pipeline": True,
            "featured_company_page": True,
            "employer_branding": True,
            "team_seats": 2,
            "messaging_credits_monthly": 10,
        },
        "trial_days": None,
    },
    {
        "slug": "hire_pro",
        "name": "Hire Pro",
        "description": "Everything in Hire, plus candidate search, 5 extra team seats, 50 messages a month and one social and newsletter boost of a job a month.",
        "audience": "employer",
        "price_cents": 29900,
        "billing_interval": "month",
        "sort_order": 7,
        "grants": {
            "featured_eligible_posts": True,
            "urgent_eligible_posts": True,
            "applicant_pipeline": True,
            "featured_company_page": True,
            "employer_branding": True,
            "team_seats": 5,
            "messaging_credits_monthly": 50,
            "candidate_search": True,
            "social_boosts_monthly": 1,
        },
        "trial_days": None,
    },
    {
        "slug": "plus_monthly",
        "name": "Plus",
        "description": "Five times the free weekly AI calls, unlimited job applications, profile insights, a Plus badge and a priority applicant flag employers can see.",
        "audience": "member",
        "price_cents": 900,
        "billing_interval": "month",
        "sort_order": 1,
        "grants": {
            "ai_allowance_multiplier": 5,
            "unlimited_applications": True,
            "profile_insights": True,
            "premium_badge": True,
            "priority_applicant": True,
        },
        "trial_days": 7,
    },
    {
        "slug": "plus_yearly",
        "name": "Plus (yearly)",
        "description": "Five times the free weekly AI calls, unlimited job applications, profile insights, a Plus badge and a priority applicant flag employers can see.",
        "audience": "member",
        "price_cents": 9000,
        "billing_interval": "year",
        "sort_order": 2,
        "grants": {
            "ai_allowance_multiplier": 5,
            "unlimited_applications": True,
            "profile_insights": True,
            "premium_badge": True,
            "priority_applicant": True,
        },
        "trial_days": None,
    },
    {
        "slug": "freelancer_monthly",
        "name": "Freelancer",
        "description": "Everything in Plus, a promoted profile and 80 extra proposals a month on freelance projects.",
        "audience": "member",
        "price_cents": 1200,
        "billing_interval": "month",
        "sort_order": 3,
        "grants": {
            "ai_allowance_multiplier": 5,
            "unlimited_applications": True,
            "profile_insights": True,
            "premium_badge": True,
            "priority_applicant": True,
            "promoted_profile": True,
            "proposals_monthly": 80,
        },
        "trial_days": None,
    },
    {
        "slug": "freelancer_yearly",
        "name": "Freelancer (yearly)",
        "description": "Everything in Plus, a promoted profile and 80 extra proposals a month on freelance projects.",
        "audience": "member",
        "price_cents": 12000,
        "billing_interval": "year",
        "sort_order": 4,
        "grants": {
            "ai_allowance_multiplier": 5,
            "unlimited_applications": True,
            "profile_insights": True,
            "premium_badge": True,
            "priority_applicant": True,
            "promoted_profile": True,
            "proposals_monthly": 80,
        },
        "trial_days": None,
    },
    {
        "slug": "hire_yearly",
        "name": "Hire (yearly)",
        "description": "Feature or mark Urgent any of your job posts, an applicant pipeline, a branded and featured company page, 2 extra team seats and 10 messages a month to people you are not connected with.",
        "audience": "employer",
        "price_cents": 99000,
        "billing_interval": "year",
        "sort_order": 6,
        "grants": {
            "featured_eligible_posts": True,
            "urgent_eligible_posts": True,
            "applicant_pipeline": True,
            "featured_company_page": True,
            "employer_branding": True,
            "team_seats": 2,
            "messaging_credits_monthly": 10,
        },
        "trial_days": None,
    },
    {
        "slug": "hire_pro_yearly",
        "name": "Hire Pro (yearly)",
        "description": "Everything in Hire, plus candidate search, 5 extra team seats, 50 messages a month and one social and newsletter boost of a job a month.",
        "audience": "employer",
        "price_cents": 299000,
        "billing_interval": "year",
        "sort_order": 8,
        "grants": {
            "featured_eligible_posts": True,
            "urgent_eligible_posts": True,
            "applicant_pipeline": True,
            "featured_company_page": True,
            "employer_branding": True,
            "team_seats": 5,
            "messaging_credits_monthly": 50,
            "candidate_search": True,
            "social_boosts_monthly": 1,
        },
        "trial_days": None,
    },
]

RETIRED = [
    "ai_pack_10",
    "ai_pack_25",
    "ai_pack_5",
    "apply_pack_20",
    "candidate_database",
    "employer_branding",
    "extra_seat",
    "featured_job",
    "freelancer_plus",
    "job_pack_10",
    "job_pack_5",
    "messaging_pack_10",
    "messaging_pack_50",
    "premium_monthly",
    "premium_yearly",
    "profile_boost",
    "proposal_pack_20",
    "proposal_pack_80",
    "social_boost",
    "sponsored_topup_100",
    "sponsored_topup_250",
    "sponsored_topup_50",
    "urgent_badge",
]

NEW_SLUGS = [p["slug"] for p in PLANS if p["slug"] not in ("hire", "hire_pro")]

PREVIOUS = {
    "hire": {
        "description": "Feature any of your job posts while subscribed, an applicant pipeline "
        "and a featured company page.",
        "sort_order": 60,
        "entitlements": {
            "featured_eligible_posts": True,
            "applicant_pipeline": True,
            "featured_company_page": True,
        },
    },
    "hire_pro": {
        "description": "Everything in Hire, plus candidate search and 50 messaging credits a month.",
        "sort_order": 70,
        "entitlements": {
            "featured_eligible_posts": True,
            "applicant_pipeline": True,
            "featured_company_page": True,
            "candidate_search": True,
            "messaging_credits_monthly": 50,
        },
    },
}


def upgrade() -> None:
    insert = sa.text(
        "INSERT INTO plans (id, name, slug, price_cents, billing_interval, entitlements, is_active, "
        "description, audience, mode, currency, duration_days, target, trial_days, sort_order) "
        "VALUES (:id, :name, :slug, :price_cents, :billing_interval, CAST(:entitlements AS JSONB), true, "
        ":description, :audience, 'subscription', 'eur', NULL, NULL, :trial_days, :sort_order) "
        "ON CONFLICT (slug) DO NOTHING"
    )
    update = sa.text(
        "UPDATE plans SET entitlements = CAST(:entitlements AS JSONB), description = :description, "
        "sort_order = :sort_order, is_active = true WHERE slug = :slug"
    )
    for plan in PLANS:
        params = {
            "name": plan["name"],
            "slug": plan["slug"],
            "price_cents": plan["price_cents"],
            "billing_interval": plan["billing_interval"],
            "entitlements": json.dumps(plan["grants"]),
            "description": plan["description"],
            "audience": plan["audience"],
            "trial_days": plan["trial_days"],
            "sort_order": plan["sort_order"],
        }
        if plan["slug"] in ("hire", "hire_pro"):
            op.execute(
                update.bindparams(
                    **{k: params[k] for k in ("entitlements", "description", "sort_order", "slug")}
                )
            )
        else:
            op.execute(
                insert.bindparams(
                    id=uuid.uuid5(uuid.NAMESPACE_URL, f"rap-plan:{plan['slug']}"), **params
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
    for slug, prev in PREVIOUS.items():
        op.execute(
            sa.text(
                "UPDATE plans SET entitlements = CAST(:entitlements AS JSONB), description = :description, "
                "sort_order = :sort_order WHERE slug = :slug"
            ).bindparams(
                entitlements=json.dumps(prev["entitlements"]),
                description=prev["description"],
                sort_order=prev["sort_order"],
                slug=slug,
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
