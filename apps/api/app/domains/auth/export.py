"""What "download my data" returns (GDPR access and portability, DATA-02).

An explicit list, not a walk over every foreign key: a row is exported only
when the user is its *subject* (owner, author, participant, recipient), never
merely because they reviewed or moderated it, and each table drops columns
that are capabilities, provider internals, or other people's/staff details.
`tests/test_data_export.py` fails when a table that references users or
profiles is neither exported nor listed in EXCLUDED with a reason.
"""

import enum
import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import Table, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

import app.domains.billing.models  # noqa: F401  (registers subscriptions; not imported by app.main)
from app.core.database import Base
from app.domains.auth.models import User


@dataclass(frozen=True)
class Source:
    """Rows of `table` where any `by` column equals the given scope's id."""

    table: str
    by: tuple[str, ...]
    scope: str = "user"  # "user" | "engineer_profile" | "company_profile" | "conversation"
    drop: frozenset[str] = field(default_factory=frozenset)


# Capabilities and provider internals, never personal data.
_ALWAYS_DROP = frozenset({"resume_url", "auth_subject", "idempotency_key", "provider_reference"})

SOURCES: tuple[Source, ...] = (
    Source("user_identities", ("user_id",), drop=frozenset({"subject"})),
    Source("engineer_profiles", ("user_id",)),
    Source("company_profiles", ("user_id",)),
    Source("organisation_members", ("user_id",)),
    # RAP-F-056: talent pools an organisation put the member in (not who added them).
    Source("talent_pool_members", ("user_id",), drop=frozenset({"added_by"})),
    # RAP-F-088: the feed exists and when it was used; never the token (only its hash is stored).
    Source("calendar_feeds", ("user_id",), drop=frozenset({"token_hash"})),
    # Pools of the organisation the member owns (its hiring records travel with the owner).
    Source("talent_pools", ("company_id",), scope="company_profile", drop=frozenset({"created_by"})),
    Source("hiring_email_templates", ("company_id",), scope="company_profile", drop=frozenset({"updated_by"})),
    Source("application_forms", ("company_id",), scope="company_profile", drop=frozenset({"updated_by"})),
    # Company pages the member follows.
    Source("company_follows", ("user_id",)),
    Source("user_skills", ("user_id",)),
    Source("user_trust_scores", ("user_id",)),
    Source("user_verifications", ("user_id",), drop=frozenset({"reviewed_by_id"})),
    Source("notifications", ("user_id",)),
    Source("notification_preferences", ("user_id",)),
    Source("push_subscriptions", ("user_id",), drop=frozenset({"token"})),
    Source("notification_digest_items", ("user_id",)),
    Source("job_preferences", ("user_id",)),
    Source("saved_job_searches", ("user_id",)),
    Source("file_nodes", ("owner_id",), drop=frozenset({"object_key"})),
    Source("file_node_tags", ("node_id",), scope="owned_file"),
    Source("meeting_recordings", ("file_id",), scope="owned_file"),
    Source("channel_canvases", ("channel_id",), scope="owned_channel"),
    Source("file_stars", ("user_id",)),
    # The in-app browser library; history is the member's own and exported in full.
    Source("browser_bookmarks", ("user_id",)),
    Source("browser_history", ("user_id",)),
    Source("browser_downloads", ("user_id",)),
    # Emails sent to the user (MAIL-01); delivery internals are not personal data.
    Source(
        "email_outbox",
        ("user_id",),
        drop=frozenset({"event_key", "locked_until", "provider_message_id", "next_attempt_at"}),
    ),
    Source("saved_jobs", ("user_id",)),
    Source("job_applications", ("user_id",)),
    Source("recommendations", ("user_id",)),
    Source("job_matches", ("engineer_id",), scope="engineer_profile"),
    Source("ai_usage_logs", ("user_id",)),
    Source("ai_reports", ("user_id",)),
    # Practice interviews (RAP-F-043): questions, the member's answers and the feedback.
    Source("mock_interviews", ("user_id",)),
    Source("mock_interview_turns", ("user_id",)),
    Source("assistant_actions", ("user_id",)),
    Source("posts", ("author_id",)),
    Source("post_comments", ("author_id",)),
    Source("post_likes", ("user_id",)),
    Source("feed_topic_follows", ("user_id",)),
    Source("news_reports", ("reporter_id",)),
    Source("groups", ("owner_id",)),
    Source("group_memberships", ("user_id",)),
    Source("events", ("organizer_id",)),
    Source("event_rsvps", ("user_id",)),
    Source("group_posts", ("author_id",)),
    Source("connections", ("sender_id", "receiver_id")),
    Source("user_blocks", ("blocker_id",)),
    Source("member_referrals", ("inviter_id", "member_id"), drop=frozenset({"inviter_id", "member_id"})),
    Source("member_invites", ("inviter_id",), drop=frozenset({"token_hash"})),
    Source("contact_invites", ("inviter_id",)),
    Source("conversations", ("participant_one_id", "participant_two_id")),
    # Both directions of the user's own conversations.
    Source("messages", ("conversation_id",), scope="conversation"),
    Source("contracts", ("client_id", "worker_id")),
    Source("meetings", ("organizer_id",), drop=frozenset({"join_url"})),
    Source("meeting_participants", ("user_id",)),
    Source("channels", ("owner_id",)),
    Source("channel_members", ("user_id",)),
    Source("channel_message_reactions", ("user_id",)),
    Source("channel_pins", ("pinned_by_id",)),
    Source("channel_saved_messages", ("user_id",)),
    Source("channel_messages", ("author_id",), drop=frozenset({"client_token"})),
    Source("skill_endorsements", ("endorser_id", "endorsee_id")),
    Source("documents", ("owner_id",)),
    Source("document_versions", ("author_id",)),
    Source("document_shares", ("user_id",)),
    Source("document_comments", ("author_id",)),
    Source("document_share_links", ("created_by_id",), drop=frozenset({"token_hash"})),
    # Profiles, jobs and posts the member viewed (their own browsing history).
    Source("content_views", ("viewer_id",), drop=frozenset({"viewer_key"})),
    Source("github_connections", ("user_id",), drop=frozenset({"token_encrypted"})),
    Source("github_review_comments", ("author_id",)),
    Source("support_tickets", ("requester_id",), drop=frozenset({"assignee_id", "version"})),
    Source("support_messages", ("author_id",)),
    Source("deliverables", ("submitted_by_id",), drop=frozenset({"file_key"})),
    Source("project_members", ("user_id",)),
    Source("project_tasks", ("assigned_user_id",)),
    Source("project_activity", ("actor_id",)),
    Source("project_reviews", ("reviewer_id", "reviewee_id")),
    Source("task_comments", ("author_id",)),
    Source("task_watchers", ("user_id",)),
    Source("task_assignment_offers", ("candidate_user_id",)),
    Source("work_submissions", ("submitted_by_id",), drop=frozenset({"reviewed_by_id"})),
    Source("work_ledger_entries", ("worker_id",), drop=frozenset({"voided_by_id"})),
    Source("payment_transactions", ("payer_id", "payee_id")),
    Source(
        "subscriptions",
        ("user_id",),
        drop=frozenset({"stripe_customer_id", "stripe_subscription_id"}),
    ),
    # Paid features. Stripe ids are provider internals; invoice links are capabilities.
    Source(
        "billing_purchases",
        ("user_id",),
        drop=frozenset(
            {"stripe_checkout_session_id", "stripe_payment_intent_id", "stripe_subscription_id"}
        ),
    ),
    Source(
        "billing_invoices",
        ("user_id",),
        drop=frozenset(
            {"stripe_invoice_id", "stripe_subscription_id", "hosted_invoice_url", "invoice_pdf"}
        ),
    ),
    Source("entitlements", ("user_id",), drop=frozenset({"source_ref"})),
    Source("sponsored_campaigns", ("user_id",)),
    Source(
        "message_credit_spends", ("user_id",), drop=frozenset({"recipient_id", "entitlement_id"})
    ),
    Source("credit_usage", ("user_id",)),
    Source("billing_referrals", ("referrer_id",)),
    # Reports the user made; who reviewed them and the moderator's notes stay internal.
    Source(
        "moderation_reports", ("reporter_id",), drop=frozenset({"reviewed_by_id", "decision_note"})
    ),
    Source("analytics_events", ("user_id",), drop=frozenset({"visitor_key"})),
    Source("audit_events", ("actor_id",), drop=frozenset({"payload"})),
    # The user's organisation's own postings and projects.
    Source("job_posts", ("company_id",), scope="company_profile"),
    Source("projects", ("company_id",), scope="company_profile"),
    Source("company_testimonials", ("company_id",), scope="company_profile"),
    # Domain verification attempts for the organisation (RAP-F-047); the emailed token's hash is not.
    Source(
        "company_domain_checks", ("company_id",), scope="company_profile", drop=frozenset({"token_hash"})
    ),
)

# User/profile-linked columns deliberately not used to select rows.
EXCLUDED: dict[tuple[str, str], str] = {
    ("application_forms", "updated_by"): "forms edited as a recruiter are the organisation's records",
    ("hiring_email_templates", "updated_by"): "templates edited as a recruiter are the organisation's records",
    ("talent_pools", "created_by"): "pools made as a recruiter are the organisation's hiring records",
    ("talent_pool_members", "added_by"): "people added as a recruiter are the organisation's hiring records",
    ("application_stage_events", "actor_id"): "pipeline moves made as a recruiter are the organisation's hiring records",
    ("interview_scorecards", "author_id"): "scorecards written as an interviewer are the organisation's hiring records",
    ("application_notes", "author_id"): "notes written as a recruiter are the organisation's hiring records",
    ("risk_flags", "reviewed_by_id"): "flags the user reviewed as staff are internal moderation records",
    (
        "company_domain_checks",
        "created_by",
    ): "exported with the organisation's checks (company_id)",
    ("incidents", "assignee_id"): "Internal operations assigned to staff, not member data",
    ("incidents", "created_by"): "Internal operations authored by staff, not member data",
    (
        "user_verifications",
        "reviewed_by_id",
    ): "verifications the user reviewed as staff are other people's data",
    ("work_submissions", "reviewed_by_id"): "submissions the user reviewed belong to the submitter",
    ("work_ledger_entries", "voided_by_id"): "entries the user voided belong to the worker",
    (
        "moderation_reports",
        "reviewed_by_id",
    ): "reports the user moderated would identify other reporters",
    (
        "task_assignment_offers",
        "offered_by_id",
    ): "offers made as an organisation hold the candidate's match data",
    ("recommendations", "engineer_id"): "already exported through user_id",
    ("messages", "sender_id"): "exported through the user's conversations, in both directions",
    ("user_blocks", "blocked_id"): "who blocked the user is never revealed",
    ("announcements", "created_by"): "platform-wide banners authored as staff, not personal data",
    (
        "call_signals",
        "from_user_id",
    ): "transient call connection data (network candidates), not content",
    (
        "call_signals",
        "to_user_id",
    ): "transient call connection data (network candidates), not content",
    ("github_oauth_states", "user_id"): "short-lived sign-in handshakes, not personal data",
    ("support_tickets", "assignee_id"): "tickets the user handled as staff belong to the requester",
    (
        "organisation_members",
        "company_id",
    ): "the user's own memberships are exported through user_id; other members are other people",
    (
        "file_versions",
        "created_by",
    ): "versions belong to the file owner (exported through file_nodes)",
    (
        "file_shares",
        "created_by",
    ): "grants on files; the user's own files are exported through file_nodes",
    ("file_activity", "actor_id"): "actions on files that may belong to other people",
    ("file_nodes", "project_id"): "project-scoped files are exported through owner_id",
    (
        "user_mfa",
        "user_id",
    ): "authenticator secret and backup-code hashes are credentials, never exported",
    (
        "mfa_sessions",
        "user_id",
    ): "verified-session markers hold session hashes only (security data)",
    (
        "document_share_links",
        "company_id",
    ): "link metadata is exported through its creator; organisation membership is not ownership",
    ("file_nodes", "company_id"): "organisation-scoped files are exported through owner_id",
    (
        "posts",
        "company_id",
    ): "company page posts are exported through author_id; colleagues' posts are their data",
    (
        "company_follows",
        "company_id",
    ): "the user's follows are exported through user_id; other followers are other people",
    ("billing_referrals", "referred_id"): "who referred the user identifies another member",
    ("billing_customers", "user_id"): "only the Stripe customer id, a provider internal",
    (
        "billing_referral_codes",
        "user_id",
    ): "the user's own referral code, shown in Settings > Billing",
    (
        "message_credit_spends",
        "recipient_id",
    ): "credits another member spent to message the user are that member's records",
    (
        "staff_roles",
        "user_id",
    ): "staff permissions are operational records, not the user's personal data",
    ("slack_identities", "user_id"): "staff Slack link for /rap, an operational record",
    ("staff_devices", "user_id"): "hashed staff sign-in devices, a security record",
    (
        "slack_connections",
        "installed_by_id",
    ): "the organisation's Slack connection, an organisation record (no personal data)",
    ("slack_oauth_states", "user_id"): "one-time Slack install states, deleted on use or expiry",
    (
        "slack_connections",
        "company_id",
    ): "the organisation's Slack connection: channel name and encrypted credentials, no personal data",
    ("slack_oauth_states", "company_id"): "one-time Slack install states, deleted on use or expiry",
    ("slack_link_codes", "user_id"): "short-lived staff linking codes, not personal data",
}


def _jsonable(value: object) -> object:
    if isinstance(value, uuid.UUID | datetime):
        return str(value)
    if isinstance(value, enum.Enum):
        return value.value
    if isinstance(value, Decimal):
        return str(value)
    return value


async def build_export(db: AsyncSession, user: User) -> dict[str, Any]:
    tables = Base.metadata.tables
    engineer = tables["engineer_profiles"]
    company = tables["company_profiles"]
    conversations = tables["conversations"]
    scopes: dict[str, Any] = {
        "user": [user.id],
        "owned_file": select(tables["file_nodes"].c.id).where(
            tables["file_nodes"].c.owner_id == user.id
        ),
        "owned_channel": select(tables["channels"].c.id).where(
            tables["channels"].c.owner_id == user.id
        ),
        "engineer_profile": select(engineer.c.id).where(engineer.c.user_id == user.id),
        "company_profile": select(company.c.id).where(company.c.user_id == user.id),
        "conversation": select(conversations.c.id).where(
            or_(
                conversations.c.participant_one_id == user.id,
                conversations.c.participant_two_id == user.id,
            )
        ),
    }
    data: dict[str, Any] = {}
    for source in SOURCES:
        table: Table | None = tables.get(source.table)
        if table is None:
            continue
        scope = scopes[source.scope]
        clauses = [table.c[col].in_(scope) for col in source.by]
        rows = (await db.execute(select(table).where(or_(*clauses)))).mappings().all()
        if rows:
            drop = _ALWAYS_DROP | source.drop
            data[source.table] = [
                {k: _jsonable(v) for k, v in row.items() if k not in drop} for row in rows
            ]
    return data


def exported_columns() -> set[tuple[str, str]]:
    """(table, column) pairs that select rows for the export."""
    return {(s.table, c) for s in SOURCES for c in s.by}


def export_generated_at() -> str:
    return datetime.now(UTC).isoformat()
