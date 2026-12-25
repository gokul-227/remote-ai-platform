#!/usr/bin/env bash
# Encrypted database backup right before migrations (RAP-F-007). infra/docker/deploy.sh runs it
# (as root through sudo, like the nightly backup) before `alembic upgrade head`; if it fails the
# deploy stops before any migration runs. Also usable by hand: pre-migrate.sh <label>.
#
# Database only (migrations never change stored files): ops/backup/backup.sh with BACKUP_DB_ONLY=1,
# with the same passphrase and encryption as the nightly backup, then the archive is copied to
# Oracle Object Storage under PRE_MIGRATE_PREFIX (default "pre-migrate/", apart from the nightly
# archives) and the newest PRE_MIGRATE_KEEP (default 10) are kept there. Prints the backup id and
# checksum, never credentials.
#
# Env file (root-only, chmod 600): /opt/rap/backup.env, see backup.env.example.
set -euo pipefail
ENV_FILE="${RAP_BACKUP_ENV:-/opt/rap/backup.env}"
# shellcheck disable=SC1090
set -a; . "$ENV_FILE"; set +a
REPO="${RAP_REPO:-/opt/rap/repo}"
label="${1:-manual}"
export BACKUP_DB_ONLY=1
export OUT_DIR="${OUT_DIR:-/var/backups/rap}/pre-migrate"
export ARCHIVE_PREFIX="${PRE_MIGRATE_PREFIX:-pre-migrate/}"
export ARCHIVE_KEEP="${PRE_MIGRATE_KEEP:-10}"
mkdir -p "$OUT_DIR"

"$PYTHON" "$REPO/ops/backup/vm/offsite.py" ensure-bucket >/dev/null
"$REPO/ops/backup/backup.sh"
archive="$(ls -1 "$OUT_DIR"/remote-ai-platform-*.tar.enc | sort | tail -1)"
"$PYTHON" "$REPO/ops/backup/vm/offsite.py" upload "$archive"
"$PYTHON" "$REPO/ops/backup/vm/offsite.py" prune
echo "pre-migrate backup id: ${ARCHIVE_PREFIX}$(basename "$archive") sha256 $(cut -d' ' -f1 < "$archive.sha256") (before $label)"
# Local copies: the newest two only (the bucket is the record).
ls -1 "$OUT_DIR"/remote-ai-platform-*.tar.enc | sort | head -n -2 | while read -r f; do
  rm -f "$f" "$f.sha256"
done
