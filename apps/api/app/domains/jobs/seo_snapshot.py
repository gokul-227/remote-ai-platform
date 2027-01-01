"""Public search snapshots. Only the scheduled worker scans live jobs."""

import re
from collections import defaultdict
from collections.abc import Iterable
from datetime import UTC, datetime, timedelta
from statistics import median, quantiles
from typing import Any

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.cache import RedisCache
from app.domains.jobs.landing_places import CATALOGUE, PLACES, place_pattern
from app.domains.jobs.models import JobPost as Job
from app.domains.jobs.public_pay import MIN_PUBLIC_PAY_SAMPLE, quote
from app.domains.jobs.repository import JobRepository
from app.domains.jobs.work_hours import PAIRS, VISA_PATH, pair_path

CACHE_KEY = "landing-snapshot:v2"
cache = RedisCache("seo")
MIN_SAMPLE = 20


def distribution(values: list[float]) -> dict[str, Any]:
    low, mid, high = quantiles(values, n=4, method="inclusive")
    return {"count": len(values), "p25": low, "median": mid, "p75": high}


def salary_groups(rows: Iterable[Any], minimum: int = MIN_SAMPLE, *, explorer: bool = False) -> list[dict[str, Any]]:
    groups: dict[tuple[str, str], list[tuple[float, str, str]]] = defaultdict(list)
    for lo, hi, currency, period, level, company in rows:
        sample = quote(lo, hi, currency, period)
        if not sample:
            continue
        code, unit, midpoint = sample
        if unit == "project" or (not explorer and unit not in {"year", "month", "hour"}):
            continue
        groups[code, unit].append((midpoint, (level or "").strip().lower(), (company or "").strip()))
    result = []
    for (code, unit), samples in sorted(groups.items()):
        if len(samples) < minimum:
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


def explorer_groups(
    role: str, rows: Iterable[Any], places: dict[str, list[str]]
) -> dict[str, list[dict[str, Any]]]:
    """Reuse the role scan. Each posting contributes once per matching place."""
    samples: dict[str, list[Any]] = defaultdict(list)
    patterns = {key: re.compile(place_pattern(aliases)) for key, aliases in places.items()}
    for row in rows:
        samples[role].append(row[:6])
        for place, pattern in patterns.items():
            if pattern.search(row[8] or ""):
                samples[f"{role}/{place}"].append(row[:6])
    return {
        key: [{k: g[k] for k in ("currency", "period", "count", "median")} for g in groups]
        for key, values in samples.items()
        if (groups := salary_groups(values, minimum=MIN_PUBLIC_PAY_SAMPLE, explorer=True))
    }


async def refresh(db: AsyncSession) -> None:
    now = datetime.now(UTC)
    repo = JobRepository(db)
    topics = CATALOGUE["topics"]
    place_patterns = {key: re.compile(place_pattern(names)) for key, names in PLACES.items()}
    counts: dict[str, int] = {}
    salaries = {}
    explorer = {}
    jobs = {}
    # One grouped scan per topic instead of repeating full text search for every place.
    for slug, filters in [("", {}), *topics.items()]:
        path = "/remote-jobs" + ("/" + slug if slug else "")
        totals = dict.fromkeys(PLACES, 0)
        location = func.lower(Job.location)
        stmt = repo._filtered(
            select(location, func.count()).group_by(location), is_remote=True, **filters
        )
        total = 0
        for row in await db.execute(stmt):
            loc, n = row[0], row[1]
            total += n
            if loc:
                for place, pattern in place_patterns.items():
                    if pattern.search(loc):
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
                location,
            ).where(
                Job.posted_at.between(now - timedelta(days=90), now),
                or_(Job.salary_min.is_not(None), Job.salary_max.is_not(None)),
            )
            listed = repo._filtered(pay, is_remote=True, **filters).order_by(
                Job.posted_at.desc(), Job.id
            )
            rows = (await db.execute(listed)).all()
            salaries[slug] = salary_groups(row[:6] for row in rows)
            explorer.update(explorer_groups(slug, rows, PLACES))
            jobs[slug] = [
                {"id": str(row[6]), "title": row[7], "company": row[5]} for row in rows[:3]
            ]
            del rows
        await db.rollback()  # release the read transaction between topics
    # Visa and working-hours pages: one count each, remote jobs only.
    special: list[tuple[str, dict[str, Any]]] = [(VISA_PATH, {"visa_sponsorship": True})]
    special += [(pair_path(h, slug), {"hours": h, "open_to": code}) for h, code, slug in PAIRS]
    for path, filters in special:
        count = repo._filtered(select(func.count()).select_from(Job), is_remote=True, **filters)
        counts[path] = int(await db.scalar(count) or 0)
    await db.rollback()
    await cache.set_json(
        CACHE_KEY,
        {"updated": now.date().isoformat(), "counts": counts, "salaries": salaries, "jobs": jobs, "explorer": explorer},
        ttl_seconds=86400,
    )
