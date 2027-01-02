#!/usr/bin/env bash
# Deploy one commit's images to the production VM, gate on health, roll back
# to the previous tags when the gate fails. Run on the VM (CI calls it over SSH):
#
#   infra/docker/deploy.sh <git-sha>          # deploy that SHA
#   infra/docker/deploy.sh --rollback         # go back to the previous SHA
#
# Image tags live in the env file (RAP_IMAGE, WEB_IMAGE, ADMIN_IMAGE); the
# previous set is kept in $STATE_DIR/previous.env. Database migrations run
# forward only (alembic upgrade head) and are NOT reverted on rollback, so
# migrations must stay backward compatible with the previous release.
# When the release brings a migration, an encrypted database backup first goes to Object Storage
# (ops/backup/vm/pre-migrate.sh); if it fails, nothing is migrated and the
# deploy rolls back. PRE_MIGRATE_BACKUP=skip in the env file skips it (emergency
# only; the deploy log says so).
#
# postgres/redis are never recreated here (--no-deps): a deploy only swaps the
# application containers. caddy (public 80/443) starts only when the env file
# says EDGE_ENABLED=true, which is set at DNS cut-over.
set -euo pipefail

cd "$(dirname "$0")"
ENV_FILE=${RAP_ENV_FILE:-/opt/rap/.env}
STATE_DIR=${RAP_STATE_DIR:-/opt/rap/state}
REGISTRY=${RAP_REGISTRY:-ghcr.io/gokul-227/remote-ai-platform}
APP_SERVICES=(api worker scheduler web admin)
PRE_MIGRATE=${RAP_PRE_MIGRATE_BACKUP:-/opt/rap/repo/ops/backup/vm/pre-migrate.sh}
mkdir -p "$STATE_DIR"

ROLLBACK_OVERRIDE=""
compose() {
  local extra=()
  [ -z "$ROLLBACK_OVERRIDE" ] || extra=(-f "$ROLLBACK_OVERRIDE")
  docker compose --env-file "$ENV_FILE" -f docker-compose.prod.yml ${extra[@]+"${extra[@]}"} "$@"
}
prepare_rollback() {
  ROLLBACK_OVERRIDE="$STATE_DIR/rollback-compose.yml"
  # Old images cannot resolve newer Alembic revisions. The forward-migrated
  # schema is additive; restart the old API without running its old migrator.
  cat > "$ROLLBACK_OVERRIDE" <<'YAML'
services:
  api:
    command: ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers $${WEB_CONCURRENCY:-2} --proxy-headers --forwarded-allow-ips='*' --no-access-log"]
YAML
}
env_get() { grep -E "^$1=" "$ENV_FILE" | tail -1 | cut -d= -f2- || true; }
env_set() {
  if grep -qE "^$1=" "$ENV_FILE"; then sed -i "s|^$1=.*|$1=$2|" "$ENV_FILE"; else echo "$1=$2" >> "$ENV_FILE"; fi
}
set_tag() {
  env_set RAP_IMAGE "$REGISTRY-api:$1" || return $?
  env_set WEB_IMAGE "$REGISTRY-web:$1" || return $?
  env_set ADMIN_IMAGE "$REGISTRY-admin:$1" || return $?
}
# True only when the database already has every migration of the new image. Dumping the whole database takes minutes
# of the cores that serve the sites, so it runs only when a migration follows. Any doubt (no answer, an unknown
# revision, several heads) counts as "not up to date", and the backup runs.
schema_up_to_date() {
  local heads current
  heads=$(compose run --rm --no-deps -T api alembic heads 2>/dev/null | awk '/\(head\)/{print $1}') || return 1
  current=$(compose run --rm --no-deps -T api alembic current 2>/dev/null | awk '/\(head\)/{print $1}') || return 1
  [ -n "$heads" ] && [ "$heads" = "$current" ]
}
pre_migrate_backup() { # sha: encrypted database backup before any migration, or fail
  if [ "$(env_get PRE_MIGRATE_BACKUP)" = "skip" ]; then
    echo "WARNING: pre-migrate backup skipped (PRE_MIGRATE_BACKUP=skip)" >&2
    return 0
  fi
  if schema_up_to_date; then
    echo "pre-migrate backup: not needed, this release changes no tables (the nightly backup is separate)"
    return 0
  fi
  echo "pre-migrate backup: starting"
  local run=("$PRE_MIGRATE" "$1")
  [ "$(id -u)" = 0 ] || run=(sudo -n "${run[@]}")
  "${run[@]}" || { echo "pre-migrate backup FAILED: not migrating" >&2; return 1; }
}
current_tag() { local img; img=$(env_get WEB_IMAGE); [[ "$img" == *:* ]] && echo "${img##*:}" || true; }

# Replace one service without a gap. A spare container of the new image answers under the same
# network name while compose recreates the real one, then it is removed. Without the spare, every
# release gave about a minute of 5xx on public pages (B-10).
wait_http() { # container, url
  local i
  for i in $(seq 1 60); do
    if docker exec "$1" sh -c "curl -fsS --max-time 5 '$2' -o /dev/null 2>/dev/null || wget -q -T 5 -O /dev/null '$2' 2>/dev/null"; then return 0; fi
    sleep 2
  done
  echo "$1 did not become ready" >&2
  return 1
}
remove_spares() {
  local s
  for s in api web; do docker rm -f "rap-spare-$s" >/dev/null 2>&1 || true; done
}
swap() { # service, readiness url, command...
  local service=$1 url=$2 spare="rap-spare-$1" id
  shift 2
  docker rm -f "$spare" >/dev/null 2>&1 || true
  compose run -d --no-deps --use-aliases --name "$spare" "$service" "$@" >/dev/null || return $?
  wait_http "$spare" "$url" || return $?
  compose up -d --no-deps "$service" || return $?
  id=$(compose ps -q "$service") || return $?
  wait_http "$id" "$url" || return $?
  # SIGTERM first, so requests it is still answering can finish.
  docker stop -t 30 "$spare" >/dev/null && docker rm "$spare" >/dev/null
}

health_gate() {
  local sha=$1 live api_sha allow_legacy=${2:-false}
  for _ in $(seq 1 30); do
    live=$(curl -fsS --max-time 5 http://127.0.0.1:3000/api/version 2>/dev/null \
      | python3 -c "import json,sys; print(json.load(sys.stdin).get('git_sha',''))" 2>/dev/null || true)
    api_sha=$(compose exec -T api curl -fsS --max-time 5 http://localhost:8000/health/version 2>/dev/null \
      | python3 -c "import json,sys; print(json.load(sys.stdin).get('git_sha',''))" 2>/dev/null || true)
    if [ "$live" = "$sha" ] && { [ "$api_sha" = "$sha" ] || { [ "$allow_legacy" = true ] && [ "$api_sha" = unknown ]; }; } \
      && curl -fsS --max-time 5 http://127.0.0.1:3000/ -o /dev/null \
      && curl -fsS --max-time 5 http://127.0.0.1:3000/robots.txt -o /dev/null \
      && curl -fsS --max-time 5 http://127.0.0.1:3002/ | grep -q "Operations console" \
      && compose exec -T api curl -fsS --max-time 10 http://localhost:8000/health/ready -o /dev/null; then
      echo "health gate passed for $sha"
      return 0
    fi
    sleep 5
  done
  echo "health gate FAILED for $sha (web reported '${live:-nothing}', API '${api_sha:-nothing}')" >&2
  return 1
}

roll_out() {
  local sha=$1
  set_tag "$sha" || return $?
  # SKIP_PULL=1: images were loaded onto the VM directly (ops/deploy/manual-deploy.sh).
  if [ "${SKIP_PULL:-0}" != "1" ]; then
    compose pull "${APP_SERVICES[@]}" job-cache || return $?
  fi
  # Public query caches have an independent eviction policy from the broker.
  compose up -d --no-deps job-cache || return $?
  pre_migrate_backup "$sha" || return $?
  compose run --rm --no-deps api alembic upgrade head || return $?
  # Edge before the swap, so its connection retries already cover this release.
  if [ "$(env_get EDGE_ENABLED)" = "true" ]; then
    [ "${SKIP_PULL:-0}" = "1" ] || compose pull caddy || return $?
    compose up -d --no-deps caddy || return $?
    # Compose does not restart caddy when only the mounted Caddyfile changed. A reload checks the
    # new file first and keeps the running configuration if it is invalid.
    compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile || return $?
  fi
  # API first: the web server renders pages from it. The spare API skips migrations (done above).
  swap api http://localhost:8000/health/ready \
    sh -c "exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 2 --proxy-headers --forwarded-allow-ips='*' --no-access-log" || return $?
  # The home page, not just the version: it must render from live data before visitors are switched.
  swap web http://127.0.0.1:3000/ || return $?
  compose up -d --no-deps --remove-orphans "${APP_SERVICES[@]}" || return $?
  # TURN relay for calls: only when a shared secret is configured. A relay
  # failure must not fail the app deploy (calls fall back to STUN/Jitsi).
  if [ -n "$(env_get TURN_SECRET)" ]; then
    compose --profile turn up -d --no-deps turn || echo "warning: TURN relay did not start" >&2
  fi
}

if [ "${1:-}" = "--rollback" ]; then
  prev=$(cat "$STATE_DIR/previous" 2>/dev/null || true)
  [ -n "$prev" ] || { echo "no previous release recorded" >&2; exit 1; }
  echo "rolling back to $prev"
  remove_spares
  prepare_rollback
  set_tag "$prev"
  compose up -d --no-deps "${APP_SERVICES[@]}"
  health_gate "$prev" true
  echo "$prev" > "$STATE_DIR/current"
  exit 0
fi

sha=${1:?usage: deploy.sh <git-sha> | --rollback}
[[ "$sha" =~ ^[0-9a-f]{40}$ ]] || { echo "expected a full 40-character commit SHA" >&2; exit 2; }
prev=$(current_tag)
trap remove_spares EXIT
cp "$ENV_FILE" "$STATE_DIR/env.before-$sha"
chmod 600 "$STATE_DIR/env.before-$sha"
# Only the newest copy is kept: older ones are just more places for secrets to sit.
find "$STATE_DIR" -maxdepth 1 -type f -name 'env.before-*' ! -name "env.before-$sha" -delete

if roll_out "$sha" && health_gate "$sha"; then
  if [ -n "$prev" ] && [ "$prev" != "$sha" ]; then echo "$prev" > "$STATE_DIR/previous"; fi
  echo "$sha" > "$STATE_DIR/current"
  docker image prune -f --filter "until=168h" >/dev/null || true
  echo "deployed $sha"
  exit 0
fi

echo "deploy of $sha failed" >&2
remove_spares
if [ -n "$prev" ] && [ "$prev" != "$sha" ]; then
  echo "rolling back to $prev" >&2
  prepare_rollback
  set_tag "$prev"
  compose up -d --no-deps "${APP_SERVICES[@]}"
  health_gate "$prev" true || echo "rollback to $prev is unhealthy too -- manual action needed" >&2
fi
compose logs --tail 80 web api >&2 || true
exit 1
