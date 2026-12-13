"""Stored objects that no database row points to (D-23).

Accounts deleted before account erasure removed stored files, and resumes replaced before the old file
was deleted, left objects behind. Dry run by default: prints counts and sizes per bucket, never keys
(resume keys are capabilities). `--delete` removes them and needs the owner's approval of a dry run
first. Objects younger than a day are skipped (uploads in flight). Deliverables are kept: they belong
to contracts.

    docker exec rap-prod-api-1 python -m app.scripts.orphaned_objects            # dry run
    docker exec rap-prod-api-1 python -m app.scripts.orphaned_objects --delete   # after approval
"""

import argparse
import asyncio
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


async def run(delete: bool) -> list[str]:
    cutoff = datetime.now(UTC) - GRACE
    lines = []
    for bucket, refs in (await _references()).items():
        orphans = [o for o in _listing(bucket) if o["Key"] not in refs and o["LastModified"] <= cutoff]
        removed = 0
        if delete:
            for o in orphans:
                removed += bool(await get_storage().delete_file(bucket, o["Key"]))
        size = sum(o["Size"] for o in orphans) / 1e6
        lines.append(f"{bucket}: referenced={len(refs)} orphaned={len(orphans)} ({size:.1f} MB)" + (f" deleted={removed}" if delete else ""))
    return lines


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--delete", action="store_true", help="delete the orphaned objects (owner approval first)")
    for line in asyncio.run(run(parser.parse_args().delete)):
        print(line)


if __name__ == "__main__":
    main()
