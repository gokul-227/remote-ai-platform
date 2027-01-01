"""
Analytics Domain Schemas.
"""

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field

# One event taxonomy (docs/analytics/EVENTS.md): `object_action`, snake_case, closed set.
# Each event names the ONLY properties it may carry. Anything else is dropped before
# storage and before forwarding to PostHog; tests/test_analytics_taxonomy.py fails when a
# call site sends a property outside this allow-list. Values are short tokens (see
# TOKEN_RE): never names, emails, messages, profile or resume text, prompts, source
# code or free-text search terms.
#
# Keeping this a closed set (rather than free-form event names) is what makes the admin
# funnel meaningful and keeps the ingestion endpoint from becoming an unbounded log sink.
EVENT_PROPERTIES: dict[str, frozenset[str]] = {
    # Visitor stage: entry page of a visit, aggregate only (no visitor id).
    "landing_viewed": frozenset({"page", "referrer_type"}),
    "cta_clicked": frozenset({"source", "cta"}),
    # Sign-up and verification (server side; attribution rides on signup_completed only).
    "signup_started": frozenset({"method", "source"}),
    "signup_completed": frozenset(
        {
            "provider",
            "referred",
            "landing",
            "referrer",
            "utm_source",
            "utm_medium",
            "utm_campaign",
            "utm_content",
            "landing_page",
        }
    ),
    "email_verified": frozenset({"provider"}),
    # Onboarding: the profile set-up screen opened / the first profile saved.
    "onboarding_started": frozenset({"step"}),
    "onboarding_completed": frozenset({"has_resume"}),
    "profile_completed": frozenset(),  # legacy name of onboarding_completed (before 2026-12-31)
    # Activation: first applied, saved a job, posted a job or created a project (once per member).
    "first_value_reached": frozenset({"action", "days_since_signup"}),
    "search_performed": frozenset({"surface", "has_query", "has_location", "filter_count", "result_bucket"}),
    "match_viewed": frozenset({"job_id"}),
    "application_submitted": frozenset({"job_id"}),
    "outbound_apply": frozenset({"job_id"}),
    "external_confirmed": frozenset({"job_id"}),
    "project_created": frozenset(),
    "message_sent": frozenset(),
    "feature_used": frozenset({"feature"}),
    # First authenticated request of a calendar day after the sign-up day (server side).
    "returning_session": frozenset({"days_since_signup"}),
    # Free -> paid: prompt shown (limit reached, menu, comparison page), CTA clicked, checkout opened.
    "upgrade_prompt_shown": frozenset({"source"}),
    "upgrade_clicked": frozenset({"source", "plan"}),
    "checkout_started": frozenset({"source", "plan"}),
    # Subscriptions: wired, but emitted only while BILLING_ENABLED (off in production).
    "subscription_started": frozenset({"plan", "status"}),
    "subscription_converted": frozenset({"plan"}),
    "subscription_cancelled": frozenset({"plan"}),
    "support_requested": frozenset({"category", "severity"}),
    "referral_attributed": frozenset({"channel"}),
    "integration_used": frozenset({"integration", "action"}),
}
EVENT_NAMES: frozenset[str] = frozenset(EVENT_PROPERTIES)

# Events a browser may send to POST /analytics/events. State changes (sign-up,
# activation, subscriptions, support, referrals, returning sessions) are recorded
# by the server where they happen, so a client can neither fake nor block them.
CLIENT_EVENTS: frozenset[str] = frozenset(
    {
        "landing_viewed",
        "cta_clicked",
        "signup_started",
        "onboarding_started",
        "search_performed",
        "feature_used",
        "integration_used",
        "upgrade_prompt_shown",
        "upgrade_clicked",
        "checkout_started",
    }
)

# Property values: short tokens only (enum-like labels, ids, numbers, booleans).
MAX_PROPERTIES_KEYS = 8
MAX_PROPERTY_VALUE_LENGTH = 64
TOKEN_RE = r"[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}"


class AnalyticsEventCreate(BaseModel):
    event_name: str = Field(..., max_length=64)
    properties: dict[str, Any] = Field(default_factory=dict)


class AnalyticsEventResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    event_name: str
    user_id: uuid.UUID | None
    properties: dict[str, Any]
    created_at: datetime


class FunnelSummaryRow(BaseModel):
    event_name: str
    day: str
    # How many times it happened (events, not people).
    count: int
    # How many people: distinct members, plus distinct browsers without an account that ran
    # our script (known crawlers are never recorded). Browsers count once per day.
    people: int = 0


class AnalyticsSummaryResponse(BaseModel):
    rows: list[FunnelSummaryRow]
    # Distinct people per event over the last 30 days (see FunnelSummaryRow.people).
    people_30_days: dict[str, int] = Field(default_factory=dict)
    origins: list[dict[str, str | int]] = Field(default_factory=list)
