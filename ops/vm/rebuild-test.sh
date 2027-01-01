#!/usr/bin/env bash
# Proves that a lost server can be rebuilt: starts all three products next to the live ones from
# nothing but one hourly archive (settings, secrets, databases), the compose files and the images.
#
#   sudo ops/vm/rebuild-test.sh [member-data-*.tar.enc]   # default: the newest archive on this server
#
# The copies run in closed networks without a way out: they cannot send email, charge a card, answer
# the public or reach the live databases. Everything is removed at the end. Prints row counts and HTTP
# status codes only. Run it at a quiet hour: it needs about 4 GB of free memory for two minutes.
set -euo pipefail
umask 077
HERE="$(cd "$(dirname "$0")" && pwd)"
RAP_REPO="${RAP_REPO:-/opt/rap/repo}" ASM_REPO="${ASM_REPO:-/home/opc/acf/repo}"
set -a
# shellcheck disable=SC1091  # root-only file on the server
. "${RAP_BACKUP_ENV:-/opt/rap/backup.env}"
set +a
: "${BACKUP_PASSPHRASE:?}"
archive="${1:-$(find /var/backups/member-data -name 'member-data-*.tar.enc' | sort | tail -n 1)}"
free_mb="$(awk '/MemAvailable/ {print int($2/1024)}' /proc/meminfo)"
[ "$free_mb" -ge "${MIN_FREE_MB:-4000}" ] || { echo "only $free_mb MB free, not starting" >&2; exit 1; }
work="$(mktemp -d /var/tmp/rebuild-XXXXXX)"
c() { local p="$1"; shift; docker compose -p "rebuild-$p" -f "$work/$p.json" "$@"; }
cleanup() {
  rc=$?
  for p in rap mdp asm; do [ ! -s "$work/$p.json" ] || c "$p" down -v --timeout 2 >/dev/null 2>&1 || true; done
  rm -rf "$work"
  [ "$rc" -eq 0 ] && echo "rebuild test ok in $(( $(date +%s) - start ))s" || echo "rebuild test FAILED (exit $rc)" >&2
}
start=$(date +%s); trap cleanup EXIT
echo "archive: $(basename "$archive")"
mkdir "$work/b" "$work/root"
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_PASSPHRASE -in "$archive" | tar -C "$work/b" -xf -
( cd "$work/b" && sha256sum -c --status SHA256SUMS )
tar -C "$work/root" -xf "$work/b/server-config.tar"
R="$work/root"
# Variables of this shell win over --env-file, so the backup settings must not leak into the files.
clean() { env -i PATH="$PATH" HOME="$HOME" "$@"; }
sed "s#/opt/mdp/#$R/opt/mdp/#g" "$R/opt/mdp/docker-compose.yml" > "$work/mdp.yml"
mdp_env=(); for f in .env db.env tag.env; do [ ! -f "$R/opt/mdp/$f" ] || mdp_env+=(--env-file "$R/opt/mdp/$f"); done
clean RAP_ENV_FILE="$R/opt/rap/.env" docker compose --env-file "$R/opt/rap/.env" -f "$RAP_REPO/infra/docker/docker-compose.prod.yml" \
  config --format json | python3 "$HERE/rebuild_compose.py" postgres redis job-cache api web > "$work/rap.json"
clean docker compose "${mdp_env[@]}" -f "$work/mdp.yml" config --format json \
  | python3 "$HERE/rebuild_compose.py" db redis app > "$work/mdp.json"
clean docker compose --env-file "$R/home/opc/acf/secrets.env" --env-file "$R/home/opc/acf/public.env" \
  -f "$ASM_REPO/infra/compose/compose.vm.yml" config --format json \
  | python3 "$HERE/rebuild_compose.py" postgres redis migrate api > "$work/asm.json"

ready() { # project service user: the first start runs the init scripts, so ask over TCP
  for _ in $(seq 1 90); do c "$1" exec -T "$2" psql -h 127.0.0.1 -U "$3" -d postgres -qAtc 'select 1' </dev/null >/dev/null 2>&1 && return; sleep 1; done
  echo "$1 database did not start" >&2; return 1
}
rap() {
  c rap up -d --pull never postgres redis job-cache >/dev/null 2>&1
  printf '127.0.0.1:*:*:*:%s\n' "$(sed -n 's/^POSTGRES_PASSWORD=//p' "$R/opt/rap/.env" | tr -d "\"'")" > "$work/b/.pgpass"
  docker cp -q "$work/b" "$(c rap ps -q postgres)":/b
  for _ in $(seq 1 90); do c rap exec -T postgres sh -c 'PGPASSFILE=/b/.pgpass psql -h 127.0.0.1 -U rap -d remote_ai_platform -qAtc "select 1"' </dev/null >/dev/null 2>&1 && break; sleep 1; done
  c rap exec -T postgres bash -es <<'S'
psql="psql -X -v ON_ERROR_STOP=1 -U rap -d remote_ai_platform -qAt"; export PGOPTIONS="-c client_min_messages=warning"
while read -r e s; do $psql -c "CREATE SCHEMA IF NOT EXISTS \"$s\"; CREATE EXTENSION IF NOT EXISTS \"$e\" WITH SCHEMA \"$s\"" </dev/null; done < /b/rap-extensions.txt
pg_restore -l /b/rap.dump | grep -Ev ' SCHEMA - public ' > /tmp/toc
r="pg_restore -U rap -d remote_ai_platform --no-owner --no-privileges --exit-on-error -L /tmp/toc"
$r --section=pre-data /b/rap.dump; $r --section=data /b/rap.dump
for t in job_posts news_items; do $psql -c "COPY $t ($(cat /b/rap-$t.columns)) FROM STDIN" < /b/rap-$t.copy; done
$r --section=post-data /b/rap.dump; rm -rf /b
echo "remote ai platform: $($psql -c 'select count(*) from users' </dev/null) accounts restored"
S
  c rap up -d --pull never --wait --wait-timeout 200 api web >/dev/null 2>&1
  c rap exec -T api curl -s -o /dev/null -w 'remote ai platform: api %{http_code}\n' http://localhost:8000/health/ready </dev/null
  c rap exec -T web sh -c 'wget -qO- http://127.0.0.1:3000/ | grep -c "<html" | sed "s/^/remote ai platform: home page /"' </dev/null
}
mdp() {
  c mdp up -d --pull never db redis >/dev/null 2>&1
  for _ in $(seq 1 90); do c mdp logs db 2>&1 | grep -q 'init process complete' && break; sleep 1; done
  sleep 3
  pw="$(cat "$R"/opt/mdp/*.env "$R/opt/mdp/.env" | sed -n 's/^MDP_DB_PASSWORD=//p' | tail -n 1 | tr -d "\"'")"
  printf "CREATE ROLE mdp LOGIN PASSWORD '%s';\nCREATE DATABASE mdp OWNER mdp;\nCREATE DATABASE dating OWNER mdp;\n" "$pw" \
    | c mdp exec -T db psql -X -v ON_ERROR_STOP=1 -U postgres -q
  for d in mdp dating; do
    docker cp -q "$work/b/$d.dump" "$(c mdp ps -q db)":/tmp/$d.dump
    c mdp exec -T db bash -es "$d" <<'S'
ext="$(pg_restore -l /tmp/$1.dump | sed -n 's/.* EXTENSION - \([a-z_]*\) *$/\1/p' | sort -u)"
for e in $ext; do psql -X -v ON_ERROR_STOP=1 -U postgres -d "$1" -qc "CREATE EXTENSION IF NOT EXISTS \"$e\" CASCADE" </dev/null 2>/dev/null; done
pg_restore -l /tmp/$1.dump | grep -Ev ' EXTENSION | TABLE DATA public spatial_ref_sys ' | grep -Ev ' SCHEMA - (public|tiger|tiger_data|topology) ' > /tmp/toc
pg_restore -U postgres -d "$1" --no-owner --role=mdp --no-privileges --exit-on-error -L /tmp/toc /tmp/$1.dump
S
  done
  echo "meet date party: $(c mdp exec -T db psql -U postgres -d mdp -qAtc 'select count(*) from "User"' </dev/null) accounts, $(c mdp exec -T db psql -U postgres -d mdp -qAtc 'select count(*) from "Event"' </dev/null) events, $(c mdp exec -T db psql -U postgres -d mdp -qAtc "select count(*) from pg_constraint where contype = 'f'" </dev/null) links between tables restored"
  c mdp up -d --pull never --wait --wait-timeout 200 app >/dev/null 2>&1
  c mdp exec -T app node -e 'fetch("http://127.0.0.1:3100/").then(r=>console.log("meet date party: home page",r.status))' </dev/null
}
asm() {
  c asm up -d --pull never postgres redis >/dev/null 2>&1
  ready asm postgres acf_owner
  pw="$(sed -n 's/^ACF_APP_DB_PASSWORD=//p' "$R/home/opc/acf/secrets.env" | tail -n 1 | tr -d "\"'")"
  printf "CREATE ROLE acf_app LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE PASSWORD '%s';\n" "$pw" \
    | c asm exec -T postgres psql -X -v ON_ERROR_STOP=1 -U acf_owner -d acf -q
  c asm exec -T postgres pg_restore -U acf_owner -d acf --no-owner --exit-on-error < "$work/b/acf.dump"
  c asm up -d --pull never --wait --wait-timeout 200 api >/dev/null 2>&1
  c asm exec -T api python -c 'import urllib.request as u; print("ai software modernizer: api", u.urlopen("http://127.0.0.1:8000/health/ready").status)' </dev/null
  echo "ai software modernizer: $(c asm exec -T postgres psql -U acf_app -d acf -h 127.0.0.1 -qAtc 'select count(*) from information_schema.role_table_grants where grantee = current_user' </dev/null 2>/dev/null || echo '?') table rights for the app"
}
one() { # runs one product; a plain subshell, because `set -e` is ignored inside `a || b`
  local rc
  set +e; ( set -e; "$1" ); rc=$?; set -e
  if [ "$rc" -ne 0 ]; then
    c "$1" logs --tail 40 2>&1 | grep -iE 'error|fatal|exception' | cut -c1-200 | tail -n 8 >&2
    echo "$1 did not come back" >&2
  fi
  c "$1" down -v --timeout 2 >/dev/null 2>&1
  return "$rc"
}
one asm & a=$!; one mdp & m=$!
failed=0; wait "$a" || failed=1; wait "$m" || failed=1
one rap & r=$!; wait "$r" || failed=1
exit "$failed"
