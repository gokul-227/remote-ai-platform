#!/usr/bin/env bash
# Local release gate: the checks CI ran before GitHub Actions was disabled (decision D-03).
# Run it on the exact commit you are about to deploy; manual-deploy.sh refuses to ship a SHA
# that has no passing gate record unless SKIP_RELEASE_GATE=1 is set deliberately.
#
#   ops/deploy/release-gate.sh            # backend (SQLite + PostgreSQL 17), frontend, admin, docs
#   E2E=1 ops/deploy/release-gate.sh      # also the Playwright suite (needs the rap-e2e stack up)
#
# Every step runs even after a failure, so one run shows everything that is wrong. The API checks
# and the web, admin and docs checks do not depend on each other and run side by side.
# A pass is recorded in .release-gate/<sha>.pass (ignored by git).
set -uo pipefail
ROOT=$(git rev-parse --show-toplevel) || exit 2
cd "$ROOT" || exit 2
ROOT=$PWD
SHA=$(git rev-parse HEAD) || exit 2
LOG_DIR="$ROOT/.release-gate"; mkdir -p "$LOG_DIR" || exit 2
# A rerun invalidates the previous result before any checks start.
marker="$LOG_DIR/$SHA.pass"
rm -f "$marker" || exit 2
# Editable installs in shared virtualenvs can point at a different checkout.
export PYTHONPATH="$ROOT/apps/api${PYTHONPATH:+:$PYTHONPATH}"
recordable=1
status=$(git status --porcelain) || exit 2
if [ -n "$status" ]; then
  recordable=0
  echo "warning: uncommitted changes; the gate result will not be recorded for $SHA" >&2
fi

failures="$LOG_DIR/failed.list"; : > "$failures" || exit 2
step() { # name, command...
  local name=$1; shift
  local start=$SECONDS
  if "$@" > "$LOG_DIR/$name.log" 2>&1; then
    printf '== %-28spass (%ss)\n' "$name" "$((SECONDS - start))"
  else
    printf '== %-28sFAIL (%ss) -> .release-gate/%s.log\n' "$name" "$((SECONDS - start))" "$name"
    echo "$name" >> "$failures" || kill -TERM $$
  fi
}

in_dir() (
  cd "$1" || exit 2
  shift
  "$@"
)

API="$ROOT/apps/api"; PY="$API/.venv/bin"
[ -x "$PY/pytest" ] || { echo "apps/api/.venv missing: see README" >&2; exit 2; }

web_lane() {
  step web-lint      in_dir "$ROOT/apps/web" npm run lint --silent
  step web-types     in_dir "$ROOT/apps/web" npx tsc --noEmit
  step web-tests     in_dir "$ROOT/apps/web" npx vitest run
  step admin-types   in_dir "$ROOT/apps/admin" npx tsc --noEmit
  step admin-tests   in_dir "$ROOT/apps/admin" npx vitest run
  step docs-drift    make -s docs-check
  echo finished > "$LOG_DIR/web-lane.done"
}
rm -f "$LOG_DIR/web-lane.done"
web_lane & web_pid=$!

step api-lint      in_dir "$API" "$PY/ruff" check app tests
step api-types     in_dir "$API" "$PY/mypy" app
# The resume upload test stores a real object, as CI's compose test service did.
if ! curl -fsS --max-time 2 http://localhost:9000/minio/health/live >/dev/null 2>&1; then
  echo "starting local MinIO for the storage tests (docker compose, project rap-gate)"
  # Not --wait: the one-shot minio-init exits once the buckets exist, which --wait reports as failure.
  docker compose -p rap-gate -f infra/docker/docker-compose.yml up -d minio minio-init >/dev/null 2>&1
  for _ in $(seq 1 30); do
    curl -fsS --max-time 2 http://localhost:9000/minio/health/live >/dev/null 2>&1 && break
    sleep 2
  done
  curl -fsS --max-time 2 http://localhost:9000/minio/health/live >/dev/null 2>&1 \
    || echo "warning: MinIO did not start; storage tests will fail" >&2
  echo "stop it afterwards with: docker compose -p rap-gate -f infra/docker/docker-compose.yml down -v"
fi
# CI enforced 80% backend coverage; keep the same floor.
step api-tests     in_dir "$API" "$PY/pytest" -q -p no:cacheprovider --cov=app --cov-fail-under=80
# The SQLite suite skips PostgreSQL-only tests (plans, CTEs, locks, cascades): run them on PG 17.
step api-postgres  bash ops/deploy/pg-tests.sh
wait "$web_pid"
[ -f "$LOG_DIR/web-lane.done" ] || echo web-lane >> "$failures" # the lane itself was stopped

if [ "${E2E:-0}" = "1" ]; then
  step e2e         in_dir "$ROOT/tests/e2e" npx playwright test --project=chromium --reporter=line
fi

if [ -s "$failures" ]; then
  echo "release gate FAILED: $(tr '\n' ' ' < "$failures")"
  exit 1
fi
head=$(git rev-parse HEAD) || exit 2
status=$(git status --porcelain) || exit 2
if [ "$recordable" = 1 ] && [ "$head" = "$SHA" ] && [ -z "$status" ]; then
  tmp=$(mktemp "$marker.XXXXXX") || exit 2
  trap 'rm -f "$tmp"' EXIT
  date -u +%Y-%m-%dT%H:%M:%SZ > "$tmp" && mv -f "$tmp" "$marker" || exit 2
  echo "release gate passed for $SHA"
else
  echo "release gate passed, not recorded (checkout changed or was dirty)"
fi
