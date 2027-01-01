"""
Service layer for Job Post domain & Aggregator coordination.
"""

import hashlib
import json
import time
import uuid
from collections.abc import Sequence
from datetime import UTC, datetime, timedelta
from typing import Any

from app.agents.job_enricher import JobEnricherAgent
from app.agents.llm_client import AIProviderError
from app.core.config import settings
from app.core.exceptions import NotFoundError
from app.core.logging import get_logger
from app.domains.admin.repository import AdminRepository
from app.domains.jobs import list_cache
from app.domains.jobs.aggregators.arbeitnow import ArbeitnowAggregator
from app.domains.jobs.aggregators.base import (
    SourceDisabledError,
    SourceFetchError,
    canonical_url,
    dedup_key,
)
from app.domains.jobs.aggregators.board_lists import BOARD_SOURCES
from app.domains.jobs.aggregators.government import GOVERNMENT_AGGREGATORS
from app.domains.jobs.aggregators.more_ats import ATS_AGGREGATORS
from app.domains.jobs.aggregators.open_data import OPEN_DATA_AGGREGATORS
from app.domains.jobs.aggregators.public_boards import (
    AdzunaAggregator,
    AshbyAggregator,
    GemAggregator,
    GreenhouseAggregator,
    HackerNewsAggregator,
    HimalayasAggregator,
    JobicyAggregator,
    JoobleAggregator,
    LeverAggregator,
    LeverEUAggregator,
    SmartRecruitersAggregator,
    WeWorkRemotelyAggregator,
    WorkableAggregator,
    WorkingNomadsAggregator,
)
from app.domains.jobs.aggregators.remote_feeds import REMOTE_FEED_AGGREGATORS
from app.domains.jobs.aggregators.remoteok import RemoteOKAggregator
from app.domains.jobs.aggregators.remotive import RemotiveAggregator
from app.domains.jobs.aggregators.themuse import TheMuseAggregator
from app.domains.jobs.aggregators.usajobs import USAJobsAggregator
from app.domains.jobs.derive import derive_for_create
from app.domains.jobs.models import JobPost
from app.domains.jobs.repository import JobRepository
from app.domains.jobs.schemas import (
    PAGING,
    JobPostCreate,
    JobPostResponse,
    JobPostUpdate,
    JobSearchQuery,
)
from app.domains.jobs.source_policy import SEARCH_SYNDICATION_BLOCKED_SOURCES
from app.domains.marketplace.models import AIReport
from app.services.search.indexing import notify_new_jobs, notify_removed_jobs

logger = get_logger("jobs.service")

# Single-filter searches whose facets Celery precomputes (top values of each).
POPULAR_FACETS = ("seniority", "country", "region", "industry", "job_function", "job_type")


def facets_key(query: JobSearchQuery) -> str:
    """Canonical key of a search's filters (paging and sort do not change counts)."""
    canonical = json.dumps(query.model_dump(mode="json", exclude=PAGING), sort_keys=True)
    return "facets:" + hashlib.sha256(canonical.encode()).hexdigest()

# The configured job sources. Ingestion health reports every one of these, so a
# source that never succeeds or stops logging cannot disappear from view (OBS-01).
AGGREGATORS = (
    RemoteOKAggregator,
    ArbeitnowAggregator,
    RemotiveAggregator,
    TheMuseAggregator,
    USAJobsAggregator,
    JobicyAggregator,
    HimalayasAggregator,
    WorkingNomadsAggregator,
    HackerNewsAggregator,
    GreenhouseAggregator,
    LeverAggregator,
    LeverEUAggregator,
    GemAggregator,
    AshbyAggregator,
    SmartRecruitersAggregator,
    WorkableAggregator,
    WeWorkRemotelyAggregator,
    AdzunaAggregator,
    JoobleAggregator,
    *ATS_AGGREGATORS,
    *GOVERNMENT_AGGREGATORS,
    *REMOTE_FEED_AGGREGATORS,
    *OPEN_DATA_AGGREGATORS,
)


def prepare_for_storage(jobs: list[JobPostCreate]) -> list[JobPostCreate]:
    """What every imported job looks like on disk, whatever the source: description
    capped at JOB_DESCRIPTION_MAX_CHARS, canonical apply URL, search-filter fields
    derived (derive.py: structured source values first, then conservative text rules), no inline (data:)
    logos, a cross-source dedup key, and nothing posted before the retention window
    (it would be deleted by the next retention run anyway). Duplicates within the
    batch (same dedup key) keep the first."""
    cutoff = datetime.now(UTC) - timedelta(days=settings.JOB_RETENTION_DAYS)
    cap = settings.JOB_DESCRIPTION_MAX_CHARS
    out: list[JobPostCreate] = []
    seen: set[str] = set()
    for job in jobs:
        if job.posted_at is not None and job.posted_at < cutoff:
            continue
        description = job.description
        if len(description) > cap:
            description = description[: cap - 1].rstrip() + "…"
        logo = job.company_logo
        if logo and (len(logo) > 1000 or not logo.startswith(("http://", "https://"))):
            logo = None
        key = dedup_key(job.title, job.company_name, job.location)
        if key in seen:
            continue
        seen.add(key)
        derived = derive_for_create(job.model_copy(update={"description": description}))
        out.append(
            job.model_copy(
                update={
                    **derived,
                    "description": description,
                    "company_logo": logo,
                    "external_url": canonical_url(job.external_url) or job.external_url,
                    "dedup_key": key,
                }
            )
        )
    return out


class JobService:
    def __init__(self, repo: JobRepository):
        self.repo = repo
        self.aggregators = [cls() for cls in AGGREGATORS]
        self.next_cursors: dict[str, dict] = {}

    async def get_by_id(self, job_id: uuid.UUID) -> JobPost:
        job = await self.repo.get_by_id(job_id)
        if not job:
            raise NotFoundError("Job post not found")
        return job

    async def get_by_slug(self, slug: str) -> JobPost:
        job = await self.repo.get_by_slug(slug)
        if not job:
            raise NotFoundError("Job post not found")
        return job

    async def create_job(self, data: JobPostCreate, *, enrich: bool = True) -> JobPost:
        """Create a job. `enrich=False` (bulk posting, RAP-F-059) skips the AI analysis: one AI call
        per row of a large file would spend the free tier; the job is valid without it."""
        if not data.company_name:
            raise ValueError("company_name is required to create a job post")
        data = data.model_copy(update=derive_for_create(data))
        job = await self.repo.create(data)
        if not enrich:
            from app.domains.jobs.scam import screen_jobs

            await screen_jobs(self.repo.db, [job])
            await self.repo.db.flush()
            await self.repo.db.refresh(job)
            return job
        try:
            analysis = await JobEnricherAgent().enrich_job(job.title, job.description)
            job.ai_analysis = {
                "status": "completed",
                "improved_description": analysis.get("summary", job.description),
                "required_skills": analysis.get("skills", []),
                "technology_stack": analysis.get("tech_stack", []),
                "difficulty_level": analysis.get("experience_level") or job.experience_level,
                "estimated_timeline": analysis.get("estimated_timeline"),
                "milestones": analysis.get("milestones", []),
                "tasks": analysis.get("tasks", []),
            }
            self.repo.db.add(
                AIReport(job_id=job.id, report_type="job_analysis", payload=job.ai_analysis)
            )
        except AIProviderError as exc:
            # Never fail job creation just because AI enrichment is down (the job post itself
            # is already valid and stored) -- but never fake the analysis either: record an
            # honest "unavailable" status rather than writing placeholder skills/experience
            # data that would look like a real AI extraction.
            logger.warning(
                "Job AI enrichment failed; job created without AI analysis",
                job_id=str(job.id),
                error=str(exc),
            )
            job.ai_analysis = {
                "status": "unavailable",
                "error": "AI enrichment temporarily unavailable; please retry analysis later.",
            }
        from app.domains.jobs.scam import screen_jobs

        await screen_jobs(self.repo.db, [job])  # RAP-F-046: a high score holds it for review
        await self.repo.db.flush()
        await self.repo.db.refresh(job)
        return job

    async def update_job(self, job_id: uuid.UUID, data: JobPostUpdate) -> JobPost:
        job = await self.repo.update(job_id, data)
        if not job:
            raise NotFoundError("Job post not found")
        changed = data.model_dump(exclude_unset=True).keys()
        if changed & {"title", "description", "external_url", "salary_min", "salary_max"}:
            from app.domains.jobs.scam import screen_jobs

            if await screen_jobs(self.repo.db, [job]):
                await self.repo.db.refresh(job)
        return job

    async def search_jobs(self, query: JobSearchQuery) -> Sequence[JobPost]:
        return await self.repo.search(
            **query.filters(), skip=query.skip, limit=query.limit, sort=query.sort, after=query.after, diverse=query.diverse
        )

    async def search_jobs_cached(self, query: JobSearchQuery) -> tuple[list[dict], int]:
        """One page of matching jobs plus the total number of matches."""
        key = json.dumps(query.model_dump(mode="json"), sort_keys=True)

        async def compute() -> list[Any]:
            jobs = await self.search_jobs(query)
            stored = await self._stored_facets(query)
            total = int(stored["total"]) if stored else await self.repo.count(**query.filters())
            return [[JobPostResponse.model_validate(job).model_dump(mode="json") for job in jobs], total]

        jobs_json, total = await list_cache.cached(key, compute, shared_ttl=settings.JOB_LIST_CACHE_SECONDS)
        return jobs_json, int(total)

    async def facets_cached(self, query: JobSearchQuery) -> dict:
        """Facet counts for the filters: the in-process/Redis cache, then the
        Celery-precomputed table for common searches, then a live count."""
        async def compute() -> dict:
            return await self._stored_facets(query) or await self.compute_facets(query)

        result = await list_cache.cached(facets_key(query), compute, shared_ttl=settings.JOB_FACETS_CACHE_SECONDS)
        return dict(result)

    async def compute_facets(self, query: JobSearchQuery) -> dict:
        return {
            "total": await self.repo.count(**query.filters()),
            "facets": await self.repo.facets(**query.filters()),
        }

    async def _stored_facets(self, query: JobSearchQuery) -> dict | None:
        if not self.repo._pg():
            return None
        max_age = timedelta(minutes=settings.JOB_STATS_REFRESH_MINUTES * 3)
        return await self.repo.stored_stat(facets_key(query), max_age)

    async def refresh_catalogue_stats(self) -> dict[str, int]:
        """Precompute facets/totals for the default search and the most common
        single-filter searches, and rebuild the employer read model. Run by Celery
        every JOB_STATS_REFRESH_MINUTES; each search is one or two scans."""
        default = JobSearchQuery(is_remote=True)
        computed = 0
        base = await self.compute_facets(default)
        await self.repo.store_stat(facets_key(default), base)
        computed += 1
        queries: list[JobSearchQuery] = [
            JobSearchQuery(workplace=[w["value"]], is_remote=None) for w in base["facets"].get("workplace", [])
        ]
        for facet in POPULAR_FACETS:
            for entry in base["facets"].get(facet, [])[: settings.JOB_STATS_TOP_VALUES]:
                queries.append(JobSearchQuery.model_validate({"is_remote": True, facet: [entry["value"]]}))
        for q in queries:
            await self.repo.store_stat(facets_key(q), await self.compute_facets(q))
            computed += 1
        employers = await self.repo.refresh_employer_stats()
        return {"searches": computed, "employers": employers}

    async def retire_stopped_sources(self) -> int:
        """Nightly only, never after an import: one failed or empty run must not expire a source's jobs."""
        retired = 0
        for source in await self.repo.stopped_sources(settings.JOB_UNSEEN_EXPIRY_DAYS):
            expired = await self.repo.expire_unseen_jobs(source)
            retired += expired
            logger.info(f"{source}: stopped answering, expired its last {expired} jobs")
        await self.repo.db.commit()
        return retired

    async def maintain_catalogue(self) -> dict[str, int]:
        """Retention after imports: drop imported jobs older than JOB_RETENTION_DAYS (hide
        them if someone applied), then trim to the database size budget."""
        removed, hidden = await self.repo.purge_old_imported_jobs(settings.JOB_RETENTION_DAYS)
        removed += await self.repo.trim_to_size_budget(settings.DATABASE_SIZE_BUDGET_MB)
        await self.repo.db.commit()
        if removed or hidden:
            logger.info(
                f"Retention: removed {removed} old imported jobs, hid {hidden} with applications"
            )
        return {"retention_removed": removed, "retention_hidden": hidden}

    async def _after_import(self, aggregator: Any, fetched_jobs: list[JobPostCreate]) -> None:
        """Board discovery from this run's postings and dead-board bookkeeping.
        Never fails the import."""
        from app.domains.jobs import board_discovery
        from app.domains.jobs.aggregators.ats_links import extract_boards

        try:
            found = set(getattr(aggregator, "discovered", ()))
            for job in fetched_jobs:
                found |= extract_boards(job.external_url)
            if found:
                added = await board_discovery.record_candidates(
                    self.repo.db, found, f"link:{aggregator.source_name}"
                )
                if added:
                    logger.info(f"{aggregator.source_name}: {added} new candidate boards")
            if getattr(aggregator, "boards", None) is not None and getattr(aggregator, "board_outcomes", None):
                retired = await board_discovery.record_import_outcomes(
                    self.repo.db, aggregator.source_name, aggregator.board_outcomes
                )
                if retired:
                    logger.info(f"{aggregator.source_name}: retired {retired} boards (404)")
        except Exception as exc:
            await self.repo.db.rollback()
            logger.warning(f"Board discovery after import failed: {type(exc).__name__}")

    async def sync_all_job_sources(
        self,
        limit_per_source: int = 50,
        admin_repo: AdminRepository | None = None,
        source_name: str | None = None,
        run_maintenance: bool = True,
        raise_on_failure: bool = False,
        cursors: dict[str, dict] | None = None,
    ) -> dict[str, int]:
        """
        Runs job aggregation across every configured source, saving/upserting jobs to DB.
        If `admin_repo` is given, records a per-source ApiSyncLog entry (fetched/inserted/
        updated/status/duration) so the admin status page reflects every sync run.
        If `source_name` is given, only that source is synced (case-insensitive match
        against each aggregator's `source_name`); an unknown name is a no-op.
        """
        logger.info(f"Starting job aggregation sync across {len(self.aggregators)} sources...")
        stats: dict[str, int] = {}
        # Checkpoint cursors produced by incremental sources in this sync (saved by
        # the caller only after the run succeeds).
        self.next_cursors = {}
        new_job_ids: list[uuid.UUID] = []
        failed_sources: list[str] = []

        aggregators = self.aggregators
        if source_name is not None:
            aggregators = [
                a for a in self.aggregators if a.source_name.lower() == source_name.lower()
            ]

        for aggregator in aggregators:
            started = time.monotonic()
            try:
                aggregator.cursor = dict((cursors or {}).get(aggregator.source_name) or {})
                aggregator.next_cursor = None
                if hasattr(aggregator, "reset_run"):
                    aggregator.reset_run(time.monotonic() + settings.JOB_IMPORT_FETCH_BUDGET_SECONDS)
                if aggregator.source_name in BOARD_SOURCES:
                    from app.domains.jobs.board_validation import active_boards

                    aggregator.boards = await active_boards(self.repo.db, aggregator.source_name)
                fetched_jobs = await aggregator.fetch_jobs(limit=limit_per_source)
                if aggregator.next_cursor is not None:
                    self.next_cursors[aggregator.source_name] = aggregator.next_cursor
                to_save = prepare_for_storage(fetched_jobs)
                duplicates = 0
                if settings.JOB_DEDUP_ACROSS_SOURCES and to_save:
                    dupes: set[str] = set()
                    for start in range(0, len(to_save), 1000):
                        dupes |= await self.repo.duplicates_elsewhere(to_save[start : start + 1000])
                    duplicates = len(dupes)
                    to_save = [j for j in to_save if j.external_id not in dupes]
                inserted = updated = 0
                source_new_ids: list[uuid.UUID] = []
                skipped = 0
                bind = self.repo.db.bind
                bulk = bind is not None and bind.dialect.name == "postgresql"
                # PostgreSQL: 500 jobs per statement instead of a round trip per job.
                step = 500 if bulk else max(1, len(to_save))
                for start in range(0, len(to_save), step):
                    batch = to_save[start : start + step]
                    if bulk:
                        try:
                            async with self.repo.db.begin_nested():
                                ids, n_updated = await self.repo.bulk_upsert_external_jobs(batch)
                            source_new_ids.extend(ids)
                            inserted += len(ids)
                            updated += n_updated
                            continue
                        except Exception as exc:  # a bad row: fall back to one by one
                            logger.warning(
                                f"{aggregator.source_name} batch failed ({type(exc).__name__}); saving one by one"
                            )
                    for job_data in batch:
                        # One bad posting (e.g. a field the database rejects) is skipped,
                        # never allowed to roll back the whole source.
                        try:
                            async with self.repo.db.begin_nested():
                                saved, created = await self.repo.upsert_external_job(job_data)
                        except Exception as exc:
                            skipped += 1
                            if skipped <= 3:
                                logger.warning(
                                    f"Skipped one {aggregator.source_name} job: {type(exc).__name__}",
                                    external_id=job_data.external_id,
                                )
                            continue
                        if created:
                            source_new_ids.append(saved.id)
                        inserted += int(created)
                        updated += int(not created)
                # Only after a successful, non-empty fetch: an outage or a feed that
                # suddenly answers with nothing must not expire a whole source (ING-01).
                expired = (
                    await self.repo.expire_unseen_jobs(aggregator.source_name)
                    if fetched_jobs and not skipped
                    else 0
                )
                sweep_started = getattr(aggregator, "sweep_started", None)
                removed_ids = getattr(aggregator, "removed_ids", None)
                if fetched_jobs and not skipped and sweep_started is not None:
                    # A complete sweep: rows it saw have last_seen_at refreshed to
                    # within JOB_LAST_SEEN_REFRESH_HOURS of its start; older are gone.
                    expired += await self.repo.expire_unseen_jobs(
                        aggregator.source_name,
                        cutoff=sweep_started
                        - timedelta(hours=settings.JOB_LAST_SEEN_REFRESH_HOURS + 1),
                    )
                if removed_ids:
                    expired += await self.repo.expire_external_ids(
                        aggregator.source_name, removed_ids
                    )
                await self.repo.db.commit()
                await self._after_import(aggregator, fetched_jobs)
                # RAP-F-046: score new jobs; a high score hides the job until staff review it.
                try:
                    from app.domains.jobs.scam import screen_job_ids

                    held = await screen_job_ids(self.repo.db, source_new_ids)
                except Exception as exc:  # screening must never break an import
                    await self.repo.db.rollback()
                    held = set()
                    logger.warning(
                        f"Scam screening failed for {aggregator.source_name}: {type(exc).__name__}"
                    )
                if held:
                    logger.info(f"{aggregator.source_name}: {len(held)} new job(s) held for review")
                    source_new_ids = [i for i in source_new_ids if i not in held]
                if aggregator.source_name not in SEARCH_SYNDICATION_BLOCKED_SOURCES:
                    new_job_ids.extend(source_new_ids)
                stats[aggregator.source_name] = inserted + updated
                if expired:
                    logger.info(f"Expired {expired} {aggregator.source_name} jobs no longer listed")
                if not fetched_jobs:
                    logger.warning(
                        f"{aggregator.source_name} answered with no jobs; expiry skipped"
                    )
                logger.info(
                    f"Aggregated {aggregator.source_name}: {inserted} new, {updated} updated, "
                    f"{duplicates} duplicates of other sources, "
                    f"{len(fetched_jobs) - len(to_save) - duplicates} older than retention or invalid"
                )
                # A partial save must not look healthy or expire unseen rows.
                status = "FAILED" if skipped else "SUCCESS"
                notes = []
                if skipped:
                    notes.append(f"{skipped} job(s) could not be saved")
                # A page that failed after retries, with earlier pages kept and the
                # checkpoint saved: the next run resumes there (not a failure).
                partial = getattr(aggregator, "partial_error", None)
                if partial:
                    notes.append(f"partial run: {partial}")
                invalid = int(getattr(aggregator, "invalid_records", 0) or 0)
                if invalid:
                    fields = getattr(aggregator, "invalid_fields", {}) or {}
                    top = ", ".join(
                        f"{k}={v}" for k, v in sorted(fields.items(), key=lambda kv: -kv[1])[:5]
                    )
                    notes.append(f"{invalid} invalid record(s) skipped ({top})")
                    logger.warning(f"{aggregator.source_name}: {notes[-1]}")
                error = "; ".join(notes)[:1000] or None
            except SourceDisabledError as e:
                logger.info(f"{aggregator.source_name} not configured, skipped: {e}")
                stats[aggregator.source_name] = 0
                inserted = updated = 0
                fetched_jobs = []
                status, error = "DISABLED", str(e)
            except Exception as e:
                await self.repo.db.rollback()
                # SourceFetchError messages are already a redacted category; for
                # anything else keep only the class name (no bodies, no DSNs).
                error = str(e) if isinstance(e, SourceFetchError) else type(e).__name__
                logger.error(f"Error aggregating jobs from {aggregator.source_name}: {error}")
                stats[aggregator.source_name] = 0
                inserted = updated = 0
                fetched_jobs = []
                status = "FAILED"
            if status == "FAILED":
                failed_sources.append(aggregator.source_name)
            if admin_repo:
                await admin_repo.log_sync(
                    source=aggregator.source_name,
                    jobs_fetched=len(fetched_jobs),
                    jobs_inserted=inserted,
                    jobs_updated=updated,
                    status=status,
                    error_message=error,
                    duration_ms=int((time.monotonic() - started) * 1000),
                )
                # Per source, so a later source's rollback cannot drop this record.
                await admin_repo.db.commit()

        if run_maintenance:
            await self.maintain_catalogue()
        # Newest posting first, and only pages Google may index: the shared daily
        # Indexing API budget goes to the freshest indexable listings.
        try:
            announce = await self.repo.indexable_newest_first(new_job_ids)
        except Exception as exc:  # never let ordering break an import
            logger.warning(f"Could not order new jobs for indexing: {type(exc).__name__}")
            announce = list(reversed(new_job_ids))
        sent = await notify_new_jobs(announce)
        if any(sent.values()):
            logger.info(f"Search engines notified: {sent}")
        # Expired syndicated pages: ask Google to drop them (shares the daily budget).
        fresh = set(new_job_ids)
        gone = [i for i in getattr(self.repo, "expired_job_ids", []) if i not in fresh]
        self.repo.expired_job_ids = []
        if gone:
            try:
                gone = await self.repo.syndicated(gone)  # noindex pages were never in Google
            except Exception as exc:
                logger.warning(f"Could not filter expired jobs: {type(exc).__name__}")
        if gone:
            removed = await notify_removed_jobs(gone)
            if any(removed.values()):
                logger.info(f"Search engines told of expired jobs: {removed}")
        if raise_on_failure and failed_sources:
            raise SourceFetchError(f"Job source sync failed: {', '.join(failed_sources)}")
        return stats
