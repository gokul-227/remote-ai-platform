"""Copy backup archives to an S3-compatible bucket (Backblaze B2, free plan) and keep the newest N.

  python offsite.py ensure-bucket            # creates ARCHIVE_BUCKET (private) if missing
  python offsite.py upload <archive>         # uploads <archive> and <archive>.sha256
  python offsite.py prune                    # keeps the newest ARCHIVE_KEEP (default 14) archives
  python offsite.py fetch <name> <dest-dir>  # downloads an archive and its .sha256
  python offsite.py list

Env: ARCHIVE_S3_ENDPOINT, ARCHIVE_S3_REGION, ARCHIVE_S3_ACCESS_KEY, ARCHIVE_S3_SECRET_KEY,
ARCHIVE_BUCKET, ARCHIVE_PREFIX (default "db/"), ARCHIVE_KEEP, ARCHIVE_MAX_GB (default 9).
Never prints credentials. An upload that would take the whole bucket, old versions included, over
ARCHIVE_MAX_GB fails: the free plan ends at 10 GB and nothing may cost money. The failed run alerts.
"""

import os
import sys
from pathlib import Path

import boto3
from botocore.config import Config
from botocore.exceptions import ClientError

SUFFIX = ".tar.enc"


def _client():
    return boto3.client(
        "s3",
        endpoint_url=os.environ["ARCHIVE_S3_ENDPOINT"],
        region_name=os.environ["ARCHIVE_S3_REGION"],
        aws_access_key_id=os.environ["ARCHIVE_S3_ACCESS_KEY"],
        aws_secret_access_key=os.environ["ARCHIVE_S3_SECRET_KEY"],
        config=Config(
            signature_version="s3v4",
            s3={"addressing_style": "path"},
            # Some S3-compatible services reject the newer default CRC checksum headers.
            request_checksum_calculation="when_required",
            response_checksum_validation="when_required",
        ),
    )


def _archives(s3, bucket: str, prefix: str) -> list[str]:
    keys: list[str] = []
    for page in s3.get_paginator("list_objects_v2").paginate(Bucket=bucket, Prefix=prefix):
        # Direct children only: archives under a nested prefix (pre-migrate/ inside an empty
        # ARCHIVE_PREFIX) are kept and pruned by their own run, never counted here.
        keys += [
            o["Key"]
            for o in page.get("Contents", [])
            if o["Key"].endswith(SUFFIX) and "/" not in o["Key"][len(prefix) :]
        ]
    return sorted(keys)  # names embed a UTC timestamp, so lexical order is time order


def _used_bytes(s3, bucket: str) -> int:
    """Everything that counts towards the plan: all prefixes, and versions hidden by a delete."""
    pages = s3.get_paginator("list_object_versions").paginate(Bucket=bucket)
    return sum(v["Size"] for page in pages for v in page.get("Versions", []))


def _delete(s3, bucket: str, key: str) -> None:
    """Delete every version: in a bucket with versioning a plain delete only hides the file, which still counts."""
    page = s3.list_object_versions(Bucket=bucket, Prefix=key)
    for v in page.get("Versions", []) + page.get("DeleteMarkers", []):
        if v["Key"] == key:
            s3.delete_object(Bucket=bucket, Key=key, VersionId=v["VersionId"])


def main() -> int:
    s3, bucket = _client(), os.environ["ARCHIVE_BUCKET"]
    prefix = os.environ.get("ARCHIVE_PREFIX", "db/")
    cmd = sys.argv[1]
    if cmd == "ensure-bucket":
        try:
            s3.head_bucket(Bucket=bucket)
            print(f"bucket {bucket}: exists")
        except ClientError:
            s3.create_bucket(Bucket=bucket)  # private
            print(f"bucket {bucket}: created")
    elif cmd == "upload":
        archive = Path(sys.argv[2])
        limit = float(os.environ.get("ARCHIVE_MAX_GB", "9")) * 1e9
        used = _used_bytes(s3, bucket)
        if used + archive.stat().st_size > limit:
            print(f"offsite: refused, {used / 1e9:.1f} GB used and the limit is {limit / 1e9:.0f} GB", file=sys.stderr)
            return 3
        if used > 0.8 * limit:
            print(f"offsite: warning, {used / 1e9:.1f} of {limit / 1e9:.0f} GB used", file=sys.stderr)
        for f in (archive, Path(f"{archive}.sha256")):
            s3.upload_file(str(f), bucket, prefix + f.name)
        print(f"offsite: uploaded {prefix}{archive.name}")
    elif cmd == "prune":
        keep = int(os.environ.get("ARCHIVE_KEEP", "14"))
        old = _archives(s3, bucket, prefix)[:-keep] if keep > 0 else []
        for key in old:
            _delete(s3, bucket, key)
            _delete(s3, bucket, key + ".sha256")
        print(f"offsite: pruned {len(old)}, kept newest {keep}")
    elif cmd == "fetch":
        name, dest = sys.argv[2], Path(sys.argv[3])
        dest.mkdir(parents=True, exist_ok=True)
        for n in (name, name + ".sha256"):
            s3.download_file(bucket, prefix + n, str(dest / n))
        print(f"offsite: fetched {name}")
    elif cmd == "list":
        for key in _archives(s3, bucket, prefix):
            print(key)
    else:
        print(__doc__, file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
