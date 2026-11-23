"""
Remotive API Aggregator Adapter.
"""

import httpx

from app.core.config import settings
from app.domains.jobs.aggregators.base import (
    BaseAggregator,
    SourceFetchError,
    parse_posted_at,
    require_list,
)
from app.domains.jobs.schemas import JobPostCreate


class RemotiveAggregator(BaseAggregator):
    source_name = "REMOTIVE"

    async def fetch_jobs(self, limit: int = 100) -> list[JobPostCreate]:
        jobs: list[JobPostCreate] = []
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                url = settings.REMOTIVE_API_URL
                response = await client.get(url)
                if response.status_code != 200:
                    raise SourceFetchError(f"HTTP {response.status_code}")

                payload = response.json()
                raw_jobs = require_list(payload, "jobs")

                for item in raw_jobs[:limit]:
                    if not isinstance(item, dict) or not item.get("title"):
                        continue

                    title = self.clean_text(item.get("title", ""))
                    company = self.clean_text(item.get("company_name", "Unknown Company"))
                    job_id = item.get("id")
                    ext_id = f"remotive_{job_id}"
                    description = self.clean_rich_text(item.get("description", title))
                    tags = item.get("tags", [])
                    skills = self.extract_skills(f"{title} {' '.join(tags)} {description}")

                    job = self.build(
                        title=title,
                        description=description or title,
                        company_name=company,
                        company_logo=item.get("company_logo"),
                        location=self.clean_text(
                            item.get("candidate_required_location") or "Worldwide Remote"
                        ),
                        is_remote=True,
                        job_type=self.normalize_job_type(item.get("job_type")),
                        experience_level=None,
                        skills=skills,
                        external_id=ext_id,
                        external_url=item.get("url"),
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
