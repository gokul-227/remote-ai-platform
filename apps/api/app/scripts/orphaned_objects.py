"""Stored objects that no database row points to (D-23).

Accounts deleted before account erasure removed stored files, and resumes replaced before the old file
was deleted, left objects behind. Dry run by default: prints counts and sizes per bucket, never keys
(resume keys are capabilities). `--delete` removes them and needs the owner's approval of a dry run
first. Objects younger than a day are skipped (uploads in flight). Deliverables are kept: they belong
to contracts.

    docker exec rap-prod-api-1 python -m app.scripts.orphaned_objects            # dry run
    docker exec rap-prod-api-1 python -m app.scripts.orphaned_objects --delete --review REVIEW_ID  # after approval
"""

import argparse
import asyncio
import hashlib
import json
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import select

from app.core.config import settings
from app.core.database import AsyncSessionLocal
from app.core.storage import get_s3_client, get_storage, primary_bucket
from app.domains.engineers.models import EngineerProfile
from app.domains.engineers.service import _resume_object_key
from app.domains.files.models import FileNode, FileVersion

GRACE = timedelta(days=1)


def _listing(bucket: str) -> Iterator[dict[str, Any]]:
    for page in get_s3_client().get_paginator("list_objects_v2").paginate(Bucket=primary_bucket(bucket)):
        yield from page.get("Contents", [])


async def _references() -> dict[str, set[str]]:
    async with AsyncSessionLocal() as db:
        files = set((await db.scalars(select(FileNode.object_key).where(FileNode.object_key.is_not(None)))).all())
        files |= set((await db.scalars(select(FileVersion.object_key))).all())
        stored = (await db.scalars(select(EngineerProfile.resume_url).where(EngineerProfile.resume_url.is_not(None)))).all()
    return {settings.FILES_BUCKET: {k for k in files if k}, settings.MINIO_BUCKET_RESUMES: {_resume_object_key(v) for v in stored if v}}


async def run(delete: bool, review: str | None = None) -> list[str]:
    cutoff = datetime.now(UTC) - GRACE
    refs = await _references()
    candidates = {
        bucket: [o for o in _listing(bucket) if o["Key"] not in keys and o["LastModified"] <= cutoff]
        for bucket, keys in refs.items()
    }
    # Bind approval to the complete set across buckets before making any changes.
    manifest = sorted(
        (primary_bucket(bucket), o["Key"], o["Size"], o["LastModified"].isoformat(), o.get("ETag", ""))
        for bucket, objects in candidates.items()
        for o in objects
    )
    fingerprint = hashlib.sha256(json.dumps(manifest).encode()).hexdigest()
    if delete:
        if review != fingerprint:
            raise ValueError("Missing or stale review ID. Repeat the dry run and obtain approval.")
        latest = await _references()
        if any(o["Key"] in latest[b] for b, objects in candidates.items() for o in objects):
            raise ValueError("References changed. Repeat the dry run and obtain approval.")
    lines = []
    for bucket, orphans in candidates.items():
        removed = 0
        if delete:
            for o in orphans:
                removed += bool(await get_storage().delete_file(bucket, o["Key"]))
        size = sum(o["Size"] for o in orphans) / 1e6
        lines.append(f"{bucket}: referenced={len(refs[bucket])} orphaned={len(orphans)} ({size:.1f} MB)" + (f" deleted={removed}" if delete else ""))
    lines.append(f"review={fingerprint}")
    return lines


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--delete", action="store_true", help="delete the orphaned objects (owner approval first)")
    parser.add_argument("--review", help="review ID from the owner-approved dry run")
    args = parser.parse_args()
    for line in asyncio.run(run(args.delete, args.review)):
        print(line)


if __name__ == "__main__":
    main()
