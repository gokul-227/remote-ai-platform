"""
API Router for Job Post domain.
"""

import json
import uuid
from collections.abc import Awaitable, Callable
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.cache import HeavyReads, RedisCache
from app.core.config import settings
from app.core.database import AsyncSessionFactory, get_db
from app.domains.admin.repository import AdminRepository
from app.domains.auth.dependencies import get_optional_user, require_role
from app.domains.auth.models import User, UserRole
from app.domains.auth.staff_access import acts_as_admin
from app.domains.billing.hiring import require_hiring, require_job_slot
from app.domains.companies.access import resolve_company_for
from app.domains.companies.models import HIRING_ROLES, CompanyProfile
from app.domains.companies.team_log import JOB_CLOSED, JOB_POSTED, record_team_activity
from app.domains.jobs.derive import (
    BENEFITS,
    EMPLOYMENT_TYPES,
    INDUSTRIES,
    JOB_FUNCTIONS,
    LANGUAGES,
    REGIONS,
    SENIORITY_LEVELS,
    WORKPLACE_TYPES,
)
from app.domains.jobs.models import JobEmployerStat, JobPost
from app.domains.jobs.repository import POSTED_WITHIN_ALIASES, JobRepository, job_cursor
from app.domains.jobs.schemas import (
    JobAvailability,
    JobEmployer,
    JobFacets,
    JobLandingCount,
    JobLandingStats,
    JobPostCreate,
    JobPostResponse,
    JobPostUpdate,
    JobSearchQuery,
    JobSitemapEntry,
)
from app.domains.jobs.service import JobService
from app.domains.jobs.source_policy import LINK_BACK_SOURCES

router = APIRouter(prefix="/jobs", tags=["Job Posts"])


async def get_job_service(db: AsyncSession = Depends(get_db)) -> JobService:
    repo = JobRepository(db)
    return JobService(repo)


def _clean(values: list[str] | None, allowed: tuple[str, ...] | None = None) -> list[str] | None:
    out = [v.strip() for v in values or [] if v and v.strip()]
    if allowed is not None:
        bad = [v for v in out if v not in allowed]
        if bad:
            raise HTTPException(
                status_code=422, detail=f"Unknown filter value(s): {', '.join(bad)}"
            )
    return out or None


def job_search_query(
    training: bool | None = Query(None),
    query: str | None = Query(
        None,
        max_length=200,
        description='Keywords in title, company or description. "exact phrase", -exclude, OR',
    ),
    is_remote: bool | None = Query(
        None, description="true: remote jobs only. Default: every workplace (remote, hybrid, on-site)"
    ),
    workplace: list[str] | None = Query(None, description="remote | hybrid | onsite"),
    job_type: list[str] | None = Query(None, description=", ".join(EMPLOYMENT_TYPES)),
    experience_level: str | None = Query(None, description="Legacy: junior, mid, senior, lead"),
    seniority: list[str] | None = Query(None, description=", ".join(SENIORITY_LEVELS)),
    posted_within: str | None = Query(
        None,
        pattern="^(24h|3d|7d|30d|90d|day|week|month|any)$",
        description="Date posted: 24h|day, 7d|week, 30d|month, 3d, 90d, any",
    ),
    min_salary: float | None = Query(None, ge=0, allow_inf_nan=False),
    max_salary: float | None = Query(None, ge=0, allow_inf_nan=False),
    salary_currency: str | None = Query(
        None,
        pattern="^[A-Za-z]{3}$",
        description="ISO currency of min/max_salary (required with them)",
    ),
    salary_period: str | None = Query(
        None,
        pattern="^(hour|day|week|month|year)$",
        description="Period of min/max_salary (required with them)",
    ),
    has_salary: bool | None = Query(None, description="Only jobs that state a salary"),
    skills: list[str] | None = Query(None, description="Match any of these skills"),
    source: list[str] | None = Query(None, description="Job boards (REMOTEOK, DIRECT, ...)"),
    company_id: uuid.UUID | None = Query(None, description="Filter by company profile UUID"),
    company: list[str] | None = Query(None, description="Company names (any of)"),
    location: str | None = Query(
        None,
        max_length=120,
        description="Text in the posting's location (a city, e.g. Berlin); a|b matches either",
    ),
    employer: str | None = Query(
        None, max_length=200, description="Exact employer name (case-insensitive)"
    ),
    country: list[str] | None = Query(None, description="ISO 3166-1 alpha-2 codes"),
    region: list[str] | None = Query(None, description=", ".join(REGIONS)),
    industry: list[str] | None = Query(None, description=", ".join(INDUSTRIES)),
    job_function: list[str] | None = Query(None, description=", ".join(JOB_FUNCTIONS)),
    language: list[str] | None = Query(
        None, description="Posting language: " + ", ".join(LANGUAGES)
    ),
    apply: str | None = Query(None, pattern="^(platform|external)$"),
    visa_sponsorship: bool | None = Query(None),
    tz: int | None = Query(
        None, ge=-12, le=14, description="Your UTC offset: jobs whose hours overlap within 3h"
    ),
    hours: str | None = Query(
        None,
        pattern="^(europe|north-america)$",
        description="Working hours the posting names lie inside this region's hours",
    ),
    open_to: str | None = Query(
        None,
        pattern="^[A-Za-z]{2}$",
        description="ISO country: located there, in its region, or worldwide",
    ),
    verified: bool | None = Query(None, description="Only verified companies"),
    city: list[str] | None = Query(None, description="City names (any of; case-insensitive)"),
    title: list[str] | None = Query(None, description="Text in the job title (any of)"),
    near_lat: float | None = Query(
        None, ge=-90, le=90, description="Radius search centre latitude"
    ),
    near_lng: float | None = Query(
        None, ge=-180, le=180, description="Radius search centre longitude"
    ),
    radius_km: float | None = Query(
        None, gt=0, le=500, description="Radius in km (jobs with coordinates only)"
    ),
    min_salary_yearly: float | None = Query(
        None,
        ge=0,
        allow_inf_nan=False,
        description="Annualised pay at least this, in salary_currency (default USD); never converted",
    ),
    benefits: list[str] | None = Query(None, description=", ".join(BENEFITS)),
    easy_apply: bool | None = Query(None, description="Only jobs you apply to in-app"),
    few_applicants: bool | None = Query(
        None, description="Fewer than 10 applications received here"
    ),
    in_network: bool | None = Query(
        None, description="Employer has one of your connections (signed in only)"
    ),
    diverse: bool = Query(False, description="Mix employers in the first 100 offset results"),
    sort: str = Query("recent", pattern="^(recent|relevant|salary|remote_first|all)$"),
    skip: int = Query(
        0, ge=0, le=settings.JOB_LIST_MAX_SKIP, description="Offset; deeper pages use `after`"
    ),
    limit: int = Query(20, ge=1, le=100),
    after: str | None = Query(
        None,
        max_length=80,
        description="Keyset cursor (X-Next-Cursor of the previous page; sort=recent only)",
    ),
) -> JobSearchQuery:
    if (min_salary is not None or max_salary is not None) and not (
        salary_currency and salary_period
    ):
        # Amounts without units cannot be compared across hourly/yearly or
        # USD/EUR postings; refuse rather than guess (SEARCH-01).
        raise HTTPException(
            status_code=422,
            detail="min_salary/max_salary need salary_currency (e.g. USD) and salary_period (hour|day|week|month|year)",
        )
    if min_salary is not None and max_salary is not None and min_salary > max_salary:
        raise HTTPException(status_code=422, detail="min_salary is greater than max_salary")
    if (near_lat is None) != (near_lng is None) or (radius_km is not None and near_lat is None):
        raise HTTPException(status_code=422, detail="near_lat, near_lng and radius_km go together")
    if near_lat is not None and radius_km is None:
        radius_km = 25.0
    places = _clean(workplace, WORKPLACE_TYPES)
    return JobSearchQuery(
        training=training,
        query=query.strip() if query and query.strip() else None,
        # Every workplace (remote, hybrid, on-site) by default: all jobs stay visible and each one is
        # labelled (owner decision). is_remote=true or a workplace choice narrows it.
        is_remote=is_remote,
        workplace=places,
        job_type=_clean([t.lower() for t in job_type or []], EMPLOYMENT_TYPES),
        experience_level=experience_level,
        seniority=_clean(seniority, SENIORITY_LEVELS),
        posted_within=POSTED_WITHIN_ALIASES.get(posted_within, posted_within)
        if posted_within
        else None,
        min_salary=min_salary,
        max_salary=max_salary,
        salary_currency=salary_currency.upper() if salary_currency else None,
        salary_period=salary_period,
        has_salary=has_salary or None,
        skills=_clean(skills),
        source=_clean(source),
        company_id=company_id,
        company=_clean(company),
        location=location,
        employer=employer,
        country=_clean([c.upper() for c in country or []]),
        region=_clean(region, REGIONS),
        industry=_clean(industry, INDUSTRIES),
        job_function=_clean(job_function, JOB_FUNCTIONS),
        language=_clean(language, LANGUAGES),
        apply=apply,
        visa_sponsorship=visa_sponsorship,
        tz=tz,
        hours=hours,
        open_to=open_to.upper() if open_to else None,
        verified=verified or None,
        city=_clean(city),
        title=_clean(title),
        near_lat=near_lat,
        near_lng=near_lng,
        radius_km=radius_km,
        min_salary_yearly=min_salary_yearly,
        benefits=_clean(benefits, BENEFITS),
        easy_apply=easy_apply or None,
        few_applicants=few_applicants or None,
        in_network=in_network or None,
        diverse=diverse,
        sort=sort,
        skip=skip,
        limit=limit,
        after=after,
    )


def with_network_user(query: JobSearchQuery, user: User | None) -> JobSearchQuery:
    """`in_network` needs the signed-in member; the user id joins the query (and
    its cache key) only when that filter is used, so shared caches stay shared."""
    if not query.in_network:
        return query
    if user is None:
        raise HTTPException(status_code=401, detail="Sign in to filter by your network")
    return query.model_copy(update={"network_user_id": user.id})


def job_read_headers(response: Response) -> None:
    """Prevent HTTP caches from sharing auth-dependent application links."""
    response.headers["Cache-Control"] = "private, no-store"
    response.headers["Vary"] = "Authorization, Cookie"


def job_for_viewer(job: object, user: User | None) -> JobPostResponse:
    """Copy shared cache data before removing the schema's application URL.

    Descriptions remain public so job details and structured data stay accessible to search.
    """
    payload = JobPostResponse.model_validate(job)
    if user is None and payload.source not in LINK_BACK_SOURCES:
        return payload.model_copy(update={"external_url": None})
    return payload


@router.get("", response_model=list[JobPostResponse])
async def list_jobs(
    response: Response,
    search_params: JobSearchQuery = Depends(job_search_query),
    service: JobService = Depends(get_job_service),
    current_user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> list[JobPostResponse]:
    """Search & filter active jobs (every filter of `job_search_query`).

    The total number of matches is returned in the X-Total-Count header.
    """
    job_read_headers(response)
    search_params = with_network_user(search_params, current_user)
    raw_jobs, total = await service.search_jobs_cached(search_params)
    response.headers["X-Total-Count"] = str(total)
    if service.repo.is_capped(total, query=search_params.query):
        response.headers["X-Total-Count-Capped"] = "true"
    if not search_params.diverse and search_params.sort == "recent" and len(raw_jobs) == search_params.limit:
        response.headers["X-Next-Cursor"] = job_cursor(raw_jobs[-1])
    jobs = [job_for_viewer(j, current_user) for j in raw_jobs]
    return await _with_promotions(db, jobs)


async def _with_promotions(db: AsyncSession, jobs: list[JobPostResponse]) -> list[JobPostResponse]:
    """Mark paid labels (Featured, Urgent) on organic results without reordering them."""
    from app.domains.billing.placements import job_promotions

    promos = await job_promotions(db, [str(j.id) for j in jobs])
    for job in jobs:
        job.promotions = promos.get(str(job.id), [])
    return jobs


@router.get("/facets", response_model=JobFacets)
async def job_facets(
    search_params: JobSearchQuery = Depends(job_search_query),
    service: JobService = Depends(get_job_service),
    current_user: User | None = Depends(get_optional_user),
) -> JobFacets:
    """Counts per filter value for the current search. Each facet is counted
    with every other filter applied, so its own alternatives stay visible."""
    search_params = with_network_user(search_params, current_user)
    result = JobFacets.model_validate(await service.facets_cached(search_params))
    result.total_capped = service.repo.is_capped(result.total, query=search_params.query)
    return result


# Public SEO read models (landing pages, sitemaps) are the same for every visitor
# and crawlers fetch thousands of them; aggregate queries over the whole catalogue
# are shared through Redis so crawls can't exhaust the database pool.
SEO_CACHE_TTL = 1800
# Pay ranges, top skills and top employers of a page move slowly and read thousands of jobs.
LANDING_STATS_FRESH = 6 * 3600


def _landing_key(
    kind: str, query: str | None, job_type: str | None, location: str | None, employer: str | None,
    *extra: Any,
) -> str:
    # Fields can themselves contain "|" (notably country aliases). Preserve
    # their boundaries and distinguish absent filters from literal strings.
    params = json.dumps([query, job_type, location, employer, *extra], separators=(",", ":"))
    return f"landing:v9:{kind}:{params}"


class LandingExtra:
    """Filters only the visa and working-hours pages use; absent for every other page."""

    def __init__(
        self,
        visa_sponsorship: bool | None = Query(None, description="Only jobs whose ad mentions visa sponsorship"),
        hours: str | None = Query(None, pattern="^(europe|north-america)$"),
        open_to: str | None = Query(None, pattern="^[A-Za-z]{2}$"),
        remote: bool | None = Query(None, description="Only remote jobs"),
    ) -> None:
        self.filters: dict[str, Any] = {
            k: v
            for k, v in {
                "visa_sponsorship": True if visa_sponsorship else None,
                "hours": hours,
                "open_to": open_to.upper() if open_to else None,
            }.items()
            if v is not None
        }
        self.remote = True if remote else None

    def key(self) -> list[Any]:
        return [self.filters, self.remote] if self.filters or self.remote else []


_seo_cache = RedisCache("seo")
_heavy = HeavyReads(_seo_cache, fresh=SEO_CACHE_TTL)


async def _heavy_read(
    key: str,
    db: AsyncSession,
    read: Callable[[JobRepository], Awaitable[Any]],
    fresh: int | None = None,
) -> Any:
    async def renew() -> Any:
        async with AsyncSessionFactory() as own:
            return await read(JobRepository(own))

    return await _heavy.get(key, lambda: read(JobRepository(db)), renew, fresh)


@router.get("/training-groups")
async def training_groups(db: AsyncSession = Depends(get_db)) -> list[dict[str, str | int | None]]:
    groups = await _seo_cache.get_json("training-groups:v1")
    if groups is None:
        groups = await JobRepository(db).training_groups()
        await _seo_cache.set_json("training-groups:v1", groups, ttl_seconds=SEO_CACHE_TTL)
    return list(groups)


@router.get("/landing-snapshot")
async def landing_snapshot() -> dict[str, Any]:
    from app.domains.jobs.seo_snapshot import CACHE_KEY

    snapshot = await _seo_cache.get_json(CACHE_KEY)
    if snapshot is None:
        raise HTTPException(503, "Search data is temporarily unavailable")
    return dict(snapshot)


@router.get("/employer-sitemap")
async def employer_sitemap(
    min_jobs: int = Query(3, ge=1),
    skip: int = Query(0, ge=0),
    limit: int = Query(5000, ge=0, le=5000),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Slug-ordered sitemap pages. Use limit zero for the index."""
    model = JobEmployerStat
    eligible = model.job_count >= min_jobs
    total = await db.scalar(select(func.count()).select_from(model).where(eligible))
    entries = []
    if limit:
        stmt = select(model.slug, model.latest_posted_at).where(eligible).order_by(model.slug)
        entries = [dict(row) for row in (await db.execute(stmt.offset(skip).limit(limit))).mappings()]
    return {"total": total, "entries": entries}


@router.get("/sitemap-entries", response_model=list[JobSitemapEntry])
async def list_sitemap_entries(
    response: Response,
    skip: int = Query(0, ge=0),
    limit: int = Query(1000, ge=1, le=5000),
    db: AsyncSession = Depends(get_db),
) -> list[JobSitemapEntry]:
    """Newest eligible jobs after deduplication and the global sitemap cap."""
    response.headers["Cache-Control"] = "public, max-age=900"
    key = f"sitemap:v2:{skip}:{limit}"
    cached = await _seo_cache.get_json(key)
    if cached is None:
        rows = await JobRepository(db).sitemap_entries(skip=skip, limit=limit)
        cached = [{"id": str(i), "posted_at": p, "updated_at": u} for i, p, u in rows]
        await _seo_cache.set_json(key, cached, ttl_seconds=SEO_CACHE_TTL)
    return [JobSitemapEntry.model_validate(r) for r in cached]


@router.get("/sitemap-bucket", response_model=list[JobSitemapEntry])
async def sitemap_bucket(
    response: Response,
    bucket: int = Query(..., ge=0, le=255),
    db: AsyncSession = Depends(get_db),
) -> list[JobSitemapEntry]:
    """A complete, stable UUID partition, not an offset into changing inventory."""
    response.headers["Cache-Control"] = "public, max-age=900"
    key = f"sitemap-bucket:v2:{bucket}"
    cached = await _seo_cache.get_json(key)
    if cached is None:
        # Crawlers fetch the 256 files together, so one read fills them all.
        async with _heavy.slot():
            cached = await _seo_cache.get_json(key)
            if cached is None:
                for n, rows in enumerate(await JobRepository(db).sitemap_buckets()):
                    entries = [{"id": str(i), "posted_at": p, "updated_at": u} for i, p, u in rows]
                    await _seo_cache.set_json(
                        f"sitemap-bucket:v2:{n}", entries, ttl_seconds=SEO_CACHE_TTL
                    )
                    if n == bucket:
                        cached = entries
    return [JobSitemapEntry.model_validate(r) for r in cached or []]


@router.get("/landing-count", response_model=JobLandingCount)
async def landing_count(
    response: Response,
    query: str | None = Query(None, max_length=100),
    job_type: str | None = Query(None, max_length=30),
    location: str | None = Query(None, max_length=120),
    employer: str | None = Query(None, max_length=200),
    extra: LandingExtra = Depends(),
    db: AsyncSession = Depends(get_db),
) -> JobLandingCount:
    """Lightweight hub eligibility: no salary, skills or employer aggregation."""
    response.headers["Cache-Control"] = "public, max-age=1800"
    key = _landing_key("count", query, job_type, location, employer, *extra.key())
    filters: dict[str, Any] = {
        "query": query,
        "job_type": job_type,
        "location": location,
        "employer": employer,
        "is_remote": extra.remote,
        **extra.filters,
    }

    async def read(repo: JobRepository) -> dict[str, Any]:
        total = await repo.count(**filters)
        return {"total": total, "capped": repo.is_capped(total, **filters)}

    return JobLandingCount.model_validate(await _heavy_read(key, db, read))


@router.get("/landing-stats", response_model=JobLandingStats)
async def landing_stats(
    response: Response,
    query: str | None = Query(None, max_length=100),
    job_type: str | None = Query(None, max_length=30),
    location: str | None = Query(None, max_length=120),
    employer: str | None = Query(None, max_length=200),
    extra: LandingExtra = Depends(),
    db: AsyncSession = Depends(get_db),
) -> JobLandingStats:
    """Aggregates for a public landing page (remote jobs by role, skill, place or
    employer): totals, new this week, top employers and published pay. Public:
    computed only from the jobs the anonymous list shows."""
    response.headers["Cache-Control"] = "public, max-age=1800"
    key = _landing_key("stats", query, job_type, location, employer, *extra.key())

    async def read(repo: JobRepository) -> dict[str, Any]:
        place: dict[str, Any] = {
            "query": query, "job_type": job_type, "location": location, "employer": employer,
            **extra.filters,
        }
        stats: dict[str, Any] = await repo.landing_stats(**place, is_remote=extra.remote)
        remote: dict[str, Any] = {**place, "is_remote": True}
        stats["remote_total"] = await repo.count(**remote)
        stats["remote_total_capped"] = repo.is_capped(stats["remote_total"], **remote)
        return stats

    return JobLandingStats.model_validate(
        await _heavy_read(key, db, read, fresh=LANDING_STATS_FRESH)
    )


@router.get("/employers", response_model=list[JobEmployer])
async def list_employers(
    response: Response,
    min_jobs: int = Query(1, ge=1, le=1000),
    limit: int = Query(500, ge=1, le=5000),
    db: AsyncSession = Depends(get_db),
) -> list[JobEmployer]:
    """Employers with live remote jobs, most openings first (public landing pages)."""
    response.headers["Cache-Control"] = "public, max-age=1800"
    key = f"employers:{min_jobs}:{limit}"
    rows = await _seo_cache.get_json(key)
    if rows is None:
        rows = await JobRepository(db).employers(min_jobs=min_jobs, limit=limit, is_remote=True)
        await _seo_cache.set_json(key, rows, ttl_seconds=SEO_CACHE_TTL)
    return [JobEmployer.model_validate(r) for r in rows]


@router.get("/employers/{slug}", response_model=JobEmployer)
async def get_employer(
    slug: str, response: Response, db: AsyncSession = Depends(get_db)
) -> JobEmployer:
    """One employer by URL slug (`count` is its remote jobs); 404 when it has no live jobs."""
    found = await JobRepository(db).employer_by_slug(slug[:80])
    if not found:
        raise HTTPException(status_code=404, detail="Employer not found")
    response.headers["Cache-Control"] = "public, max-age=1800"
    return JobEmployer.model_validate(found)


@router.get(
    "/company",
    response_model=list[JobPostResponse],
    responses={204: {"description": "No organisation for this account and role"}},
)
async def list_company_jobs(
    current_user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    service: JobService = Depends(get_job_service),
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    allow_missing: bool = False,
) -> list[JobPostResponse] | Response:
    company = await resolve_company_for(service.repo.db, current_user, HIRING_ROLES)
    if not company and not acts_as_admin(current_user):
        if allow_missing:
            return Response(status_code=status.HTTP_204_NO_CONTENT)
        raise HTTPException(status_code=404, detail="Create your organisation profile first")
    await require_hiring(service.repo.db, current_user, company)
    if not company:
        # An admin without an organisation has posted nothing; never fall back to every job.
        return []
    # Only roles the organisation posted here: imported feed listings can carry a matched
    # company_id but are not the member's postings.
    query = (
        select(JobPost)
        .where(JobPost.company_id == company.id, JobPost.source == "DIRECT")
        .order_by(JobPost.posted_at.desc())
        .offset(skip)
        .limit(limit)
    )
    result = await service.repo.db.execute(query)
    return [JobPostResponse.model_validate(job) for job in result.scalars().all()]


@router.get("/company/{company_id}", response_model=list[JobPostResponse])
async def list_public_company_jobs(
    company_id: uuid.UUID,
    response: Response,
    service: JobService = Depends(get_job_service),
    current_user: User | None = Depends(get_optional_user),
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
) -> list[JobPostResponse]:
    """Get public job listings for a specific company profile (no auth required)."""
    job_read_headers(response)
    result = await service.repo.db.execute(
        select(JobPost)
        .where(
            JobPost.company_id == company_id,
            JobPost.is_active.is_(True),
            JobPost.expired_at.is_(None),
        )
        .order_by(JobPost.posted_at.desc())
        .offset(skip)
        .limit(limit)
    )
    return [job_for_viewer(job, current_user) for job in result.scalars().all()]


async def _owns_job(db: AsyncSession, job: JobPost, user: User | None) -> bool:
    if user is None or job.company_id is None:
        return False
    owner = await db.scalar(
        select(CompanyProfile.user_id).where(CompanyProfile.id == job.company_id)
    )
    return owner == user.id


@router.get("/{job_id}", response_model=JobPostResponse)
async def get_job_by_id(
    job_id: uuid.UUID,
    response: Response,
    service: JobService = Depends(get_job_service),
    current_user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> JobPostResponse:
    """Get single job details by UUID.

    Closed, hidden (e.g. by moderation) and removed postings are visible only
    to their organisation and admins; everyone else gets 404.
    """
    job_read_headers(response)
    job = await service.get_by_id(job_id)
    is_admin = current_user is not None and acts_as_admin(current_user)
    if job.is_deleted and not is_admin:
        raise HTTPException(status_code=404, detail="Job post not found")
    from app.domains.billing.hiring import job_paused

    hidden = not job.is_active or await job_paused(db, job)
    if hidden and not is_admin and not await _owns_job(db, job, current_user):
        raise HTTPException(status_code=404, detail="Job post not found")
    return (await _with_promotions(db, [job_for_viewer(job, current_user)]))[0]


@router.get("/{job_id}/alternatives")
async def job_alternatives(job_id: uuid.UUID, db: AsyncSession = Depends(get_db)) -> list[dict[str, str]]:
    repo = JobRepository(db)
    if await repo.availability(job_id) not in {"gone", "expired"}:
        raise HTTPException(status_code=404, detail="No closed job found")
    role, company = (await db.execute(
        select(JobPost.job_function, JobPost.company_name).where(JobPost.id == job_id)
    )).one_or_none() or (None, None)
    matches = await repo.search(limit=4, job_function=[role]) if role else []
    if not matches and company:
        matches = await repo.search(limit=4, employer=company)
    if not matches:
        matches = await repo.search(limit=4)
    return [{"id": str(j.id), "title": j.title} for j in matches if j.id != job_id][:3]


@router.get("/{job_id}/availability", response_model=JobAvailability)
async def get_job_availability(
    job_id: uuid.UUID, response: Response, db: AsyncSession = Depends(get_db)
) -> JobAvailability:
    """Whether a public job page is live, recently expired, or long gone (the web
    app answers 410 Gone for those). Reveals nothing but that state."""
    state = await JobRepository(db).availability(job_id)
    if state is None:
        raise HTTPException(status_code=404, detail="Job post not found")
    response.headers["Cache-Control"] = "public, max-age=900"
    return JobAvailability(state=state)


@router.patch("/{job_id}", response_model=JobPostResponse)
async def update_job(
    job_id: uuid.UUID,
    data: JobPostUpdate,
    current_user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    service: JobService = Depends(get_job_service),
) -> JobPostResponse:
    """Update a job post (publish/unpublish, edit fields). COMPANY can only edit its own jobs."""
    existing = await service.get_by_id(job_id)
    if not acts_as_admin(current_user):
        if existing.company_id is None:
            raise HTTPException(
                status_code=403, detail="Aggregated jobs cannot be edited by a company"
            )
        company = await resolve_company_for(service.repo.db, current_user, HIRING_ROLES)
        if not company or existing.company_id != company.id:
            raise HTTPException(status_code=403, detail="You can only edit your own company jobs")
        if data.is_active and existing.risk_status in {"HELD", "REMOVED"}:
            # RAP-F-046: only staff can publish a job held by the scam check.
            raise HTTPException(
                status_code=409,
                detail="This job is being reviewed by our team and cannot be published yet",
            )
        # Closing a job is always allowed; any other change is hiring and needs the plan.
        closing_only = data.model_dump(exclude_unset=True) == {"is_active": False}
        if not closing_only:
            await require_hiring(service.repo.db, current_user, company)
            if data.is_active and not existing.is_active:
                await require_job_slot(service.repo.db, current_user, company)
    was_active = existing.is_active
    try:
        updated = await service.update_job(job_id, data)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if was_active and not updated.is_active and updated.risk_status != "HELD":
        await record_team_activity(
            service.repo.db, updated.company_id, current_user, JOB_CLOSED, updated.title, updated.id
        )
    return JobPostResponse.model_validate(updated)


@router.post("", response_model=JobPostResponse, status_code=status.HTTP_201_CREATED)
async def create_job(
    data: JobPostCreate,
    current_user: User = Depends(require_role(UserRole.COMPANY, UserRole.ADMIN)),
    service: JobService = Depends(get_job_service),
) -> JobPostResponse:
    """Post a new job (any member with an organisation profile, or an admin)."""
    if not acts_as_admin(current_user):
        company = await resolve_company_for(service.repo.db, current_user, HIRING_ROLES)
        if not company:
            raise HTTPException(status_code=404, detail="Company profile required")
        if data.company_id and data.company_id != company.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Cannot post a job on behalf of another company",
            )
        await require_hiring(service.repo.db, current_user, company)
        await require_job_slot(service.repo.db, current_user, company)
        data = data.model_copy(
            update={
                "company_id": company.id,
                "company_name": company.name,
                "company_logo": company.logo_url,
            }
        )
    try:
        job = await service.create_job(data)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    await record_team_activity(
        service.repo.db, job.company_id, current_user, JOB_POSTED, job.title, job.id
    )
    if not acts_as_admin(current_user):
        from app.domains.analytics.service import emit_first_value

        await emit_first_value(service.repo.db, current_user.id, "job_posted", current_user.created_at)
    return JobPostResponse.model_validate(job)


@router.post("/sync", response_model=dict[str, int])
async def trigger_job_sync(
    limit_per_source: int = Query(30, ge=5, le=200),
    current_user: User = Depends(require_role(UserRole.ADMIN)),
    service: JobService = Depends(get_job_service),
    db: AsyncSession = Depends(get_db),
) -> dict[str, int]:
    """Manually trigger a sync across all public job aggregators. Admin only —
    production also runs this every 6 hours from a scheduled GitHub Actions workflow."""
    admin_repo = AdminRepository(db)
    stats = await service.sync_all_job_sources(
        limit_per_source=limit_per_source, admin_repo=admin_repo
    )
    await db.commit()
    return stats
