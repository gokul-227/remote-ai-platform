"""Keyword facets on real PostgreSQL (F061): the newest-matches window is read once per facet
scope, inline on the full-text index, and the facet queries count within it without
repeating the keyword condition (that made PostgreSQL rescan every keyword match once per
window row). Counts stay those of the
filters with each facet's own filter left out. Skipped unless TEST_POSTGRES_URL is set."""

import os
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import delete, event
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

URL = os.environ.get("TEST_POSTGRES_URL")
pytestmark = pytest.mark.skipif(not URL, reason="TEST_POSTGRES_URL not set")


@pytest.mark.asyncio
async def test_keyword_facets_read_each_window_once_and_keep_counts():
    from app.domains.jobs.models import JobPost
    from app.domains.jobs.repository import JobRepository, _active_facets
    from app.domains.jobs.schemas import JobPostCreate
    from app.domains.jobs.service import prepare_for_storage

    engine = create_async_engine(URL)
    sessions = async_sessionmaker(engine, expire_on_commit=False)
    tag = uuid.uuid4().hex[:10]
    src = f"PGK{tag[:6]}".upper()
    now = datetime.now(UTC)
    places = ["Berlin, Germany (Hybrid)", "Remote - Worldwide", "Remote - Worldwide", "London, UK (On-site)"]
    jobs = prepare_for_storage(
        [
            JobPostCreate(
                title=f"Engineer {i}",
                description=f"Build things kw{tag}.",
                company_name=f"PgK{i}",
                location=place,
                skills=["Python"] if i % 2 else ["Go"],
                external_id=f"pgk_{tag}_{i}",
                source=src,
                posted_at=now - timedelta(hours=i + 1),
            )
            for i, place in enumerate(places)
        ]
    )
    keyword_statements: list[str] = []

    @event.listens_for(engine.sync_engine, "before_cursor_execute")
    def seen(conn, cursor, statement, params, context, many):  # noqa: ANN001, ARG001
        if "websearch_to_tsquery" in statement:
            keyword_statements.append(statement)

    try:
        async with sessions() as db:
            await JobRepository(db).bulk_upsert_external_jobs(jobs)
            await db.commit()
        filters = {"source": [src], "is_remote": None, "query": f"kw{tag}", "workplace": ["remote"]}
        async with sessions() as db:
            keyword_statements.clear()
            facets = await JobRepository(db).facets(**filters)
        # Counts leave the workplace filter out for the workplace facet only.
        assert {f["value"]: f["count"] for f in facets["workplace"]} == {
            "remote": 2, "hybrid": 1, "onsite": 1,
        }  # fmt: skip
        assert {f["value"]: f["count"] for f in facets["skills"]} == {"Python": 1, "Go": 1}
        # One window per scope (all filters; all but source; all but workplace), each read
        # once. Before: every facet query (shared scan, source, workplace, skills, benefits)
        # carried the keyword condition.
        assert sorted(_active_facets(filters)) == ["source", "workplace"]
        assert len(keyword_statements) == 3
        assert all("LIMIT" in s for s in keyword_statements)
        # The window checks the full-text condition inline (GIN index, filters on its heap
        # rows) instead of joining every keyword match back by primary key.
        assert not any("keyword_matches" in s for s in keyword_statements)
    finally:
        async with sessions() as db:
            await db.execute(delete(JobPost).where(JobPost.source == src))
            await db.commit()
        await engine.dispose()
