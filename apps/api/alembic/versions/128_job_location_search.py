"""Index the location text of live jobs, so place pages count every job quickly.

Plain CREATE INDEX inside the migration transaction, like 081: CONCURRENTLY waits for
a second migrator queued on the advisory lock. On a large catalogue build it first by
hand with CREATE INDEX CONCURRENTLY; IF NOT EXISTS then leaves it alone.
"""

from alembic import op

revision = "128_job_location_search"
down_revision = "127_unknown_work_style"
branch_labels = None
depends_on = None


def upgrade() -> None:
    if op.get_bind().dialect.name != "postgresql":
        return
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_trgm_job_posts_live_location ON job_posts "
        "USING gin (lower(location) gin_trgm_ops) "
        "WHERE is_active AND NOT is_deleted AND expired_at IS NULL"
    )


def downgrade() -> None:
    op.execute("DROP INDEX IF EXISTS ix_trgm_job_posts_live_location")
