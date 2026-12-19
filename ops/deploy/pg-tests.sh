#!/usr/bin/env bash
# PostgreSQL-only tests (apps/api/tests/test_postgres_*.py) on a disposable PostgreSQL 17,
# the version production runs. The SQLite suite skips these, so query plans, CTEs, locking
# and cascade rules are only checked here. Each file gets a freshly migrated database.
#
#   ops/deploy/pg-tests.sh                       # every test_postgres_*.py
#   ops/deploy/pg-tests.sh tests/test_postgres_erasure.py
#
# Each run uses its own temporary database container with a 1 GB memory limit.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)/apps/api"
PY=.venv/bin
export PYTHONPATH="$PWD"
# Let Docker choose an unused loopback port by default. Never remove another run's database.
port=${PG_TEST_PORT:-}
if [[ -n "$port" ]] && { [[ ! "$port" =~ ^[0-9]{1,5}$ ]] || (( 10#$port < 1 || 10#$port > 65535 )); }; then
  echo "PG_TEST_PORT must be between 1 and 65535" >&2
  exit 2
fi
POSTGRES_PASSWORD=$(openssl rand -hex 32)
export POSTGRES_PASSWORD
id=$(docker run -d --memory 1g --tmpfs /var/lib/postgresql/data \
  -e POSTGRES_PASSWORD -p "127.0.0.1:$port:5432" postgres:17-alpine)
trap 'docker rm -f "$id" >/dev/null 2>&1 || true' EXIT
addr=$(docker port "$id" 5432/tcp)
[[ "$addr" =~ ^127\.0\.0\.1:[0-9]+$ ]] || exit 2
URL="postgresql+asyncpg://postgres:$POSTGRES_PASSWORD@$addr/rap"
for _ in $(seq 1 30); do
  docker exec "$id" pg_isready -h 127.0.0.1 -U postgres -q 2>/dev/null && break
  sleep 1
done
docker exec "$id" pg_isready -h 127.0.0.1 -U postgres -q

files=("$@")
[ ${#files[@]} -gt 0 ] || files=(tests/test_postgres_*.py)
failed=()
for f in "${files[@]}"; do
  docker exec "$id" psql -U postgres -q -c "drop database if exists rap with (force)" -c "create database rap"
  DATABASE_URL=$URL "$PY/alembic" upgrade head >/dev/null
  echo "-- $f"
  if ! TEST_POSTGRES_URL=$URL "$PY/python" -m pytest -q -p no:cacheprovider --no-cov "$f"; then
    failed+=("$f")
  fi
done
if [ ${#failed[@]} -gt 0 ]; then
  echo "PostgreSQL tests failed: ${failed[*]}"
  exit 1
fi
echo "PostgreSQL tests passed (${#files[@]} files)"
