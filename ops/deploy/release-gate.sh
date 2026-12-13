#!/usr/bin/env bash
# Local release gate: the checks CI ran before GitHub Actions was disabled (decision D-03).
# Run it on the exact commit you are about to deploy; manual-deploy.sh refuses to ship a SHA
# that has no passing gate record unless SKIP_RELEASE_GATE=1 is set deliberately.
#
#   ops/deploy/release-gate.sh            # backend (SQLite + PostgreSQL 17), frontend, admin, docs
#   E2E=1 ops/deploy/release-gate.sh      # also the Playwright suite (needs the rap-e2e stack up)
#
# Every step runs even after a failure, so one run shows everything that is wrong.
# A pass is recorded in .release-gate/<sha>.pass (ignored by git).
set -uo pipefail
cd "$(git rev-parse --show-toplevel)"
ROOT=$PWD
SHA=$(git rev-parse HEAD)
LOG_DIR="$ROOT/.release-gate"; mkdir -p "$LOG_DIR"
# Editable installs in shared virtualenvs can point at a different checkout.
export PYTHONPATH="$ROOT/apps/api${PYTHONPATH:+:$PYTHONPATH}"
recordable=1
if [ -n "$(git status --porcelain)" ]; then
  recordable=0
  echo "warning: uncommitted changes; the gate result will not be recorded for $SHA" >&2
fi

failed=()
step() { # name, command...
  local name=$1; shift
  printf '== %-28s' "$name"
  local start=$SECONDS
  if "$@" > "$LOG_DIR/$name.log" 2>&1; then
    echo "pass ($((SECONDS - start))s)"
  else
    echo "FAIL ($((SECONDS - start))s) -> .release-gate/$name.log"
    failed+=("$name")
  fi
}

API="$ROOT/apps/api"; PY="$API/.venv/bin"
[ -x "$PY/pytest" ] || { echo "apps/api/.venv missing: see README" >&2; exit 2; }

step api-lint      bash -c "cd '$API' && '$PY/ruff' check app tests"
step api-types     bash -c "cd '$API' && '$PY/mypy' app"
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
step api-tests     bash -c "cd '$API' && '$PY/pytest' -q -p no:cacheprovider --cov=app --cov-fail-under=80"
# The SQLite suite skips PostgreSQL-only tests (plans, CTEs, locks, cascades): run them on PG 17.
step api-postgres  bash ops/deploy/pg-tests.sh
step web-lint      bash -c "cd '$ROOT/apps/web' && npm run lint --silent"
step web-types     bash -c "cd '$ROOT/apps/web' && npx tsc --noEmit"
step web-tests     bash -c "cd '$ROOT/apps/web' && npx vitest run"
step admin-types   bash -c "cd '$ROOT/apps/admin' && npx tsc --noEmit"
step admin-tests   bash -c "cd '$ROOT/apps/admin' && npx vitest run"
step docs-drift    make -s docs-check
if [ "${E2E:-0}" = "1" ]; then
  step e2e         bash -c "cd '$ROOT/tests/e2e' && npx playwright test --project=chromium --reporter=line"
fi

if [ ${#failed[@]} -gt 0 ]; then
  echo "release gate FAILED: ${failed[*]}"
  exit 1
fi
if [ "$recordable" = 1 ] && [ "$(git rev-parse HEAD)" = "$SHA" ] && [ -z "$(git status --porcelain)" ]; then
  date -u +%Y-%m-%dT%H:%M:%SZ > "$LOG_DIR/$SHA.pass"
  echo "release gate passed for $SHA"
else
  echo "release gate passed, not recorded (checkout changed or was dirty)"
fi
