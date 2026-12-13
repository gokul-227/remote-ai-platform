"""app.scripts.orphaned_objects: counts unreferenced stored objects, deletes them only with --delete."""

from datetime import UTC, datetime, timedelta

import pytest

from app.core.config import settings
from app.scripts import orphaned_objects

pytestmark = pytest.mark.asyncio
OLD = datetime.now(UTC) - timedelta(days=3)


async def test_counts_then_deletes_only_unreferenced_old_objects(monkeypatch):
    buckets = {
        settings.FILES_BUCKET: [
            {"Key": "kept", "Size": 10, "LastModified": OLD},
            {"Key": "orphan", "Size": 2_000_000, "LastModified": OLD},
            {"Key": "uploading", "Size": 5, "LastModified": datetime.now(UTC)},
        ],
        settings.MINIO_BUCKET_RESUMES: [{"Key": "r-old", "Size": 1, "LastModified": OLD}],
    }
    deleted: list[str] = []

    class Storage:
        async def delete_file(self, bucket: str, key: str) -> bool:
            deleted.append(key)
            return True

    async def refs():
        return {settings.FILES_BUCKET: {"kept"}, settings.MINIO_BUCKET_RESUMES: set()}

    monkeypatch.setattr(orphaned_objects, "_references", refs)
    monkeypatch.setattr(orphaned_objects, "_listing", lambda bucket: iter(buckets[bucket]))
    monkeypatch.setattr(orphaned_objects, "get_storage", lambda: Storage())

    dry = await orphaned_objects.run(delete=False)
    assert dry[0].endswith("referenced=1 orphaned=1 (2.0 MB)")
    assert deleted == []
    review = dry[-1].removeprefix("review=")
    assert "r-old" not in str(dry)
    with pytest.raises(ValueError, match="review ID"):
        await orphaned_objects.run(delete=True)
    # A different second bucket must prevent even the first deletion.
    resume = buckets[settings.MINIO_BUCKET_RESUMES][0]
    resume["Key"] = "different"
    with pytest.raises(ValueError, match="review ID"):
        await orphaned_objects.run(delete=True, review=review)
    assert deleted == []
    resume["Key"] = "r-old"
    real = await orphaned_objects.run(delete=True, review=review)
    assert sorted(deleted) == ["orphan", "r-old"]
    assert real[1].endswith("deleted=1")
