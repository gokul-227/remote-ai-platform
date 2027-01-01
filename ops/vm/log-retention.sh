#!/usr/bin/env bash
# Technical logs live at most 90 days. Docker and journald rotate by size only, so a quiet container could
# keep lines for longer. Weekly (log-retention.timer): a log whose first line is older than 80 days keeps only
# its newer lines; rotated files and the journal go by age.
# Install: cp to /usr/local/sbin (0755), units to /etc/systemd/system, systemctl enable --now log-retention.timer
set -euo pipefail
DIR=${LOG_DIR:-/var/lib/docker/containers}
DAYS=${LOG_DAYS:-80}
cutoff=$(date -u -d "$DAYS days ago" +%Y-%m-%dT%H:%M:%S)
find "$DIR" -name '*-json.log.*' -mtime +"$DAYS" -delete
find "$DIR" -name '*-json.log' -size +0 | while read -r f; do
  # Docker writes {"log":...,"stream":...,"time":"2027-01-01T..."} in order of time.
  first=$(head -n 1 "$f" | sed -n 's/.*"time":"\([^"]*\)"}$/\1/p')
  [ -n "$first" ] && [[ "$first" < "$cutoff" ]] || continue
  tmp=$(mktemp)
  awk -v c="$cutoff" 'match($0, /"time":"[^"]*"}$/) { if (substr($0, RSTART + 8, 19) >= c) print }' "$f" > "$tmp"
  cat "$tmp" > "$f" # same inode: the daemon appends to the open file
  rm -f "$tmp"
  echo "trimmed $(basename "$(dirname "$f")" | cut -c1-12)"
done
command -v journalctl >/dev/null && [ -z "${LOG_DIR:-}" ] && journalctl --vacuum-time="${DAYS}d" 2>&1 | tail -n 1 || true
