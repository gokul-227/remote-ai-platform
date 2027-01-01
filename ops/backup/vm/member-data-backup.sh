#!/usr/bin/env bash
# Hourly encrypted snapshot of what people entered, for all products on the VM. It closes the gap
# between two nightly backups: at most about one hour of member data can be lost instead of a day.
#
# Remote AI Platform: every table except the data of SKIP_DATA (imported jobs, news and values
#   computed from them; they are imported or computed again), plus the job and news rows that
#   member data points to and every job posted by an employer here.
# AI Software Modernizer and Meet Date Party: the whole databases.
# Stored files (CVs, archives, photos) stay in the nightly backup.
#
# Settings: /opt/rap/backup.env (root-only), as for rap-backup.sh. Never prints credentials.
# Restore: ops/backup/README.md, "Member data of the last hour". Test: RESTORE_TEST=1 restores the
# new snapshot into a throwaway container and compares the row counts.
set -euo pipefail
ENV_FILE="${RAP_BACKUP_ENV:-/opt/rap/backup.env}"
set -a
# shellcheck disable=SC1090  # root-only env file chosen at runtime
. "$ENV_FILE"
set +a
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="${MEMBER_OUT_DIR:-/var/backups/member-data}"
export ARCHIVE_PREFIX="${MEMBER_ARCHIVE_PREFIX:-member-data/}" ARCHIVE_KEEP="${MEMBER_ARCHIVE_KEEP:-30}"
KEEP_LOCAL="${MEMBER_LOCAL_KEEP:-6}"
SKIP_DATA="job_posts news_items job_employer_stats job_matches api_sync_logs"
RAP_DB="${RAP_DB_CONTAINER:-rap-prod-postgres-1}"
: "${BACKUP_PASSPHRASE:?}" "${PYTHON:?}" "${ARCHIVE_BUCKET:?}"
umask 077
work="$(mktemp -d)"; drill=""
cleanup() {
  rc=$?
  rm -rf "$work"
  [ -z "$drill" ] || docker rm -fv "$drill" >/dev/null 2>&1 || true
  [ "$rc" -eq 0 ] || alert "hourly member-data backup failed (exit $rc)"
}
alert() { # the same channel as the other server alerts
  local app="${RAP_ENV:-/opt/rap/.env}" notify="${NOTIFY:-${RAP_REPO:-/opt/rap/repo}/infra/ops/slack-notify.sh}"
  [ -r "$app" ] && [ -r "$notify" ] || return 0
  SLACK_BOT_TOKEN="$(sed -n 's/^SLACK_BOT_TOKEN=//p' "$app" | tr -d '"')" \
  SLACK_CHANNEL="$(sed -n 's/^SLACK_CHANNEL_ALERTS_CRITICAL=//p' "$app" | tr -d '"')" \
    bash "$notify" ":warning: [$(hostname -s)] $1" >/dev/null 2>&1 || true
}
trap cleanup EXIT
mkdir -p "$OUT" "$work/b"
start=$(date +%s); stamp="$(date -u +%Y%m%dT%H%M%SZ)"

rap() { docker exec -i "$RAP_DB" sh -c 'exec psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -qAt "$@"' sh "$@"; }

skip=(); for t in $SKIP_DATA; do skip+=("--exclude-table-data=public.$t"); done
docker exec "$RAP_DB" sh -c 'exec pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc --no-owner --no-privileges --schema=public "$@"' sh "${skip[@]}" </dev/null > "$work/b/rap.dump"
rap -c "SELECT e.extname || ' ' || n.nspname FROM pg_extension e JOIN pg_namespace n ON n.oid = e.extnamespace WHERE e.extname <> 'plpgsql' ORDER BY 1" </dev/null > "$work/b/rap-extensions.txt"

# Rows of the skipped tables that kept rows point to (read from the foreign keys, so a new table is
# covered by itself), and the jobs employers posted here.
quoted="'$(echo "$SKIP_DATA" | sed "s/ /','/g")'"
for t in job_posts news_items; do
  refs="$(rap -c "SELECT string_agg(format('SELECT %I FROM %s WHERE %I IS NOT NULL', a.attname, c.conrelid::regclass, a.attname), ' UNION ')
    FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
    WHERE c.contype = 'f' AND c.confrelid = 'public.$t'::regclass AND c.conrelid::regclass::text NOT IN ($quoted)" </dev/null)"
  [ "$t" != job_posts ] || refs="${refs:+$refs UNION }SELECT id FROM job_posts WHERE source = 'DIRECT'"
  cols="$(rap -c "SELECT string_agg(quote_ident(attname), ',' ORDER BY attnum) FROM pg_attribute WHERE attrelid = 'public.$t'::regclass AND attnum > 0 AND NOT attisdropped AND attgenerated = ''" </dev/null)"
  printf '%s' "$cols" > "$work/b/rap-$t.columns"
  : > "$work/b/rap-$t.copy"
  [ -z "$refs" ] || rap -c "COPY (SELECT $cols FROM $t WHERE id IN ($refs)) TO STDOUT" </dev/null > "$work/b/rap-$t.copy"
done

# With privileges: this app signs in as its own limited user, so the grants must come back too.
docker exec acf-postgres pg_dump -U acf_owner -d acf -Fc --no-owner </dev/null > "$work/b/acf.dump"
for db in mdp dating; do
  docker exec "${MDP_DB_CONTAINER:-mdp-db-1}" pg_dump -U postgres -d "$db" -Fc --no-owner --no-privileges </dev/null > "$work/b/$db.dump"
done
for d in rap acf mdp dating; do
  n="$(docker exec -i "$RAP_DB" pg_restore --list < "$work/b/$d.dump" | grep -c 'TABLE DATA' || true)"
  [ "${n:-0}" -gt 0 ] || { echo "member data: $d dump has no table data" >&2; exit 1; }
done
# What a new server needs besides the data: settings, secrets, compose files, timers, firewall. The
# archive is encrypted, and the code comes from the repositories (docs/operations/server-rebuild.md).
( cd "${CONFIG_ROOT:-/}" && shopt -s nullglob && tar --ignore-failed-read -cf "$work/b/server-config.tar" \
    opt/rap/{.env,backup.env,github-watch.env,ops} opt/rap/state/{current,previous} \
    opt/mdp/{.env,db.env,tunnel.env,tag.env,backup.env,docker-compose.yml,deploy-from-ci.sh} \
    home/opc/acf/{public.env,secrets.env,deployed.sha} home/opc/.ssh/authorized_keys \
    usr/local/lib/{acf-backup,member-data,restore-drill} usr/local/sbin/*.sh \
    etc/systemd/system/{rap,acf,member,restore,log-retention,uptrack}*.{service,timer} \
    etc/firewalld etc/fail2ban etc/ssh/sshd_config.d etc/dnf/automatic.conf 2>/dev/null ) || true
for f in opt/rap/.env opt/mdp/.env opt/mdp/docker-compose.yml home/opc/acf/secrets.env; do
  tar -tf "$work/b/server-config.tar" "$f" >/dev/null 2>&1 || { echo "server config: $f is missing" >&2; exit 1; }
done
( cd "$work/b" && sha256sum -- * > "$work/SUMS" && mv "$work/SUMS" SHA256SUMS )

if [ "${RESTORE_TEST:-0}" = 1 ]; then
  drill="member-data-test-$$"
  docker run -d --name "$drill" --memory 1g --network none -e POSTGRES_HOST_AUTH_METHOD=trust "$(docker inspect -f '{{.Config.Image}}' "$RAP_DB")" >/dev/null
  docker cp -q "$work/b" "$drill:/b"
  for _ in $(seq 1 60); do docker exec "$drill" psql -h 127.0.0.1 -U postgres -qc 'select 1' >/dev/null 2>&1 && break; sleep 1; done
  docker exec -i "$drill" sh -es <<'R'
export PGOPTIONS="-c client_min_messages=warning"
psql="psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -qAt"
while read -r e s; do $psql -c "CREATE SCHEMA IF NOT EXISTS \"$s\"; CREATE EXTENSION IF NOT EXISTS \"$e\" WITH SCHEMA \"$s\"" </dev/null; done < /b/rap-extensions.txt
pg_restore -l /b/rap.dump | grep -Ev ' SCHEMA - public ' > /tmp/toc
r="pg_restore -U postgres -d postgres --no-owner --no-privileges --exit-on-error -L /tmp/toc"
$r --section=pre-data /b/rap.dump
$r --section=data /b/rap.dump
for t in job_posts news_items; do $psql -c "COPY $t ($(cat /b/rap-$t.columns)) FROM STDIN" < /b/rap-$t.copy; done
$r --section=post-data /b/rap.dump
echo "restore test ok: $($psql -c "select (select count(*) from users)||' accounts, '||(select count(*) from job_posts)||' jobs kept, '||(select count(*) from pg_tables where schemaname='public')||' tables'" </dev/null)"
R
fi

archive="$OUT/member-data-$stamp.tar.enc"
tar -C "$work/b" -cf - . | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:BACKUP_PASSPHRASE -out "$archive"
( cd "$OUT" && sha256sum "$(basename "$archive")" > "$(basename "$archive").sha256" )
"$PYTHON" "$HERE/offsite.py" upload "$archive"
"$PYTHON" "$HERE/offsite.py" prune
find "$OUT" -maxdepth 1 -name 'member-data-*.tar.enc' | sort | head -n "-$KEEP_LOCAL" | while read -r f; do rm -f "$f" "$f.sha256"; done
echo "member data ok: $(du -h "$archive" | cut -f1) in $(( $(date +%s) - start ))s"
