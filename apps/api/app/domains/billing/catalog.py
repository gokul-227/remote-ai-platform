"""The product catalogue, as data (the launch price list since OD-RAP-01; four plans in D-37).

This list seeds the `plans` table once (migration 078_billing_catalog) and is
what `scripts/stripe_sync_catalog.py` creates in Stripe. After seeding, the
`plans` rows are the source of truth: staff change prices in the console and
the sync script creates a new Stripe Price for the changed amount. Nothing
here is charged unless BILLING_ENABLED is on (see app/services/billing).

`grants` are the entitlements a purchase or an active subscription gives:
- bool values switch a capability on;
- int values are a quantity (credits for one-off purchases, a monthly
  allowance for subscriptions);
- `ai_allowance_multiplier` multiplies AI_FREE_MONTHLY_TOKENS.
`duration_days` bounds one-off grants: how long a placement runs (featured,
urgent, profile boost) or when unused credits expire (12 months).
"""

from typing import Any, NotRequired, TypedDict, cast

from app.domains.payments import plans as _launch


class CatalogItem(TypedDict):
    slug: str
    name: str
    description: str
    audience: str  # "employer" | "member"
    mode: str  # "payment" (one-off) | "subscription"
    price_cents: int
    billing_interval: str  # "one_time" | "month" | "year"
    duration_days: int | None
    target: str | None  # "job" when the purchase applies to one job post
    sort_order: int
    grants: dict[str, Any]
    # Optional: free trial on first subscription (once per user), and off-by-default items.
    trial_days: NotRequired[int]
    enabled: NotRequired[bool]


CURRENCY = "eur"


# ── The D-20 plans (2026-12-12), retired by D-37 ──────────────────────────────
# Plus, Freelancer, Hire and Hire Pro (monthly and yearly). Kept so subscriptions already sold
# keep their benefits; not shown, not purchasable.

PLUS_GRANTS: dict[str, Any] = {
    "ai_allowance_multiplier": 5,
    "unlimited_applications": True,
    "profile_insights": True,
    "premium_badge": True,
    "priority_applicant": True,
}
FREELANCER_GRANTS: dict[str, Any] = {
    **PLUS_GRANTS,
    "promoted_profile": True,
    "proposals_monthly": 80,
}
HIRE_GRANTS: dict[str, Any] = {
    "featured_eligible_posts": True,
    "urgent_eligible_posts": True,
    "applicant_pipeline": True,
    "featured_company_page": True,
    "employer_branding": True,
    "team_seats": 2,
    "messaging_credits_monthly": 10,
}
HIRE_PRO_GRANTS: dict[str, Any] = {
    **HIRE_GRANTS,
    "candidate_search": True,
    "team_seats": 5,
    "messaging_credits_monthly": 50,
    "social_boosts_monthly": 1,
}
PLUS_DESCRIPTION = (
    "Five times the free weekly AI calls, unlimited job applications, profile insights, "
    "a Plus badge and a priority applicant flag employers can see."
)
FREELANCER_DESCRIPTION = (
    "Everything in Plus, a promoted profile and 80 extra proposals a month on freelance projects."
)
HIRE_DESCRIPTION = (
    "Feature or mark Urgent any of your job posts, an applicant pipeline, a branded and featured "
    "company page, 2 extra team seats and 10 messages a month to people you are not connected with."
)
HIRE_PRO_DESCRIPTION = (
    "Everything in Hire, plus candidate search, 5 extra team seats, 50 messages a month and one "
    "social and newsletter boost of a job a month."
)

# ── The four plans (owner decision D-37, 2026-12-14) ─────────────────────────
# Free, Pro, Pro Max and Ultra; monthly only, no trials, no add-on packs. Paid hiring starts at
# Pro Max. The D-20 plans above stay defined (and in `plans`) so subscriptions already sold keep
# working, but are retired with every other earlier item.

GB = 1024  # storage_quota_mb is in MB
PRO_GRANTS: dict[str, Any] = {
    # 12 AI calls a week, about 50 a month (AI_FREE_CALLS_PER_WEEK is 1).
    "ai_allowance_multiplier": 12,
    "unlimited_applications": True,
    "profile_insights": True,
    "premium_badge": True,
    "priority_applicant": True,
    "promoted_profile": True,
    "proposals_monthly": 80,
    "storage_quota_mb": 10 * GB,
}
PRO_MAX_GRANTS: dict[str, Any] = {
    **PRO_GRANTS,
    "applicant_pipeline": True,
    "employer_branding": True,
    "active_jobs_limit": 3,
    "team_seats": 2,
    "messaging_credits_monthly": 10,
}
ULTRA_GRANTS: dict[str, Any] = {
    **PRO_MAX_GRANTS,
    "active_jobs_limit": 25,
    "featured_eligible_posts": True,
    "urgent_eligible_posts": True,
    "candidate_search": True,
    "team_seats": 5,
    "messaging_credits_monthly": 50,
    "social_boosts_monthly": 1,
    "priority_support": True,
    "storage_quota_mb": 50 * GB,
}
PRO_DESCRIPTION = (
    "Unlimited job applications, 80 proposals a month and a promoted freelancer profile, "
    "12 AI calls a week, profile insights, a Pro badge, a priority applicant flag employers can "
    "see and 10 GB of files."
)
PRO_MAX_DESCRIPTION = (
    "Everything in Pro, plus hiring: up to 3 active jobs and freelance projects, an applicant "
    "pipeline with AI match scores, a branded company page, 10 messages a month to people you are "
    "not connected with and 2 team seats."
)
ULTRA_DESCRIPTION = (
    "Everything in Pro Max, plus up to 25 active jobs, Featured and Urgent badges, talent search, "
    "50 messages a month, 5 team seats, one social and newsletter boost of a job a month, priority "
    "support and 50 GB of files."
)

_ITEMS: tuple[CatalogItem, ...] = (
    {
        "slug": "pro_monthly",
        "name": "Pro",
        "description": PRO_DESCRIPTION,
        "audience": "member",
        "mode": "subscription",
        "price_cents": 900,
        "billing_interval": "month",
        "duration_days": None,
        "target": None,
        "sort_order": 1,
        "grants": PRO_GRANTS,
    },
    {
        "slug": "pro_max_monthly",
        "name": "Pro Max",
        "description": PRO_MAX_DESCRIPTION,
        "audience": "employer",
        "mode": "subscription",
        "price_cents": 2900,
        "billing_interval": "month",
        "duration_days": None,
        "target": None,
        "sort_order": 2,
        "grants": PRO_MAX_GRANTS,
    },
    {
        "slug": "ultra_monthly",
        "name": "Ultra",
        "description": ULTRA_DESCRIPTION,
        "audience": "employer",
        "mode": "subscription",
        "price_cents": 9900,
        "billing_interval": "month",
        "duration_days": None,
        "target": None,
        "sort_order": 3,
        "grants": ULTRA_GRANTS,
    },
    {
        "slug": "featured_job",
        "name": "Featured job",
        "description": "Pins one job above organic results in search and on hubs for 30 days, "
        "with a visible Featured label.",
        "audience": "employer",
        "mode": "payment",
        "price_cents": 4900,
        "billing_interval": "one_time",
        "duration_days": 30,
        "target": "job",
        "sort_order": 10,
        "grants": {"featured_job": True},
    },
    {
        "slug": "job_pack_5",
        "name": "Job pack (5)",
        "description": "Five credits; each features one job for 30 days. Valid for 12 months.",
        "audience": "employer",
        "mode": "payment",
        "price_cents": 19900,
        "billing_interval": "one_time",
        "duration_days": 365,
        "target": None,
        "sort_order": 20,
        "grants": {"featured_job_credits": 5},
    },
    {
        "slug": "job_pack_10",
        "name": "Job pack (10)",
        "description": "Ten credits; each features one job for 30 days. Valid for 12 months.",
        "audience": "employer",
        "mode": "payment",
        "price_cents": 34900,
        "billing_interval": "one_time",
        "duration_days": 365,
        "target": None,
        "sort_order": 30,
        "grants": {"featured_job_credits": 10},
    },
    {
        "slug": "urgent_badge",
        "name": "Urgent badge",
        "description": "Marks one job as Urgent for 30 days.",
        "audience": "employer",
        "mode": "payment",
        "price_cents": 1900,
        "billing_interval": "one_time",
        "duration_days": 30,
        "target": "job",
        "sort_order": 40,
        "grants": {"urgent_badge": True},
    },
    {
        "slug": "social_boost",
        "name": "Social and newsletter boost",
        "description": "We share one job on our social channels and in the newsletter. "
        "Scheduled by our team after purchase.",
        "audience": "employer",
        "mode": "payment",
        "price_cents": 2900,
        "billing_interval": "one_time",
        "duration_days": None,
        "target": "job",
        "sort_order": 50,
        "grants": {"social_boost": 1},
    },
    {
        "slug": "hire",
        "name": "Hire",
        "description": HIRE_DESCRIPTION,
        "audience": "employer",
        "mode": "subscription",
        "price_cents": 9900,
        "billing_interval": "month",
        "duration_days": None,
        "target": None,
        "sort_order": 5,
        "grants": HIRE_GRANTS,
    },
    {
        "slug": "hire_pro",
        "name": "Hire Pro",
        "description": HIRE_PRO_DESCRIPTION,
        "audience": "employer",
        "mode": "subscription",
        "price_cents": 29900,
        "billing_interval": "month",
        "duration_days": None,
        "target": None,
        "sort_order": 7,
        "grants": HIRE_PRO_GRANTS,
    },
    {
        "slug": "premium_monthly",
        "name": "Premium (monthly)",
        "description": "Five times the free weekly AI calls, unlimited job applications, profile "
        "insights, a Premium badge and a priority applicant flag employers can see.",
        "audience": "member",
        "mode": "subscription",
        "price_cents": 900,
        "billing_interval": "month",
        "duration_days": None,
        "target": None,
        "sort_order": 80,
        "trial_days": 7,
        "grants": {
            "ai_allowance_multiplier": 5,
            "unlimited_applications": True,
            "profile_insights": True,
            "premium_badge": True,
            "priority_applicant": True,
        },
    },
    {
        "slug": "premium_yearly",
        "name": "Premium (yearly)",
        "description": "Premium, billed once a year.",
        "audience": "member",
        "mode": "subscription",
        "price_cents": 7900,
        "billing_interval": "year",
        "duration_days": None,
        "target": None,
        "sort_order": 90,
        "grants": {
            "ai_allowance_multiplier": 5,
            "unlimited_applications": True,
            "profile_insights": True,
            "premium_badge": True,
            "priority_applicant": True,
        },
    },
    {
        "slug": "freelancer_plus",
        "name": "Freelancer Plus",
        "description": "A promoted profile and 80 extra proposal credits a month.",
        "audience": "member",
        "mode": "subscription",
        "price_cents": 1200,
        "billing_interval": "month",
        "duration_days": None,
        "target": None,
        "sort_order": 100,
        "grants": {"promoted_profile": True, "proposals_monthly": 80},
    },
    {
        "slug": "sponsored_topup_50",
        "name": "Sponsored jobs balance (€50)",
        "description": "Prepaid balance for pay-per-click sponsored jobs. Valid for 12 months.",
        "audience": "employer",
        "mode": "payment",
        "price_cents": 5000,
        "billing_interval": "one_time",
        "duration_days": 365,
        "target": None,
        "sort_order": 110,
        "grants": {"ad_balance_cents": 5000},
    },
    {
        "slug": "sponsored_topup_100",
        "name": "Sponsored jobs balance (€100)",
        "description": "Prepaid balance for pay-per-click sponsored jobs. Valid for 12 months.",
        "audience": "employer",
        "mode": "payment",
        "price_cents": 10000,
        "billing_interval": "one_time",
        "duration_days": 365,
        "target": None,
        "sort_order": 111,
        "grants": {"ad_balance_cents": 10000},
    },
    {
        "slug": "sponsored_topup_250",
        "name": "Sponsored jobs balance (€250)",
        "description": "Prepaid balance for pay-per-click sponsored jobs. Valid for 12 months.",
        "audience": "employer",
        "mode": "payment",
        "price_cents": 25000,
        "billing_interval": "one_time",
        "duration_days": 365,
        "target": None,
        "sort_order": 112,
        "grants": {"ad_balance_cents": 25000},
    },
    {
        "slug": "candidate_database",
        "name": "Candidate database",
        "description": "Search members who opted in to be open to opportunities. Included in Hire Pro.",
        "audience": "employer",
        "mode": "subscription",
        "price_cents": 14900,
        "billing_interval": "month",
        "duration_days": None,
        "target": None,
        "sort_order": 120,
        "grants": {"candidate_search": True},
    },
    {
        "slug": "messaging_pack_10",
        "name": "Messaging credits (10)",
        "description": "Ten messages to members you have not spoken to. A credit is returned if there is no reply within 14 days. Valid for 12 months.",
        "audience": "employer",
        "mode": "payment",
        "price_cents": 2900,
        "billing_interval": "one_time",
        "duration_days": 365,
        "target": None,
        "sort_order": 130,
        "grants": {"messaging_credits": 10},
    },
    {
        "slug": "messaging_pack_50",
        "name": "Messaging credits (50)",
        "description": "Fifty messages to members you have not spoken to. A credit is returned if there is no reply within 14 days. Valid for 12 months.",
        "audience": "employer",
        "mode": "payment",
        "price_cents": 9900,
        "billing_interval": "one_time",
        "duration_days": 365,
        "target": None,
        "sort_order": 131,
        "grants": {"messaging_credits": 50},
    },
    {
        "slug": "extra_seat",
        "name": "Extra team seat",
        "description": "One more teammate on a Hire or Hire Pro subscription.",
        "audience": "employer",
        "mode": "subscription",
        "price_cents": 3900,
        "billing_interval": "month",
        "duration_days": None,
        "target": None,
        "sort_order": 140,
        "grants": {"team_seats": 1},
    },
    {
        "slug": "employer_branding",
        "name": "Employer branding",
        "description": "Cover video and testimonials on your company page, and highlighting on company hubs (labelled).",
        "audience": "employer",
        "mode": "subscription",
        "price_cents": 4900,
        "billing_interval": "month",
        "duration_days": None,
        "target": None,
        "sort_order": 150,
        "grants": {"employer_branding": True},
    },
    {
        "slug": "proposal_pack_20",
        "name": "Proposal credits (20)",
        "description": "Twenty extra proposals on freelance projects, on top of the free monthly credits. Valid for 12 months.",
        "audience": "member",
        "mode": "payment",
        "price_cents": 600,
        "billing_interval": "one_time",
        "duration_days": 365,
        "target": None,
        "sort_order": 160,
        "grants": {"proposal_credits": 20},
    },
    {
        "slug": "proposal_pack_80",
        "name": "Proposal credits (80)",
        "description": "Eighty extra proposals on freelance projects. Valid for 12 months.",
        "audience": "member",
        "mode": "payment",
        "price_cents": 1900,
        "billing_interval": "one_time",
        "duration_days": 365,
        "target": None,
        "sort_order": 161,
        "grants": {"proposal_credits": 80},
    },
    {
        "slug": "profile_boost",
        "name": "Profile boost",
        "description": "A labelled Promoted placement in people search for 7 days.",
        "audience": "member",
        "mode": "payment",
        "price_cents": 500,
        "billing_interval": "one_time",
        "duration_days": 7,
        "target": "profile",
        "sort_order": 170,
        "grants": {"profile_boost": True},
    },
    {
        "slug": "ai_pack_5",
        "name": "AI credits (€5)",
        "description": "200,000 extra AI tokens for the assistant, AI resume, cover letters and every other AI action, used after your free weekly AI calls. Valid for 12 months.",
        "audience": "member",
        "mode": "payment",
        "price_cents": 500,
        "billing_interval": "one_time",
        "duration_days": 365,
        "target": None,
        "sort_order": 180,
        "grants": {"ai_tokens": 200000},
    },
    {
        "slug": "ai_pack_10",
        "name": "AI credits (€10)",
        "description": "450,000 extra AI tokens for the assistant, AI resume, cover letters and every other AI action, used after your free weekly AI calls. Valid for 12 months.",
        "audience": "member",
        "mode": "payment",
        "price_cents": 1000,
        "billing_interval": "one_time",
        "duration_days": 365,
        "target": None,
        "sort_order": 181,
        "grants": {"ai_tokens": 450000},
    },
    {
        "slug": "ai_pack_25",
        "name": "AI credits (€25)",
        "description": "1,200,000 extra AI tokens for the assistant, AI resume, cover letters and every other AI action, used after your free weekly AI calls. Valid for 12 months.",
        "audience": "member",
        "mode": "payment",
        "price_cents": 2500,
        "billing_interval": "one_time",
        "duration_days": 365,
        "target": None,
        "sort_order": 182,
        "grants": {"ai_tokens": 1200000},
    },
    {
        "slug": "apply_pack_20",
        "name": "Apply pack (20)",
        "description": "Twenty more job applications after your 30 free applications a week. Valid for 12 months.",
        "audience": "member",
        "mode": "payment",
        "price_cents": 499,
        "billing_interval": "one_time",
        "duration_days": 365,
        "target": None,
        "sort_order": 185,
        "grants": {"application_credits": 20},
    },
    {
        "slug": "verified_badge",
        "name": "Verified badge",
        "description": "Identity and skills verification. Not available yet.",
        "audience": "member",
        "mode": "payment",
        "price_cents": 1900,
        "billing_interval": "one_time",
        "duration_days": None,
        "target": None,
        "sort_order": 190,
        "enabled": False,
        "grants": {"verified_badge": True},
    },
    {
        "slug": "plus_monthly",
        "name": "Plus",
        "description": PLUS_DESCRIPTION,
        "audience": "member",
        "mode": "subscription",
        "price_cents": 900,
        "billing_interval": "month",
        "duration_days": None,
        "target": None,
        "sort_order": 1,
        "trial_days": 7,
        "grants": PLUS_GRANTS,
    },
    {
        "slug": "plus_yearly",
        "name": "Plus (yearly)",
        "description": PLUS_DESCRIPTION,
        "audience": "member",
        "mode": "subscription",
        "price_cents": 9000,
        "billing_interval": "year",
        "duration_days": None,
        "target": None,
        "sort_order": 2,
        "grants": PLUS_GRANTS,
    },
    {
        "slug": "freelancer_monthly",
        "name": "Freelancer",
        "description": FREELANCER_DESCRIPTION,
        "audience": "member",
        "mode": "subscription",
        "price_cents": 1200,
        "billing_interval": "month",
        "duration_days": None,
        "target": None,
        "sort_order": 3,
        "grants": FREELANCER_GRANTS,
    },
    {
        "slug": "freelancer_yearly",
        "name": "Freelancer (yearly)",
        "description": FREELANCER_DESCRIPTION,
        "audience": "member",
        "mode": "subscription",
        "price_cents": 12000,
        "billing_interval": "year",
        "duration_days": None,
        "target": None,
        "sort_order": 4,
        "grants": FREELANCER_GRANTS,
    },
    {
        "slug": "hire_yearly",
        "name": "Hire (yearly)",
        "description": HIRE_DESCRIPTION,
        "audience": "employer",
        "mode": "subscription",
        "price_cents": 99000,
        "billing_interval": "year",
        "duration_days": None,
        "target": None,
        "sort_order": 6,
        "grants": HIRE_GRANTS,
    },
    {
        "slug": "hire_pro_yearly",
        "name": "Hire Pro (yearly)",
        "description": HIRE_PRO_DESCRIPTION,
        "audience": "employer",
        "mode": "subscription",
        "price_cents": 299000,
        "billing_interval": "year",
        "duration_days": None,
        "target": None,
        "sort_order": 8,
        "grants": HIRE_PRO_GRANTS,
    },
)

# ── The launch price list (owner decision OD-RAP-01, 2026-12-19) ─────────────
# Free, Plus €2.99, Pro €6.99, Max €12.99, Ultra €19.99 and Business (contact us), monthly or
# yearly (ten times the monthly price). Names, prices and limits come from one file,
# app/domains/payments/plans.json, which the pricing pages also read (shared/plans.ts): the
# items below are generated from it, so the pricing page and checkout can never disagree.
# Free and Business are no rows: Free is what a member has without a plan, Business is agreed
# by contact. The D-37 plans (Pro €9, Pro Max €29, Ultra €99) are retired like D-20 before them.

LAUNCH_SOURCE = _launch.PLANS


def launch_slug(name: str, yearly: bool) -> str:
    """`launch_plus_monthly` / `launch_plus_yearly`: never reuses a retired plan's slug."""
    return f"launch_{name.lower()}_{'yearly' if yearly else 'monthly'}"


def launch_grants(plan: _launch.Plan) -> dict[str, Any]:
    """What a launch plan gives, derived from its limits in plans.json.

    Every paid plan: more AI (its daily tokens over Free's), unlimited applications, profile
    insights, the plan badge and its storage. Pro and up add the freelancer benefits of the D-37
    Pro; Max adds hiring as the D-37 Pro Max did (3 active jobs) and Ultra as the D-37 Ultra did
    (25 active jobs and talent search). Plans with more than one seat in plans.json add that many
    team seats to the free ones.
    """
    free = LAUNCH_SOURCE["Free"].limits
    limits = plan.limits
    grants: dict[str, Any] = {
        "ai_allowance_multiplier": max(1, limits["ai_tokens_daily"] // free["ai_tokens_daily"]),
        "unlimited_applications": True,
        "profile_insights": True,
        "premium_badge": True,
        "storage_quota_mb": limits["storage_gb"] * GB,
    }
    if plan.name in ("Pro", "Max", "Ultra"):
        grants |= {"priority_applicant": True, "promoted_profile": True, "proposals_monthly": 80}
    if plan.name == "Max":
        grants |= {
            "applicant_pipeline": True,
            "employer_branding": True,
            "active_jobs_limit": PRO_MAX_GRANTS["active_jobs_limit"],
            "messaging_credits_monthly": PRO_MAX_GRANTS["messaging_credits_monthly"],
        }
    if plan.name == "Ultra":
        grants |= {
            k: v for k, v in ULTRA_GRANTS.items() if k not in PRO_GRANTS and k != "team_seats"
        }
    if limits["team_seats"] > 1:
        # As in D-37 (Pro Max adds 2, Ultra 5): seats on top of the free ones (BILLING_FREE_TEAM_SEATS).
        grants["team_seats"] = limits["team_seats"]
    return grants


def _launch_description(plan: _launch.Plan) -> str:
    """What the plan gives (its grants), in words; the planned limits are on the pricing page."""
    seats = plan.limits["team_seats"]
    files = f"{plan.limits['storage_gb']} GB of files"
    team = "" if seats == 1 else f", {seats} extra team seats"
    text = {
        "Plus": "More AI each day than Free, unlimited job applications, profile insights, a plan badge",
        "Pro": "Everything in Plus with more AI, a priority applicant flag employers can see, a promoted "
        "freelancer profile, 80 proposals a month",
        "Max": "Everything in Pro with more AI, plus hiring: up to 3 active jobs and freelance projects, "
        "an applicant pipeline, a branded company page, 10 messages a month to people you are not "
        "connected with",
        "Ultra": "Everything in Max with more AI, plus up to 25 active jobs, Featured and Urgent badges, "
        "talent search, 50 messages a month, one social and newsletter boost of a job a month, "
        "priority support",
    }[plan.name]
    return f"{text}{team} and {files}."


def _launch_items() -> tuple[CatalogItem, ...]:
    items: list[CatalogItem] = []
    paid = [p for p in LAUNCH_SOURCE.values() if p.monthly_cents]
    for rank, plan in enumerate(paid):
        for yearly in (False, True):
            assert plan.monthly_cents is not None
            items.append(
                {
                    "slug": launch_slug(plan.name, yearly),
                    "name": plan.name,
                    "description": _launch_description(plan),
                    "audience": "employer" if plan.name in ("Max", "Ultra") else "member",
                    "mode": "subscription",
                    "price_cents": plan.monthly_cents * (10 if yearly else 1),
                    "billing_interval": "year" if yearly else "month",
                    "duration_days": None,
                    "target": None,
                    "sort_order": 1 + rank * 2 + int(yearly),
                    "grants": launch_grants(plan),
                }
            )
    return tuple(items)


LAUNCH_ITEMS = _launch_items()
PLAN_SLUGS = frozenset(item["slug"] for item in LAUNCH_ITEMS)
# The D-37 plans, retired by OD-RAP-01 (still served for earlier subscriptions, never sold).
D37_PLAN_SLUGS = frozenset({"pro_monthly", "pro_max_monthly", "ultra_monthly"})
# The D-20 plans, retired by D-37 (still served for earlier subscriptions, never sold).
D20_PLAN_SLUGS = frozenset(
    {
        "plus_monthly",
        "plus_yearly",
        "freelancer_monthly",
        "freelancer_yearly",
        "hire",
        "hire_yearly",
        "hire_pro",
        "hire_pro_yearly",
    }
)
# Everything else is retired (D-20, D-37): kept so earlier purchases keep working, never sold.
CATALOG: tuple[CatalogItem, ...] = LAUNCH_ITEMS + tuple(
    item if item["slug"] in PLAN_SLUGS else cast(CatalogItem, {**item, "enabled": False})
    for item in _ITEMS
)

SLUGS = frozenset(item["slug"] for item in CATALOG)
