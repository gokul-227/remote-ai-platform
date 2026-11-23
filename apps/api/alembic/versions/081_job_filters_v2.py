"""Job search filters v2: city/coordinates, yearly pay, benefits, applicants.

Additive only (no table rewrite, no new tables):
- job_posts gets nullable city, latitude, longitude, salary_min_yearly,
  salary_max_yearly, benefits (jsonb), derived_fields (jsonb) and
  applicant_count INTEGER NOT NULL DEFAULT 0 (a constant default is a catalog-only
  change on PostgreSQL 11+). Values for existing rows come from the batched
  `jobs.backfill_filters` task (DERIVE_VERSION 2), never from this migration;
  applicant_count is filled here from job_applications, which only touches jobs
  that have applications (posted jobs, not the imported catalogue).

Indexes (PostgreSQL; plain CREATE INDEX inside the migration transaction, like
074, so the migration lock stays held): all partial over live rows with the 070
predicate; every new column starts NULL, so the partial "IS NOT NULL" indexes are
built over an empty set and fill as rows are backfilled. The company filter
reuses 075's (lower(company_name), posted_at, id) index; title uses 060's trigram
index.

Revision ID: 081_job_filters_v2
Revises: 080_billing_followups
"""

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

from alembic import op

revision = "081_job_filters_v2"
down_revision = "080_billing_followups"
branch_labels = None
depends_on = None

LIVE = "is_active AND NOT is_deleted AND expired_at IS NULL"
RECENT = "posted_at DESC, id DESC"

COLUMNS = (
    sa.Column("city", sa.String(80), nullable=True),
    sa.Column("latitude", sa.Float(), nullable=True),
    sa.Column("longitude", sa.Float(), nullable=True),
    sa.Column("salary_min_yearly", sa.Float(), nullable=True),
    sa.Column("salary_max_yearly", sa.Float(), nullable=True),
    sa.Column("benefits", sa.JSON().with_variant(JSONB, "postgresql"), nullable=True),
    sa.Column("derived_fields", sa.JSON().with_variant(JSONB, "postgresql"), nullable=True),
    sa.Column("applicant_count", sa.Integer(), nullable=False, server_default="0"),
)

INDEXES = {
    # Effective workplace (results and facets share it; repository.WORKPLACE_EXPR).
    "ix_job_posts_live_workplace_eff": (
        "((coalesce(workplace_type, CASE WHEN is_remote THEN 'remote' END)), "
        f"{RECENT}) WHERE {LIVE}"
    ),
    # city filter: lower(city) IN (...), newest first.
    "ix_job_posts_live_city": f"(lower(city), {RECENT}) WHERE {LIVE} AND city IS NOT NULL",
    # radius search: bounding box on coordinates, then exact distance.
    "ix_job_posts_live_geo": f"(latitude, longitude) WHERE {LIVE} AND latitude IS NOT NULL",
    # yearly pay in a currency: currency = X AND salary_max_yearly >= N.
    "ix_job_posts_live_pay_year": (
        f"(currency, salary_max_yearly DESC) WHERE {LIVE} AND salary_max_yearly IS NOT NULL"
    ),
    "ix_job_posts_live_benefits": f"USING gin (benefits) WHERE {LIVE} AND benefits IS NOT NULL",
    # easy apply (internal applications) is a small slice: its own recency index.
    "ix_job_posts_live_easy_apply": f"({RECENT}) WHERE {LIVE} AND source = 'DIRECT'",
}


def upgrade() -> None:
    for column in COLUMNS:
        op.add_column("job_posts", column.copy())
    op.execute(
        "UPDATE job_posts SET applicant_count = a.n FROM "
        "(SELECT job_id, count(*) AS n FROM job_applications GROUP BY job_id) a "
        "WHERE job_posts.id = a.job_id"
    )
    if op.get_bind().dialect.name != "postgresql":
        return
    for name, body in INDEXES.items():
        op.execute(f"CREATE INDEX IF NOT EXISTS {name} ON job_posts {body}")


def downgrade() -> None:
    if op.get_bind().dialect.name == "postgresql":
        for name in INDEXES:
            op.execute(f"DROP INDEX IF EXISTS {name}")
    for column in reversed(COLUMNS):
        op.drop_column("job_posts", column.name)
