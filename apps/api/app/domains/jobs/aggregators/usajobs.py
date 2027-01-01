"""
USAJOBS (US federal government) Search API.

Terms: developer.usajobs.gov — free key (USAJOBS_AUTH_KEY) sent as
``Authorization-Key``; ``User-Agent`` must be the email address the key was
requested with (USAJOBS_USER_AGENT). Data is public US-government information.
Every open announcement is read (not only remote ones): up to USAJOBS_MAX_PAGES
pages of 500 per run, with retries on 429/5xx and transient errors; a failed page
keeps the pages already read.
"""

from typing import Any

import httpx

from app.core.config import settings
from app.domains.jobs.aggregators.base import (
    BaseAggregator,
    SourceDisabledError,
    SourceFetchError,
    parse_posted_at,
    request_with_retry,
    require_list,
)
from app.domains.jobs.schemas import JobPostCreate

PAGE_SIZE = 500
# USAJOBS RateIntervalCode -> our salary_period.
_PERIODS = {"PA": "year", "PH": "hour", "PM": "month", "BW": None, "WC": None, "PD": "day"}


class USAJobsAggregator(BaseAggregator):
    source_name = "USAJOBS"

    async def fetch_jobs(self, limit: int = 100) -> list[JobPostCreate]:
        if not settings.USAJOBS_AUTH_KEY:
            raise SourceDisabledError("USAJOBS_AUTH_KEY not configured")
        headers = {
            "Host": "data.usajobs.gov",
            "User-Agent": settings.USAJOBS_USER_AGENT,
            "Authorization-Key": settings.USAJOBS_AUTH_KEY,
        }
        jobs: list[JobPostCreate] = []
        async with httpx.AsyncClient(timeout=30.0, headers=headers) as client:
            page, pages = 1, 1
            while page <= min(pages, settings.USAJOBS_MAX_PAGES) and len(jobs) < limit:
                if self.out_of_time():
                    break
                try:
                    response = await request_with_retry(
                        client,
                        "GET",
                        settings.USAJOBS_API_URL,
                        params={"ResultsPerPage": PAGE_SIZE, "Page": page, "SortField": "opendate"},
                    )
                    if response.status_code != 200:
                        raise SourceFetchError(f"HTTP {response.status_code}")
                    payload = response.json()
                    result = payload.get("SearchResult") if isinstance(payload, dict) else None
                    raw_items = require_list(result, "SearchResultItems")
                except Exception as exc:
                    self.page_failed(exc, len(jobs))
                    break
                try:
                    pages = int(((result or {}).get("UserArea") or {}).get("NumberOfPages") or 1)
                except (TypeError, ValueError):
                    pages = 1
                for wrapper in raw_items:
                    job = self.safe_parse(self._from, wrapper)
                    if job:
                        jobs.append(job)
                if len(raw_items) < PAGE_SIZE:
                    break
                page += 1
        return jobs[:limit]

    def _from(self, wrapper: dict[str, Any]) -> JobPostCreate | None:
        item = wrapper.get("MatchedObjectDescriptor") or {}
        if not item or not item.get("PositionTitle"):
            return None
        title = self.clean_text(item.get("PositionTitle", ""))
        company = self.clean_text(item.get("OrganizationName") or "US Federal Government")
        details = (item.get("UserArea") or {}).get("Details") or {}
        description = self.clean_rich_text(details.get("JobSummary") or title) or title
        flag = details.get("RemoteIndicator", item.get("RemoteIndicator"))
        remote = flag if isinstance(flag, bool) else None
        location = self.clean_text(item.get("PositionLocationDisplay")) or "United States"
        pay = (item.get("PositionRemuneration") or [{}])[0] or {}
        period = _PERIODS.get(str(pay.get("RateIntervalCode") or ""))
        low = _num(pay.get("MinimumRange")) if period else None
        high = _num(pay.get("MaximumRange")) if period else None
        schedule = ((item.get("PositionSchedule") or [{}])[0] or {}).get("Name")
        return self.build(
            title=title,
            description=description,
            company_name=company[:255],
            location=location[:255],
            is_remote=remote,
            workplace_type="remote" if remote else None,
            job_type=self.normalize_job_type(schedule),
            skills=self.extract_skills(f"{title} {description}"),
            external_id=f"usajobs_{item.get('PositionID') or item.get('PositionURI')}"[:255],
            external_url=item.get("PositionURI"),
            source=self.source_name,
            salary_min=low,
            salary_max=high,
            salary_period=period if (low or high) else None,
            currency="USD",
            country_code="US",
            posted_at=parse_posted_at(item.get("PublicationStartDate")),
        )


def _num(value: object) -> float | None:
    try:
        n = float(str(value))
    except (TypeError, ValueError):
        return None
    return n if n > 0 else None
