#!/usr/bin/env bash
# The whole backend suite in SHARDS processes (each has its own in-memory database), with one combined
# coverage figure. Every test file runs exactly once; any failing shard or too little coverage fails.
#   ops/deploy/api-tests.sh        SHARDS=1 runs it in one process.
set -uo pipefail
cd "$(git rev-parse --show-toplevel)/apps/api" || exit 2
SHARDS="${SHARDS:-4}" MIN_COVERAGE="${MIN_COVERAGE:-80}" PY="$PWD/.venv/bin"
out="$(mktemp -d)"; pids=()
trap 'kill "${pids[@]}" 2>/dev/null; rm -rf "$out"' EXIT
files=(); while IFS= read -r f; do files+=("$f"); done < <(find tests -name 'test_*.py' -o -name '*_test.py' | sort)
[ "${#files[@]}" -gt 0 ] || { echo "no test files found" >&2; exit 2; }
for ((s = 0; s < SHARDS; s++)); do
  part=(); for ((i = s; i < ${#files[@]}; i += SHARDS)); do part+=("${files[i]}"); done
  COVERAGE_FILE="$out/.coverage.$s" "$PY/pytest" -q -p no:cacheprovider --cov=app --cov-report= "${part[@]}" > "$out/$s.log" 2>&1 &
  pids+=("$!")
done
rc=0
for s in "${!pids[@]}"; do
  wait "${pids[s]}" || { rc=1; echo "shard $s failed"; cat "$out/$s.log"; }
  grep -aE '[0-9]+ passed' "$out/$s.log" | tail -1
done
COVERAGE_FILE="$out/.coverage" "$PY/coverage" combine -q "$out" || rc=1
COVERAGE_FILE="$out/.coverage" "$PY/coverage" report --fail-under="$MIN_COVERAGE" | tail -2 || rc=1
exit $rc
