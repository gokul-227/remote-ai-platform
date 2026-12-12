"""Read-only all-record SEO census; run with apps/api on PYTHONPATH.

Produces aggregate counts only, never job content or credentials. Compare
eligible_distinct_ids with the parent's unique job URL count from its full crawl.
HTML rendering and exact missing-ID reconciliation remain separate checks.
"""

import asyncio
import json
from datetime import UTC, datetime

from sqlalchemy import String, case, cast, func, select, text

from app.core.database import AsyncSessionFactory
from app.domains.jobs.models import JobPost
from app.domains.jobs.repository import JobRepository


async def main():
    async with AsyncSessionFactory() as db:
        await db.execute(text("SET TRANSACTION READ ONLY"))
        repo = JobRepository(db)
        cols = {
            "eligible_rows": func.count(JobPost.id),
            "eligible_distinct_ids": func.count(func.distinct(JobPost.id)),
            "missing_posted_at": func.sum(case((JobPost.posted_at.is_(None), 1), else_=0)),
            "future_posted_at": func.sum(case((JobPost.posted_at > datetime.now(UTC), 1), else_=0)),
            "blank_descriptions": func.sum(case((func.trim(JobPost.description) == "", 1), else_=0)),
            "remote_rows": func.sum(case((JobPost.is_remote, 1), else_=0)),
            "remote_with_conflicting_workplace": func.sum(case((
                JobPost.is_remote & JobPost.workplace_type.not_in(["remote"]), 1), else_=0)),
            "onsite_without_location": func.sum(case((
                ~JobPost.is_remote & (JobPost.location.is_(None) | (func.trim(JobPost.location) == "")), 1), else_=0)),
        }
        row = (await db.execute(repo._filtered(select(*cols.values())).where(*repo._sitemap_scope()))).one()
        report = dict(zip(cols, list(row)))
        prefix = func.substr(cast(JobPost.id, String), 1, 2)
        buckets = (await db.execute(repo._filtered(select(prefix, func.count(JobPost.id)))
                                   .where(*repo._sitemap_scope()).group_by(prefix))).all()
        report["uuid_buckets"] = {key: count for key, count in buckets}
        report["bucket_total"] = sum(count for _, count in buckets)
        report["max_bucket_size"] = max((count for _, count in buckets), default=0)
        report["checked_at"] = datetime.now(UTC).isoformat()
        print(json.dumps(report, sort_keys=True))


if __name__ == "__main__":
    asyncio.run(main())
