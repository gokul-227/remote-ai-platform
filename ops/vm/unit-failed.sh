#!/usr/bin/env bash
# Slack alert for a failed systemd unit: `OnFailure=rap-unit-failed@%n.service` in the unit runs this.
# Sends the unit name only, never log text. Quiet when Slack is not configured.
set -u
app="${RAP_ENV:-/opt/rap/.env}" notify="${NOTIFY:-${RAP_REPO:-/opt/rap/repo}/infra/ops/slack-notify.sh}"
[ -r "$app" ] && [ -r "$notify" ] || exit 0
SLACK_BOT_TOKEN="$(sed -n 's/^SLACK_BOT_TOKEN=//p' "$app" | tr -d '"')" \
SLACK_CHANNEL="$(sed -n 's/^SLACK_CHANNEL_ALERTS_CRITICAL=//p' "$app" | tr -d '"')" \
  bash "$notify" "${ALERT_PREFIX:-:warning:} [$(hostname -s)] ${1%.service} failed. Details: journalctl -u ${1} -n 50"
