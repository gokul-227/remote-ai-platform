#!/usr/bin/env bash
# Encrypted backup of the app database (public schema) and object storage.
#
# Env: SOURCE_DATABASE_URL (postgresql://... ; not the +asyncpg form), S3_ENDPOINT,
#      S3_ACCESS_KEY, S3_SECRET_KEY, S3_BUCKETS, BACKUP_PASSPHRASE, OUT_DIR, PYTHON (optional),
#      BACKUP_DB_ONLY=1 (optional: the database only, no object storage; the pre-migration
#      backup in vm/pre-migrate.sh, since migrations never change stored files)
# Output: $OUT_DIR/remote-ai-platform-<UTC time>.tar.enc and a .sha256 next to it.
# Never prints credentials. Store the archive outside the providers it backs up.
set -euo pipefail
DB_ONLY="${BACKUP_DB_ONLY:-0}"
: "${SOURCE_DATABASE_URL:?}" "${BACKUP_PASSPHRASE:?}" "${OUT_DIR:?}"
[ "$DB_ONLY" = 1 ] || : "${S3_ENDPOINT:?}" "${S3_BUCKETS:?}"
PYTHON="${PYTHON:-python3}"
HERE="$(cd "$(dirname "$0")" && pwd)"
sha() { if command -v sha256sum >/dev/null; then sha256sum "$@"; else shasum -a 256 "$@"; fi; }
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
# PostgreSQL client tools: local ones (optionally from PG_BIN), or from an official
# image with PG_IMAGE=postgres:<major>-alpine so the client matches the server's
# major version (a dump restores only into a server at least as new as pg_dump).
# With PG_IMAGE, use host.docker.internal instead of localhost in database URLs,
# or PG_DOCKER_NETWORK=<network> to reach a database container by service name.
pg() {
  if [ -n "${PG_IMAGE:-}" ]; then
    docker run --rm -i --cpu-shares 128 -e PGHOST -e PGPORT -e PGUSER -e PGPASSWORD -e PGDATABASE -e PGSSLMODE -v "$work:$work" -w "$work" --add-host=host.docker.internal:host-gateway ${PG_DOCKER_NETWORK:+--network "$PG_DOCKER_NETWORK"} "$PG_IMAGE" "$@"
  else
    "${PG_BIN:+$PG_BIN/}$1" "${@:2}"
  fi
}
server_major() { pg psql -Atc "SELECT current_setting('server_version_num')::int / 10000"; }
client_major() { pg "$1" --version | sed -E 's/.* ([0-9]+)\..*/\1/'; }
# The connection goes to the tools through the environment: command lines are visible to every process on the host.
eval "$("$PYTHON" - <<'PY'
import os, shlex
from urllib.parse import parse_qs, unquote, urlsplit

u = urlsplit(os.environ["SOURCE_DATABASE_URL"])
q = parse_qs(u.query)
values = {
    "PGHOST": u.hostname or q.get("host", [""])[0],
    "PGPORT": str(u.port or 5432),
    "PGUSER": unquote(u.username or ""),
    "PGPASSWORD": unquote(u.password or ""),
    "PGDATABASE": unquote(u.path.lstrip("/")),
    "PGSSLMODE": q.get("sslmode", ["prefer"])[0],
}
print("\n".join(f"export {k}={shlex.quote(v)}" for k, v in values.items()))
PY
)"
start=$(date +%s)

mkdir -p "$work/backup/objects" "$OUT_DIR"
# Consistency boundary (OPS-07): pg_dump reads one snapshot, and the expected
# row counts are taken from the dump itself, so data and counts describe the
# same moment. Objects are listed afterwards: an object uploaded meanwhile is an
# unreferenced extra, one deleted meanwhile is reported by restore.sh (refcheck).
dump_started_at="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
pg pg_dump --format=custom --no-owner --no-privileges --schema=public \
  --file="$work/backup/db.dump"
pg pg_restore --data-only --file=- "$work/backup/db.dump" | "$PYTHON" "$HERE/dumpcounts.py" > "$work/backup/row-counts.tsv"
objects_listed_at="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
if [ "$DB_ONLY" = 1 ]; then
  objects=0
  includes="public schema (tables, data, RLS policies), extension list; database only (no object storage)"
else
  objects="$("$PYTHON" "$HERE/objects.py" download "$work/backup/objects")"
  includes="public schema (tables, data, RLS policies), extension list; object bytes + content type/metadata"
fi
# A public-schema dump omits CREATE EXTENSION, yet indexes and defaults use them
# (pg_trgm for search). Record name and schema so restore.sh can recreate them.
pg psql -Atc \
  "SELECT e.extname || ' ' || n.nspname FROM pg_extension e JOIN pg_namespace n ON n.oid = e.extnamespace WHERE e.extname <> 'plpgsql' ORDER BY 1" \
  > "$work/backup/extensions.txt"
( cd "$work/backup" && find . -type f ! -name SHA256SUMS | sort | while read -r f; do sha "$f"; done > SHA256SUMS )
printf 'created_at=%s\ndump_started_at=%s\nobjects_listed_at=%s\ntables=%s\nobjects=%s\nsource_server_major=%s\ndump_client_major=%s\ndatabase_only=%s\nincludes=%s\nexcludes=Supabase Auth users and sessions, grants/roles, storage bucket policies, provider configuration\n' \
  "$stamp" "$dump_started_at" "$objects_listed_at" \
  "$(wc -l < "$work/backup/row-counts.tsv" | tr -d ' ')" "$objects" "$(server_major)" "$(client_major pg_dump)" \
  "$([ "$DB_ONLY" = 1 ] && echo true || echo false)" "$includes" \
  > "$work/backup/MANIFEST"

archive="$OUT_DIR/remote-ai-platform-$stamp.tar.enc"
tar -C "$work" -cf - backup | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:BACKUP_PASSPHRASE -out "$archive"
( cd "$OUT_DIR" && sha "$(basename "$archive")" > "$(basename "$archive").sha256" )
echo "backup: $archive ($(du -h "$archive" | cut -f1), $(wc -l < "$work/backup/row-counts.tsv" | tr -d ' ') tables, $objects objects) in $(( $(date +%s) - start ))s"
REPORT_TABLES="$(wc -l < "$work/backup/row-counts.tsv" | tr -d ' ')" REPORT_OBJECTS="$objects" REPORT_STARTED_AT="$dump_started_at" \
  "$PYTHON" "$HERE/report.py" backup success "$archive" || true
