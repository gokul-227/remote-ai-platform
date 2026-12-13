"""Recompute every stored job match with the current scorer (MatchingService.score).

    python -m app.scripts.rescore_matches [--dry-run]

Stored matches are a cache of the scorer's output; run this after the scoring rules change so
recommendations, candidate lists and the feed stop showing old scores. Idempotent. Prints counts
only (no member data). With --dry-run nothing is written.
"""

import argparse
import asyncio

from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.core import database
from app.domains.matching.models import JobMatch
from app.domains.matching.service import MatchingService

BATCH = 500
FIELDS = (
    "overall_score", "skill_score", "experience_score", "role_score", "timezone_score",
    "availability_score", "compensation_score", "remote_score", "reasoning", "matching_skills",
    "missing_skills",
)


async def run(dry_run: bool) -> dict[str, int]:
    counts = {"scored": 0, "changed": 0, "recommended_before": 0, "recommended_after": 0}
    last_id = None
    async with database.AsyncSessionFactory() as db:
        while True:
            stmt = (
                select(JobMatch)
                .options(selectinload(JobMatch.engineer), selectinload(JobMatch.job))
                .order_by(JobMatch.id)
                .limit(BATCH)
            )
            if last_id is not None:
                stmt = stmt.where(JobMatch.id > last_id)
            rows = (await db.scalars(stmt)).all()
            if not rows:
                break
            for m in rows:
                last_id = m.id
                if m.engineer is None or m.job is None:
                    continue
                new = MatchingService.score(m.engineer, m.job)
                counts["scored"] += 1
                counts["recommended_before"] += m.overall_score >= 50
                counts["recommended_after"] += new["overall_score"] >= 50
                if new["overall_score"] != m.overall_score:
                    counts["changed"] += 1
                if not dry_run:
                    for f in FIELDS:
                        setattr(m, f, new[f])
            if not dry_run:
                await db.commit()
            db.expunge_all()
    return counts


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args(argv)
    counts = asyncio.run(run(args.dry_run))
    print(("dry run: " if args.dry_run else "") + " ".join(f"{k}={v}" for k, v in counts.items()))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
