"""
Alembic migration environment — async SQLAlchemy 2.x.
"""

import asyncio
from logging.config import fileConfig

from sqlalchemy import pool, text
from sqlalchemy.engine import Connection
from sqlalchemy.ext.asyncio import async_engine_from_config

import app.domains.admin.announcement_models  # noqa: F401
import app.domains.admin.backup_router  # noqa: F401
import app.domains.admin.flag_models  # noqa: F401
import app.domains.admin.incident_models  # noqa: F401
import app.domains.admin.models  # noqa: F401
import app.domains.admin.slack_policy_models  # noqa: F401
import app.domains.admin.staff  # noqa: F401
import app.domains.applications.models  # noqa: F401
import app.domains.assistant.models  # noqa: F401

# All domain models must be imported here so Alembic can detect them
import app.domains.auth.models  # noqa: F401
import app.domains.billing.models  # noqa: F401
import app.domains.browser.models  # noqa: F401
import app.domains.channels.models  # noqa: F401
import app.domains.companies.models  # noqa: F401
import app.domains.contracts.models  # noqa: F401
import app.domains.deliverables.models  # noqa: F401
import app.domains.documents.models  # noqa: F401
import app.domains.endorsements.models  # noqa: F401
import app.domains.engineers.models  # noqa: F401
import app.domains.events.models  # noqa: F401
import app.domains.files.models  # noqa: F401
import app.domains.github.models  # noqa: F401
import app.domains.groups.models  # noqa: F401
import app.domains.jobs.models  # noqa: F401
import app.domains.marketplace.models  # noqa: F401
import app.domains.matching.models  # noqa: F401
import app.domains.meetings.models  # noqa: F401
import app.domains.network.models  # noqa: F401
import app.domains.notifications.models  # noqa: F401
import app.domains.payments.models  # noqa: F401
import app.domains.projects.models  # noqa: F401
import app.domains.saved_jobs.models  # noqa: F401
import app.domains.slack.models  # noqa: F401
import app.domains.slack_connect.models  # noqa: F401
import app.domains.social.models  # noqa: F401
import app.domains.support.models  # noqa: F401
import app.domains.tasks.models  # noqa: F401
import app.domains.trust.models  # noqa: F401
from alembic import context
from app.core.config import settings
from app.core.database import Base

config = context.config

# Override sqlalchemy.url from settings (respects env vars). "%" is escaped
# as "%%" because Config.set_main_option() goes through configparser, which
# treats a bare "%" as interpolation syntax and raises on a percent-encoded
# URL (e.g. a password containing "%40" for "@") — found live against a
# real deployment, see docs/ACTUAL_SYSTEM_AUDIT.md.
config.set_main_option("sqlalchemy.url", settings.DATABASE_URL.replace("%", "%%"))

if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = Base.metadata


def run_migrations_offline() -> None:
    """Run migrations in 'offline' mode (no live DB connection)."""
    url = config.get_main_option("sqlalchemy.url")
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        compare_type=True,
    )
    with context.begin_transaction():
        context.run_migrations()


# Every instance runs `alembic upgrade head` at startup (start-production.sh).
# Two booting at once would run the same DDL concurrently and one would crash;
# this session-level advisory lock makes later migrators wait, then find
# nothing left to do.
MIGRATION_LOCK_KEY = 7_241_093_551


def do_run_migrations(connection: Connection) -> None:
    is_postgres = connection.dialect.name == "postgresql"
    if is_postgres:
        connection.execute(text(f"SELECT pg_advisory_lock({MIGRATION_LOCK_KEY})"))
        # A DDL statement waiting on a busy table would queue live queries
        # behind it; fail the deploy fast instead of stalling production.
        connection.execute(text("SET lock_timeout = '15s'"))
        connection.commit()  # the lock and setting are per session; start clean
    try:
        context.configure(
            connection=connection,
            target_metadata=target_metadata,
            compare_type=True,
        )
        with context.begin_transaction():
            context.run_migrations()
    finally:
        if is_postgres:
            connection.rollback()  # leave any failed transaction before unlocking
            connection.execute(text(f"SELECT pg_advisory_unlock({MIGRATION_LOCK_KEY})"))
            connection.commit()


async def run_async_migrations() -> None:
    """Run migrations using an async engine."""
    connectable = async_engine_from_config(
        config.get_section(config.config_ini_section, {}),
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
        # See app/core/database.py — defensive insurance against PgBouncer
        # transaction-mode poolers; harmless against a direct connection or
        # (what production actually uses) Supabase's session-mode pooler.
        connect_args={"statement_cache_size": 0},
    )
    async with connectable.connect() as connection:
        await connection.run_sync(do_run_migrations)
    await connectable.dispose()


def run_migrations_online() -> None:
    asyncio.run(run_async_migrations())


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
