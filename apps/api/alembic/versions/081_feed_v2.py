"""Feed v2: external content at volume, moderation, followed topics, display names.

Revision ID: 081_feed_v2
Revises: 080_billing_followups

- news_items: attribution (feed_label, feed_home), author_name, image_url,
  score, rank_at (trending order; existing rows get published_at), hidden_at /
  hidden_reason (staff hide), report_count; index (rank_at, id) and, on
  PostgreSQL, a GIN index on tags for followed-topic matching.
- New tables news_feeds, news_blocks, news_reports, feed_topic_follows, all
  with row level security (DATA-03).
- posts: index (visibility, created_at) for the public stream.
- NEWS_DEVTO / NEWS_HN: cron and per-run limit move to the new defaults only
  where staff never changed them.
- users.full_name: only placeholder names ("" or "Member") are filled, from
  the email local part ("jane.doe@x" -> "Jane Doe"); real names are never
  touched. The worker later replaces these with the WorkOS profile name where
  WorkOS has one (auth.backfill_display_names).

Non-destructive: new nullable/defaulted columns and new tables only. No
CONCURRENTLY.
"""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "081_feed_v2"
down_revision = "080_billing_followups"
branch_labels = None
depends_on = None

UUID = postgresql.UUID(as_uuid=True)
NEW_TABLES = ("news_feeds", "news_blocks", "news_reports", "feed_topic_follows")


def _now() -> sa.TextClause:
    return sa.text("now()")


def upgrade() -> None:
    from app.domains.auth.models import name_from_email

    pg = op.get_bind().dialect.name == "postgresql"
    with op.batch_alter_table("news_items") as b:
        b.add_column(sa.Column("feed_label", sa.String(200), nullable=True))
        b.add_column(sa.Column("feed_home", sa.String(2048), nullable=True))
        b.add_column(sa.Column("author_name", sa.String(200), nullable=True))
        b.add_column(sa.Column("image_url", sa.String(2048), nullable=True))
        b.add_column(sa.Column("score", sa.Integer(), nullable=False, server_default="0"))
        b.add_column(sa.Column("rank_at", sa.DateTime(timezone=True), nullable=True))
        b.add_column(sa.Column("hidden_at", sa.DateTime(timezone=True), nullable=True))
        b.add_column(sa.Column("hidden_reason", sa.String(300), nullable=True))
        b.add_column(sa.Column("report_count", sa.Integer(), nullable=False, server_default="0"))
    op.execute("UPDATE news_items SET rank_at = published_at WHERE rank_at IS NULL")
    with op.batch_alter_table("news_items") as b:
        b.alter_column("rank_at", nullable=False)
    op.create_index("ix_news_items_rank", "news_items", ["rank_at", "id"])
    if pg:
        op.execute("CREATE INDEX IF NOT EXISTS ix_news_items_tags ON news_items USING gin (tags)")
    op.create_index("ix_posts_visibility_created", "posts", ["visibility", "created_at"])

    op.create_table(
        "news_feeds",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("url", sa.String(2048), nullable=False),
        sa.Column("url_hash", sa.String(64), nullable=False, unique=True),
        sa.Column("label", sa.String(200), nullable=False),
        sa.Column("homepage", sa.String(2048), nullable=True),
        sa.Column("category", sa.String(40), nullable=False, server_default="tech"),
        sa.Column("origin", sa.String(20), nullable=False, server_default="seed"),
        sa.Column("company_name", sa.String(255), nullable=True),
        sa.Column("enabled", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("interval_minutes", sa.Integer(), nullable=False, server_default="120"),
        sa.Column("next_fetch_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_fetched_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_new_items", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("etag", sa.String(255), nullable=True),
        sa.Column("last_modified", sa.String(64), nullable=True),
        sa.Column("consecutive_failures", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("last_error", sa.String(300), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=_now(), nullable=False),
    )
    op.create_index("ix_news_feeds_next_fetch_at", "news_feeds", ["next_fetch_at"])
    op.create_table(
        "news_blocks",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("domain", sa.String(255), nullable=False, unique=True),
        sa.Column("reason", sa.String(300), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=_now(), nullable=False),
    )
    op.create_table(
        "news_reports",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("item_id", UUID, sa.ForeignKey("news_items.id", ondelete="CASCADE"), nullable=False),
        sa.Column("reporter_id", UUID, sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("reason", sa.String(300), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=_now(), nullable=False),
        sa.UniqueConstraint("item_id", "reporter_id", name="uq_news_report"),
    )
    op.create_index("ix_news_reports_item_id", "news_reports", ["item_id"])
    op.create_index("ix_news_reports_reporter_id", "news_reports", ["reporter_id"])
    op.create_table(
        "feed_topic_follows",
        sa.Column("user_id", UUID, sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("topic", sa.String(40), primary_key=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=_now(), nullable=False),
    )
    if pg:
        for table in NEW_TABLES:
            op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")

    # New source defaults, only where the row still has the old default.
    op.execute(
        "UPDATE job_sources SET cron = '15 */2 * * *', max_per_run = 2000 "
        "WHERE name = 'NEWS_DEVTO' AND cron = '40 */6 * * *' AND max_per_run = 50"
    )
    op.execute(
        "UPDATE job_sources SET cron = '5 * * * *', max_per_run = 400 "
        "WHERE name = 'NEWS_HN' AND cron = '40 */6 * * *' AND max_per_run = 50"
    )

    # Display names: fill placeholders only.
    bind = op.get_bind()
    users = sa.table("users", sa.column("id", UUID), sa.column("email", sa.String), sa.column("full_name", sa.String))
    rows = bind.execute(
        sa.select(users.c.id, users.c.email).where(
            sa.or_(users.c.full_name.is_(None), sa.func.trim(users.c.full_name).in_(["", "Member", "member"]))
        )
    ).all()
    for uid, email in rows:
        name = name_from_email(email or "")
        if name:
            bind.execute(
                users.update()
                .where(users.c.id == uid, sa.func.trim(users.c.full_name).in_(["", "Member", "member"]))
                .values(full_name=name)
            )


def downgrade() -> None:
    for table in reversed(NEW_TABLES):
        op.drop_table(table)
    op.drop_index("ix_posts_visibility_created", table_name="posts")
    if op.get_bind().dialect.name == "postgresql":
        op.execute("DROP INDEX IF EXISTS ix_news_items_tags")
    op.drop_index("ix_news_items_rank", table_name="news_items")
    with op.batch_alter_table("news_items") as b:
        for col in (
            "report_count", "hidden_reason", "hidden_at", "rank_at", "score",
            "image_url", "author_name", "feed_home", "feed_label",
        ):
            b.drop_column(col)
