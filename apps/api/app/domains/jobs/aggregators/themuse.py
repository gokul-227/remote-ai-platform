"""
The Muse API Aggregator Adapter.
"""

import httpx

from app.core.config import settings
from app.domains.jobs.aggregators.base import (
    BaseAggregator,
    SourceDisabledError,
    SourceFetchError,
    parse_posted_at,
    require_list,
)
from app.domains.jobs.schemas import JobPostCreate


class TheMuseAggregator(BaseAggregator):
    source_name = "THEMUSE"

    async def fetch_jobs(self, limit: int = 100) -> list[JobPostCreate]:
        jobs: list[JobPostCreate] = []
        if settings.APP_ENV == "production" and not settings.THEMUSE_API_KEY:
            raise SourceDisabledError("The Muse requires a registered application API key in production")
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                params: dict[str, str | int] = {"page": 0}
                if settings.THEMUSE_API_KEY:
                    params["api_key"] = settings.THEMUSE_API_KEY
                response = await client.get(settings.THEMUSE_API_URL, params=params)
                if response.status_code != 200:
                    raise SourceFetchError(f"HTTP {response.status_code}")

                payload = response.json()
                raw_jobs = require_list(payload, "results")

                for item in raw_jobs[:limit]:
                    if not isinstance(item, dict) or not item.get("name"):
                        continue

                    title = self.clean_text(item.get("name", ""))
                    company_dict = item.get("company", {})
                    raw_company = (
                        company_dict.get("name", "Unknown Company")
                        if isinstance(company_dict, dict)
                        else "Unknown Company"
                    )
                    company = self.clean_text(raw_company)
                    job_id = item.get("id")
                    ext_id = f"themuse_{job_id}"
                    description = self.clean_rich_text(item.get("contents", title))

                    locations = item.get("locations", [])
                    raw_loc = (
                        locations[0].get("name")
                        if (locations and isinstance(locations[0], dict))
                        else "Remote"
                    )
                    loc_str = self.clean_text(str(raw_loc) if raw_loc is not None else "Remote")

                    skills = self.extract_skills(f"{title} {description}")

                    job = self.build(
                        title=title,
                        description=description or title,
                        company_name=company,
                        location=loc_str,
                        is_remote="flexible" in loc_str.lower() or "remote" in loc_str.lower(),
                        job_type="unspecified",
                        experience_level=None,
                        skills=skills,
                        external_id=ext_id,
                        external_url=item.get("refs", {}).get("landing_page"),
                        source=self.source_name,
                        posted_at=parse_posted_at(item.get("publication_date")),
                    )
                    if job:
                        jobs.append(job)

        except SourceFetchError:
            raise
        except Exception as e:
            raise SourceFetchError(type(e).__name__) from e
        return jobs
