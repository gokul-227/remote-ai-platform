"""
Remote AI Platform — FastAPI Application Factory
"""

import asyncio
import re
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager

import sentry_sdk
import structlog
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from prometheus_fastapi_instrumentator import Instrumentator
from sentry_sdk.integrations.fastapi import FastApiIntegration
from sentry_sdk.integrations.starlette import StarletteIntegration
from sentry_sdk.types import Event, Hint

from app.core.config import settings
from app.core.database import AsyncSessionFactory, engine
from app.core.exceptions import register_exception_handlers
from app.core.health import router as health_router
from app.core.logging import configure_logging
from app.core.middleware import RateLimitMiddleware, RequestIDMiddleware, SecurityHeadersMiddleware
from app.core.organisation_context import ActiveOrganisationMiddleware
from app.domains.admin.backup_router import ops_router as backup_ops_router
from app.domains.admin.backup_router import router as admin_backup_router
from app.domains.admin.directory_router import router as admin_directory_router
from app.domains.admin.incident_router import router as incident_router
from app.domains.admin.inventory_router import router as admin_inventory_router
from app.domains.admin.moderation_router import router as moderation_router
from app.domains.admin.operations_router import router as admin_operations_router
from app.domains.admin.portfolio_router import router as admin_portfolio_router
from app.domains.admin.router import router as admin_router
from app.domains.admin.sentry_webhook import router as sentry_webhook_router
from app.domains.admin.slack_events_router import router as admin_slack_events_router
from app.domains.admin.staff_router import router as admin_staff_router
from app.domains.analytics.context import AnalyticsContextMiddleware
from app.domains.analytics.growth import router as growth_router
from app.domains.analytics.router import router as analytics_router
from app.domains.analytics.views import router as member_analytics_router
from app.domains.applications.analytics import router as hiring_analytics_router
from app.domains.applications.compare import router as compare_router
from app.domains.applications.drafts import router as application_drafts_router
from app.domains.applications.forms import router as application_forms_router
from app.domains.applications.interview_prep import router as interview_prep_router
from app.domains.applications.interviews import router as interviews_router
from app.domains.applications.mock_interview import router as mock_interview_router
from app.domains.applications.pipeline import router as pipeline_router
from app.domains.applications.router import router as applications_router
from app.domains.applications.scorecards import router as scorecards_router
from app.domains.applications.shortlist import router as shortlist_router
from app.domains.applications.status_emails import router as status_emails_router
from app.domains.assistant.router import router as assistant_router
from app.domains.auth.mfa import router as mfa_router

# Domain routers — imported as they are implemented
from app.domains.auth.router import router as auth_router
from app.domains.auth.workos_router import router as workos_auth_router
from app.domains.billing.admin_router import router as billing_admin_router
from app.domains.billing.router import router as billing_router
from app.domains.browser.library import router as browser_library_router
from app.domains.browser.router import router as browser_router
from app.domains.channels.router import router as channels_router
from app.domains.companies.domain_verification import router as domain_verification_router
from app.domains.companies.members_router import router as organisation_members_router
from app.domains.companies.router import router as companies_router
from app.domains.companies.talent_pools import router as talent_pools_router
from app.domains.contracts.router import router as contracts_router
from app.domains.deliverables.router import router as deliverables_router
from app.domains.documents.router import router as documents_router
from app.domains.endorsements.router import router as endorsements_router
from app.domains.engineers.router import router as engineers_router
from app.domains.engineers.tailoring import router as tailoring_router
from app.domains.events.router import router as events_router
from app.domains.files.router import router as files_router
from app.domains.github.router import router as github_router
from app.domains.groups.router import router as groups_router
from app.domains.jobs.ats import router as job_ats_router
from app.domains.jobs.bulk import router as jobs_bulk_router
from app.domains.jobs.list_cache import PublishJobChangesMiddleware
from app.domains.jobs.preferences_router import router as job_preferences_router
from app.domains.jobs.resume_match import router as job_resume_match_router
from app.domains.jobs.router import router as jobs_router
from app.domains.jobs.saved_searches import router as saved_job_searches_router
from app.domains.matching.router import router as matching_router
from app.domains.meetings.calendar_feed import router as calendar_feed_router
from app.domains.meetings.router import router as meetings_router
from app.domains.network.contacts import router as contacts_router
from app.domains.network.members import router as members_router
from app.domains.network.router import router as network_router
from app.domains.notifications.router import router as notifications_router
from app.domains.payments.router import router as payments_router
from app.domains.projects.demos import router as project_demos_router
from app.domains.projects.router import router as projects_router
from app.domains.quality.router import router as quality_router
from app.domains.saved_jobs.router import router as saved_jobs_router
from app.domains.search.router import router as search_router
from app.domains.seo.router import router as seo_router
from app.domains.slack.router import admin_router as slack_admin_router
from app.domains.slack.router import router as slack_router
from app.domains.slack_connect.router import admin_router as slack_connect_admin_router
from app.domains.slack_connect.router import router as slack_connect_router
from app.domains.social.admin_router import router as admin_feed_router
from app.domains.social.router import router as social_router
from app.domains.support.router import router as support_router
from app.domains.support.router import staff_router as support_staff_router
from app.domains.tasks.router import router as background_router
from app.domains.trust.router import router as trust_router

logger = structlog.get_logger(__name__)

_EMAIL = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
_QUERY_SECRET = re.compile(r"((?:token|code|key|secret|signature|sig)[^=&]*=)[^&]*", re.IGNORECASE)


def _sentry_before_send(event: Event, hint: Hint) -> Event | None:
    """Best-effort scrub of common sensitive fields before an event is sent.

    IMPORTANT: `send_default_pii=False` (set in init_sentry below) does NOT
    stop request bodies from being attached to events -- that gate only
    covers things like the client IP and cookies (via
    RequestExtractor.extract_into_event in the SDK's WSGI/ASGI integrations,
    `attach_request_body` defaults to True independent of send_default_pii).
    So a JSON body posted to e.g. /auth/login, /auth/register, or
    /auth/reset-password *is* captured under event["request"]["data"] when an
    unhandled exception occurs during that request, up to
    `max_request_body_size` -- this scrub is not defense-in-depth, it is the
    only thing standing between "user submits a password" and "that password
    sits in Sentry in cleartext." Matching is substring-based (not exact-key)
    so field-name variants -- new_password, current_password, reset_token,
    password_hash, stripe_secret_key, client_secret, etc. -- are all caught
    without having to enumerate every schema field by name.
    """
    sensitive_key_substrings = (
        "authorization",
        "cookie",
        "password",
        "token",
        "secret",
        "api_key",
        "apikey",
        "email",
    )

    def _is_sensitive_key(key: str) -> bool:
        lowered = key.lower()
        return any(marker in lowered for marker in sensitive_key_substrings)

    def _scrub(value: object) -> object:
        if isinstance(value, dict):
            return {
                k: ("[Filtered]" if _is_sensitive_key(k) else _scrub(v)) for k, v in value.items()
            }
        if isinstance(value, list):
            return [_scrub(v) for v in value]
        if isinstance(value, str):
            return _EMAIL.sub("[email]", value)
        return value

    request = event.get("request")
    if isinstance(request, dict):
        for field in ("headers", "data"):
            if field in request:
                request[field] = _scrub(request[field])
        # Cookie *values* are inherently sensitive (session IDs, CSRF
        # tokens, ...) regardless of what the cookie happens to be named --
        # unlike headers/data, name-based key matching isn't the right
        # check here, so redact every cookie value outright. Belt-and-braces
        # alongside send_default_pii=False, which already keeps cookies out
        # of the event in the current SDK.
        if "cookies" in request and isinstance(request["cookies"], dict):
            request["cookies"] = dict.fromkeys(request["cookies"], "[Filtered]")
        # Callback/OTP codes and signed-URL parameters travel in query strings.
        query_string = request.get("query_string")
        if isinstance(query_string, str):
            request["query_string"] = _QUERY_SECRET.sub(r"\1[Filtered]", query_string)

    # Exception and log messages often interpolate the address an operation
    # was about (PRIV-01); keep the message, drop the address.
    for exc in (event.get("exception") or {}).get("values") or []:
        if isinstance(exc, dict) and isinstance(exc.get("value"), str):
            exc["value"] = _EMAIL.sub("[email]", exc["value"])
    logentry = event.get("logentry")
    if isinstance(logentry, dict) and isinstance(logentry.get("message"), str):
        logentry["message"] = _EMAIL.sub("[email]", logentry["message"])

    return event


def init_sentry() -> None:
    """Initialize Sentry error monitoring, or do nothing at all.

    No-op by design when SENTRY_DSN is unset/empty: no network calls, no log
    lines, no warnings. This lets the SDK ship in every environment (including
    ones without a Sentry project yet) with zero behavioral change until a
    real DSN is configured.
    """
    if not settings.SENTRY_DSN:
        return

    sentry_sdk.init(
        dsn=settings.SENTRY_DSN,
        environment=settings.APP_ENV,
        release=settings.GIT_SHA,
        traces_sample_rate=settings.SENTRY_TRACES_SAMPLE_RATE,
        # Off by default in recent SDK versions; set explicitly so this stays
        # true even if the SDK's own default ever changes. PII (request IP,
        # cookies) must never be sent to Sentry.
        send_default_pii=False,
        # Defaults to True in the SDK: it captures a snapshot of every local
        # variable in every frame of a captured exception's stack trace.
        # send_default_pii=False does NOT gate this -- it's a fully separate
        # option -- so without this explicit override, an unhandled exception
        # raised while a plaintext password, JWT, or resume text is sitting
        # in a local variable (e.g. inside AuthService.verify_token or
        # EngineerService.upload_resume) would ship that value to Sentry in
        # cleartext, bypassing _sentry_before_send entirely (it only scrubs
        # event["request"], never event["exception"]["values"][*]["stacktrace"]).
        include_local_variables=False,
        before_send=_sentry_before_send,
        integrations=[StarletteIntegration(), FastApiIntegration()],
    )


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    """Application lifespan — runs startup and shutdown logic."""
    settings.validate_production_settings()
    configure_logging()
    logger.info(
        "Remote AI Platform starting",
        version=settings.APP_VERSION,
        environment=settings.APP_ENV,
    )

    # Startup: verify DB connectivity, seed data
    #
    # NOTE: migrations are intentionally NOT run here. `alembic upgrade head`
    # already runs once, pre-boot, in start-production.sh (see docker-compose's
    # comment on the `api` service) before this process's uvicorn is even
    # exec'd -- and local dev/CI run `alembic upgrade head` as an explicit
    # manual/CI step (see CLAUDE.md). Re-running it here via a `subprocess.run`
    # child process was pure duplication: that child re-imports alembic +
    # the entire SQLAlchemy model graph (via alembic/env.py's model imports)
    # a SECOND time, on top of everything this same parent process already
    # imported to build the FastAPI app (all 20+ domain routers, LiteLLM,
    # boto3, Sentry, prometheus-fastapi-instrumentator, ...). On Render's
    # free tier (512MB), running parent + this migration child concurrently
    # was enough to exceed the memory limit and get OOM-killed a few seconds
    # into every fresh boot -- reproduced locally via
    # `docker run --memory=512m --memory-swap=512m` against the production
    # Docker target: OOMKilled=true right after "Database connection
    # verified", with no further log output (subprocess output is buffered
    # via capture_output=True and only logged after the child exits, which
    # it never got to). Removing this redundant re-run fixes the OOM without
    # touching migration correctness -- migrations still run exactly once,
    # just before uvicorn starts instead of after.
    try:
        async with engine.begin() as conn:
            await conn.run_sync(lambda c: c.execute(__import__("sqlalchemy").text("SELECT 1")))
        logger.info("Database connection verified")
    except Exception as e:
        logger.error("Database connection failed", error=str(e))
        raise

    # Durable email delivery (MAIL-01): only when a provider is configured.
    from app.services.email.outbox import email_enabled, run_dispatcher

    dispatcher = (
        asyncio.create_task(run_dispatcher(AsyncSessionFactory)) if email_enabled() else None
    )

    async def _refresh_flag_overrides() -> None:
        """Keep staff feature-flag overrides and Slack event policies current on every API instance."""
        from app.core.feature_flags import refresh_overrides
        from app.services import slack_events

        while True:
            for refresh in (refresh_overrides, slack_events.refresh):
                try:
                    async with AsyncSessionFactory() as flag_db:
                        await refresh(flag_db)
                except Exception as exc:  # table missing before migration, DB blip: keep env values
                    logger.debug("staff override refresh skipped", error=type(exc).__name__)
            await asyncio.sleep(60)

    flag_refresher = asyncio.create_task(_refresh_flag_overrides())

    yield

    # Shutdown
    flag_refresher.cancel()
    if dispatcher is not None:
        dispatcher.cancel()
    await engine.dispose()
    logger.info("Remote AI Platform shutdown complete")


def create_app() -> FastAPI:
    init_sentry()

    # /docs, /redoc and /openapi.json map the entire API surface (every route,
    # request/response schema, auth requirements) for whoever requests them --
    # a fine dev convenience, but in production it's a free recon tool for
    # attackers and was previously enabled unconditionally regardless of
    # environment. Gate them on the same is_production check already used
    # elsewhere (validate_production_settings, seed-data auto-run) so a single
    # Render env var (or the RENDER=true fallback) can't leave this mismatched.
    docs_enabled = not settings.is_production
    app = FastAPI(
        title="Remote AI Platform",
        description=(
            "AI-powered remote work marketplace — "
            "Aggregate remote jobs, match professionals with AI, and connect talent with organizations."
        ),
        version=settings.APP_VERSION,
        docs_url="/docs" if docs_enabled else None,
        redoc_url="/redoc" if docs_enabled else None,
        openapi_url="/openapi.json" if docs_enabled else None,
        lifespan=lifespan,
    )

    # ── Middleware ─────────────────────────────────────────────────────────────
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.CORS_ORIGINS,
        allow_credentials="*" not in settings.CORS_ORIGINS,
        allow_methods=["*"],
        allow_headers=["*"],
        # Let the browser read pagination totals and correlation ids.
        expose_headers=["X-Total-Count", "X-Total-Count-Capped", "X-Next-Cursor", "X-Request-ID"],
    )
    app.add_middleware(GZipMiddleware, minimum_size=1000)
    # Bumps the shared job-list cache generation before a response that changed jobs.
    app.add_middleware(PublishJobChangesMiddleware)
    app.add_middleware(RateLimitMiddleware)
    app.add_middleware(SecurityHeadersMiddleware)
    app.add_middleware(RequestIDMiddleware)
    # RAP-F-021: the organisation a multi-organisation member chose for this request.
    app.add_middleware(ActiveOrganisationMiddleware)
    # Do Not Track / Global Privacy Control and first-touch sign-up attribution (analytics).
    app.add_middleware(AnalyticsContextMiddleware)

    # ── Exception handlers ────────────────────────────────────────────────────
    register_exception_handlers(app)

    # ── Prometheus metrics ─────────────────────────────────────────────────────
    Instrumentator(
        should_group_status_codes=False,
        should_ignore_untemplated=True,
        should_respect_env_var=True,
        should_instrument_requests_inprogress=True,
        excluded_handlers=["/metrics", "/api/v1/health", "/health/live", "/health/ready"],
        inprogress_name="remote_ai_platform_inprogress_requests",
        inprogress_labels=True,
    ).instrument(app).expose(app, endpoint="/metrics", include_in_schema=False)

    # ── Root & API Routers ─────────────────────────────────────────────────────
    # Register health router at root for standard cloud load balancers (/health/live, /health/ready)
    app.include_router(health_router)

    prefix = "/api/v1"
    app.include_router(health_router, prefix=prefix)
    app.include_router(auth_router, prefix=prefix)
    app.include_router(workos_auth_router, prefix=prefix)
    app.include_router(engineers_router, prefix=prefix)
    app.include_router(companies_router, prefix=prefix)
    app.include_router(organisation_members_router, prefix=prefix)
    app.include_router(job_preferences_router, prefix=prefix)
    app.include_router(saved_job_searches_router, prefix=prefix)
    app.include_router(jobs_bulk_router, prefix=prefix)  # before /jobs/{job_id} routes
    app.include_router(jobs_router, prefix=prefix)
    app.include_router(job_ats_router, prefix=prefix)
    app.include_router(job_resume_match_router, prefix=prefix)
    app.include_router(tailoring_router, prefix=prefix)
    app.include_router(application_drafts_router, prefix=prefix)
    app.include_router(interview_prep_router, prefix=prefix)
    app.include_router(mock_interview_router, prefix=prefix)
    app.include_router(pipeline_router, prefix=prefix)
    app.include_router(interviews_router, prefix=prefix)
    app.include_router(scorecards_router, prefix=prefix)
    app.include_router(compare_router, prefix=prefix)
    app.include_router(hiring_analytics_router, prefix=prefix)
    app.include_router(shortlist_router, prefix=prefix)
    app.include_router(talent_pools_router, prefix=prefix)
    app.include_router(status_emails_router, prefix=prefix)
    app.include_router(application_forms_router, prefix=prefix)
    app.include_router(calendar_feed_router, prefix=prefix)
    app.include_router(domain_verification_router, prefix=prefix)
    app.include_router(search_router, prefix=prefix)
    app.include_router(matching_router, prefix=prefix)
    app.include_router(admin_staff_router, prefix=prefix)
    app.include_router(admin_slack_events_router, prefix=prefix)
    app.include_router(admin_backup_router, prefix=prefix)
    app.include_router(backup_ops_router, prefix=prefix)
    app.include_router(admin_router, prefix=prefix)
    app.include_router(incident_router, prefix=prefix)
    app.include_router(admin_inventory_router, prefix=prefix)
    app.include_router(admin_directory_router, prefix=prefix)
    app.include_router(project_demos_router, prefix=prefix)
    app.include_router(moderation_router, prefix=prefix)
    app.include_router(saved_jobs_router, prefix=prefix)
    app.include_router(applications_router, prefix=prefix)
    app.include_router(projects_router, prefix=prefix)
    app.include_router(notifications_router, prefix=prefix)
    app.include_router(network_router, prefix=prefix)
    app.include_router(members_router, prefix=prefix)
    app.include_router(contacts_router, prefix=prefix)
    app.include_router(social_router, prefix=prefix)
    app.include_router(admin_feed_router, prefix=prefix)
    app.include_router(contracts_router, prefix=prefix)
    app.include_router(deliverables_router, prefix=prefix)
    app.include_router(meetings_router, prefix=prefix)
    app.include_router(support_router, prefix=prefix)
    app.include_router(support_staff_router, prefix=prefix)
    app.include_router(assistant_router, prefix=prefix)
    app.include_router(channels_router, prefix=prefix)
    app.include_router(endorsements_router, prefix=prefix)
    app.include_router(documents_router, prefix=prefix)
    app.include_router(files_router, prefix=prefix)
    app.include_router(github_router, prefix=prefix)
    app.include_router(trust_router, prefix=prefix)
    app.include_router(payments_router, prefix=prefix)
    app.include_router(billing_router, prefix=prefix)
    app.include_router(billing_admin_router, prefix=prefix)
    app.include_router(groups_router, prefix=prefix)
    app.include_router(quality_router, prefix=prefix)
    app.include_router(analytics_router, prefix=prefix)
    app.include_router(growth_router, prefix=prefix)
    app.include_router(member_analytics_router, prefix=prefix)
    app.include_router(mfa_router, prefix=prefix)
    app.include_router(sentry_webhook_router, prefix=prefix)
    app.include_router(browser_router, prefix=prefix)
    app.include_router(browser_library_router, prefix=prefix)
    app.include_router(admin_operations_router, prefix=prefix)
    app.include_router(admin_portfolio_router, prefix=prefix)
    app.include_router(background_router, prefix=prefix)
    app.include_router(seo_router, prefix=prefix)
    app.include_router(events_router, prefix=prefix)
    app.include_router(slack_router, prefix=prefix)
    app.include_router(slack_admin_router, prefix=prefix)
    app.include_router(slack_connect_router, prefix=prefix)
    app.include_router(slack_connect_admin_router, prefix=prefix)

    return app


app = create_app()
