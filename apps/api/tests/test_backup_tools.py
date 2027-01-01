"""OPS-06/07: ops/backup must never write outside the backup folder, and its
expected row counts must come from the dump's own snapshot.

The full restore drill (disposable PostgreSQL + MinIO, concurrent writes,
identity/emptiness/confirmation refusals) is recorded in the private
evidence index; these are the parts that run in CI."""

import importlib.util
import subprocess
import sys
from pathlib import Path

import pytest

_parents = Path(__file__).resolve().parents
BACKUP = (_parents[3] if len(_parents) > 3 else _parents[-1]) / "ops" / "backup"
# The API-only Docker test image has no ops/ folder; CI's full checkout does.
pytestmark = pytest.mark.skipif(not BACKUP.is_dir(), reason="ops/backup not in this build context")


def _load(name: str):
    spec = importlib.util.spec_from_file_location(f"backup_{name}", BACKUP / f"{name}.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


@pytest.mark.parametrize(
    "key",
    [
        "/etc/passwd",
        "../outside",
        "a/../../outside",
        "a/./b",
        "a//b",
        "",
        "a\\..\\b",
        "a/\x00b",
        "a/\nb",
        "..",
    ],
)
def test_unsafe_object_keys_are_refused(tmp_path, key):
    objects = _load("objects")
    with pytest.raises(objects.UnsafeKey):
        objects.safe_target(tmp_path, "bucket", key)


@pytest.mark.parametrize("bucket", ["..", "", "a/b\\c"])
def test_unsafe_bucket_names_are_refused(tmp_path, bucket):
    objects = _load("objects")
    with pytest.raises(objects.UnsafeKey):
        objects.safe_target(tmp_path, bucket, "k")


def test_symlinked_escape_is_refused(tmp_path):
    objects = _load("objects")
    outside = tmp_path / "outside"
    outside.mkdir()
    root = tmp_path / "root"
    (root / "bucket").mkdir(parents=True)
    (root / "bucket" / "link").symlink_to(outside)
    with pytest.raises(objects.UnsafeKey):
        objects.safe_target(root, "bucket", "link/file")


def test_ordinary_keys_stay_inside(tmp_path):
    objects = _load("objects")
    target = objects.safe_target(tmp_path, "resumes", "user-1/cv v2.pdf")
    assert target == (tmp_path / "resumes" / "user-1" / "cv v2.pdf").resolve()


def test_dump_counts_read_copy_blocks():
    dump = "\n".join(
        [
            "SET x = 1;",
            "COPY public.users (id, full_name) FROM stdin;",
            "1\tMulti\\nline",
            "2\tTwo",
            "\\.",
            'COPY public."Odd ""Name""" (id) FROM stdin;',
            "1",
            "\\.",
            "COPY public.empty_table (id) FROM stdin;",
            "\\.",
            "",
        ]
    )
    out = subprocess.run(
        [sys.executable, str(BACKUP / "dumpcounts.py")], input=dump, capture_output=True, text=True, check=True
    ).stdout
    assert out.splitlines() == ['Odd "Name"\t1', "empty_table\t0", "users\t2"]


class _Bucket:
    """S3 client stand-in with versions: {key: [(version id, size)]}."""

    def __init__(self, versions):
        self.versions, self.uploaded = versions, []

    def _page(self, prefix=""):
        return {"Versions": [{"Key": k, "VersionId": v, "Size": s} for k, vs in self.versions.items()
                             if k.startswith(prefix) for v, s in vs]}

    def get_paginator(self, name):
        bucket = self

        class Pages:
            def paginate(self, Bucket, Prefix=""):  # noqa: N803 - boto3 names
                page = bucket._page(Prefix)
                return [page | {"Contents": [{"Key": k} for k in bucket.versions if k.startswith(Prefix)]}]

        return Pages()

    def list_object_versions(self, Bucket, Prefix):  # noqa: N803
        return self._page(Prefix)

    def delete_object(self, Bucket, Key, VersionId):  # noqa: N803
        self.versions[Key] = [v for v in self.versions[Key] if v[0] != VersionId]
        if not self.versions[Key]:
            del self.versions[Key]

    def upload_file(self, path, bucket, key):
        self.uploaded.append(key)


def _offsite(monkeypatch, s3, *argv):
    monkeypatch.syspath_prepend(str(BACKUP / "vm"))
    offsite = _load("vm/offsite")
    monkeypatch.setattr(offsite, "_client", lambda: s3)
    monkeypatch.setenv("ARCHIVE_BUCKET", "b")
    monkeypatch.setenv("ARCHIVE_PREFIX", "db/")
    monkeypatch.setenv("ARCHIVE_KEEP", "1")
    monkeypatch.setattr(sys, "argv", ["offsite.py", *argv])
    return offsite.main()


def test_offsite_upload_stops_before_the_free_plan_ends(tmp_path, monkeypatch):
    archive = tmp_path / "new.tar.enc"
    archive.write_bytes(b"x" * 10)
    Path(f"{archive}.sha256").write_text("sum")
    full = _Bucket({"photos/a": [("1", 5_000_000_000), ("2", 4_000_000_000)]})
    assert _offsite(monkeypatch, full, "upload", str(archive)) == 3
    assert full.uploaded == []
    roomy = _Bucket({"photos/a": [("1", 5_000_000_000)]})
    assert _offsite(monkeypatch, roomy, "upload", str(archive)) == 0
    assert roomy.uploaded == ["db/new.tar.enc", "db/new.tar.enc.sha256"]


def test_offsite_prune_removes_every_version_of_old_archives_only(monkeypatch):
    s3 = _Bucket({
        "db/1.tar.enc": [("a", 1), ("b", 1)], "db/1.tar.enc.sha256": [("c", 1)],
        "db/2.tar.enc": [("d", 1)], "other/1.tar.enc": [("e", 1)],
    })
    assert _offsite(monkeypatch, s3, "prune") == 0
    assert sorted(s3.versions) == ["db/2.tar.enc", "other/1.tar.enc"]
