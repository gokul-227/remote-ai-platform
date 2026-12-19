"""Public search snapshots. Only the scheduled worker scans live jobs."""

import json
import math
import re
from collections import defaultdict
from collections.abc import Iterable
from datetime import UTC, datetime, timedelta
from pathlib import Path
from statistics import median, quantiles
from typing import Any

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.cache import RedisCache
from app.domains.jobs.derive import MAX_YEARLY_SALARY, MIN_YEARLY_SALARY
from app.domains.jobs.models import JobPost as Job
from app.domains.jobs.repository import JobRepository

CATALOGUE = json.loads(Path(__file__).with_name("seo_catalogue.json").read_text())
CACHE_KEY = "landing-snapshot:v1"
cache = RedisCache("seo")
MIN_SAMPLE = 20
PERIODS = {
    "year": "year",
    "yearly": "year",
    "annual": "year",
    "month": "month",
    "monthly": "month",
    "hour": "hour",
    "hourly": "hour",
}


def distribution(values: list[float]) -> dict[str, Any]:
    low, mid, high = quantiles(values, n=4, method="inclusive")
    return {"count": len(values), "p25": low, "median": mid, "p75": high}


def salary_groups(rows: Iterable[Any]) -> list[dict[str, Any]]:
    groups: dict[tuple[str, str], list[tuple[float, str, str]]] = defaultdict(list)
    for lo, hi, currency, period, level, company in rows:
        unit = PERIODS.get((period or "").strip().lower())
        code = (currency or "").strip().upper()
        if not unit or not re.fullmatch("[A-Z]{3}", code):
            continue
        bounds = [x for x in (lo, hi) if x is not None]
        if (
            not bounds
            or not all(math.isfinite(x) and x > 0 for x in bounds)
            or bounds[0] > bounds[-1]
        ):
            continue
        if unit == "year" and any(x < MIN_YEARLY_SALARY or x > MAX_YEARLY_SALARY for x in bounds):
            continue
        groups[code, unit].append(
            (median(bounds), (level or "").strip().lower(), (company or "").strip())
        )
    result = []
    for (code, unit), samples in sorted(groups.items()):
        if len(samples) < MIN_SAMPLE:
            continue
        levels: dict[str, list[float]] = defaultdict(list)
        employers: dict[str, list[float]] = defaultdict(list)
        for value, level, company in samples:
            if level:
                levels[level].append(value)
            if company:
                employers[company].append(value)
        ranked: list[dict[str, Any]] = [
            {"name": k, "count": len(v), "median": median(v)}
            for k, v in employers.items()
            if len(v) >= MIN_SAMPLE
        ]
        ranked.sort(key=lambda e: (-float(e["median"]), str(e["name"])))
        result.append(
            dict(
                currency=code,
                period=unit,
                **distribution([s[0] for s in samples]),
                levels=[
                    dict(name=k, **distribution(v))
                    for k, v in sorted(levels.items())
                    if len(v) >= MIN_SAMPLE
                ],
                employers=ranked[:5],
            )
        )
    return sorted(result, key=lambda g: -g["count"])


async def refresh(db: AsyncSession) -> None:
    now = datetime.now(UTC)
    repo = JobRepository(db)
    topics = CATALOGUE["topics"]
    places = {slug: match.split("|") for slug, match in CATALOGUE["places"].items()}
    counts: dict[str, int] = {}
    salaries = {}
    jobs = {}
    # One grouped scan per topic instead of repeating full text search for every place.
    for slug, filters in [("", {}), *topics.items()]:
        path = "/remote-jobs" + ("/" + slug if slug else "")
        totals = dict.fromkeys(places, 0)
        location = func.lower(Job.location)
        stmt = repo._filtered(
            select(location, func.count()).group_by(location), is_remote=True, **filters
        )
        total = 0
        for row in await db.execute(stmt):
            loc, n = row[0], row[1]
            total += n
            if loc:
                for place, aliases in places.items():
                    if any(alias in loc for alias in aliases):
                        totals[place] += n
        counts.update({f"{path}/in/{p}": n for p, n in totals.items()})
        if slug:
            counts[path] = total
        if slug in CATALOGUE["roles"]:
            for skill in CATALOGUE["skills"]:
                query = filters["query"] + " " + topics[skill]["query"]
                count = repo._filtered(
                    select(func.count()).select_from(Job), is_remote=True, query=query
                )
                counts[f"{path}/{skill}"] = int(await db.scalar(count) or 0)
            pay = select(
                Job.salary_min,
                Job.salary_max,
                Job.currency,
                Job.salary_period,
                func.coalesce(Job.seniority, Job.experience_level),
                Job.company_name,
                Job.id,
                Job.title,
            ).where(
                Job.posted_at.between(now - timedelta(days=90), now),
                or_(Job.salary_min.is_not(None), Job.salary_max.is_not(None)),
            )
            listed = repo._filtered(pay, is_remote=True, **filters).order_by(
                Job.posted_at.desc(), Job.id
            )
            rows = (await db.execute(listed)).all()
            salaries[slug] = salary_groups(row[:6] for row in rows)
            jobs[slug] = [
                {"id": str(row[6]), "title": row[7], "company": row[5]} for row in rows[:3]
            ]
            del rows
        await db.rollback()  # release the read transaction between topics
    await cache.set_json(
        CACHE_KEY,
        {"updated": now.date().isoformat(), "counts": counts, "salaries": salaries, "jobs": jobs},
        ttl_seconds=86400,
    )
