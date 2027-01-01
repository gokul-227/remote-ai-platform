# Monitoring and alerts

Slack is the single alert channel. Sources: the API/worker notifier (`app/services/slack.py`,
`app/worker/ops.py`), self-hosted GlitchTip and Uptime Kuma (`infra/docker/docker-compose.ops.yml`, compose
project `rap-ops`), a Slack relay (`infra/ops/slack-relay`) that turns webhook-format posts into bot
messages, and GitHub Actions (`deploy-notify.yml`, `infra/ops/slack-notify.sh`).

## Slack channels

| Channel | Setting holding its id | What arrives |
| --- | --- | --- |
| `#alerts-critical` | `SLACK_CHANNEL_ALERTS_CRITICAL` | Health DOWN/DEGRADED, stale worker/scheduler, dead letters, failed or missed backups, incidents, uptime and TLS expiry |
| `#alerts-errors` | `SLACK_CHANNEL_ALERTS_ERRORS` | Signed Sentry webhooks relayed by the API; GlitchTip during the switch-over; a failed scheduled housekeeping task (digests, job alerts, trash sweep, reports: one alert per task per hour, every failure is a FAILED run in the staff console); an email given up after every delivery attempt (one alert per hour) |
| `#deploys` | `SLACK_CHANNEL_DEPLOYS` | Deploy start / success / failure / cancel |
| `#backups` | `SLACK_CHANNEL_BACKUPS` | Every backup and restore-verify report, missed backups |
| `#job-imports` | `SLACK_CHANNEL_JOB_IMPORTS` | Import failures, daily import summary |
| `#signups` | `SLACK_CHANNEL_SIGNUPS` | Each new account (email domain only), sign-up spikes |
| `#security` | `SLACK_CHANNEL_SECURITY` | Role/staff/flag changes, session revocations, auth-failure bursts, identity conflicts, spikes |
| `#costs` | `SLACK_CHANNEL_COSTS` | Free-tier usage at 70 % / 90 % |
| `#seo` | `SLACK_CHANNEL_SEO` | Weekly Search Console summary (`SEO_WEEKLY_REPORT_ENABLED`; empty channel → `#signups`) |
| `#payments` | `SLACK_CHANNEL_PAYMENTS` | Purchases, invoices, subscriptions, failed payments, refunds, Stripe Tax off (empty → `#signups`) |
| `#kpis` | `SLACK_CHANNEL_KPIS` | Daily KPI digest (`SLACK_KPI_DIGEST_ENABLED`; empty → `#signups`) |

Staff can also act from Slack with `/rap`, and some alerts carry buttons (Retry, Pause source, Acknowledge):
see [slack.md](slack.md) for the command reference, the app manifest and the setup of external services.

Non-production senders prefix messages with `[<APP_ENV>]`.

## Alert catalogue

| Alert | Trigger | Channel | Repeat |
| --- | --- | --- | --- |
| Health component | `/health/ready` or `/health/dependencies` DOWN/DEGRADED | critical | per component+state per `SLACK_DEDUP_SECONDS` (900) |
| Stale heartbeat | newest heartbeat older than `WORKER_HEARTBEAT_STALE_SECONDS` (180) | critical | every 15 min while stale |

Heartbeat counts ("1/1 fresh heartbeats") include only processes heard from in the last 24 hours: each restart is a new process, so older rows are gone processes, not missing workers. A worker or scheduler silent for longer still shows as down.
| Dead letter | run reached `max_attempts`; staff retry | critical | per task per 15 min; every retry |
| Incident opened / resolved | console | critical | every event |
| Backup report | `POST /api/v1/ops/backups/report` | backups (+ critical if failed) | every event |
| Backup missed | no success in 26 h (08:00 UTC check) | backups + critical | daily |
| Restore unverified | no verified restore in 35 days | backups | daily |
| Import failed | run RETRYING or DEAD | job-imports | per source+state per 15 min |
| Import summary | 07:00 UTC | job-imports | daily |
| Sign-up / spike | each account; > `SLACK_SIGNUP_SPIKE_PER_HOUR` (25)/h | signups (+ security) | event / hourly |
| Privileged change | role, staff roles, bootstrap, status, session revoke, feature flag | security | every event |
| Rejected-token burst | ≥ `SLACK_AUTH_FAILURE_BURST` (30) 401s in 10 min | security | per 15 min |
| Identity conflict | email claimed by another identity / unverified | security | per account per 15 min |
| Free-tier usage | `cost_guard` every 6 h, ≥ `COST_WARN_PERCENT` / `COST_CRITICAL_PERCENT` | costs | per metric+level per day |
| Application error | Sentry alert rules: new issue, regression, >50 events/h (GlitchTip until removal) | errors | grouped by issue |
| Uptime (on VM) | Uptime Kuma: API ready, web, admin; 60 s, 3 failures | critical | on down and up |
| TLS expiry | Uptime Kuma, 21/14/7 days | critical | per threshold |
| Deploys and CI | `deploy-notify.yml` (deploy, CI, API image, CodeQL, Release) | deploys | every run |
| Billing | Stripe webhook: purchase, invoice paid, subscription created/cancelled, payment failed, refund | payments | per Stripe object |
| Daily KPIs | 07:05 UTC: users, sign-ups, jobs live, imports, subscriptions, revenue, Postgres size | kpis | daily |
| Non-staff on staff endpoint | a member account calls `/admin/*` | security | per account per 15 min |
| Refused `/rap` user | Slack user not linked to active staff | security | per Slack user per 15 min |
| VM disk / memory / CPU | `ops/vm/slack-health.sh` every 5 min: disk ≥ 85 %, memory ≥ 90 %, load > 2/core | critical | hourly while high, one recovery |
| Public 5xx rate | same script, from the Caddy access log: ≥ 5 % of requests and ≥ 20 failures in 5 min | critical | hourly while high, one recovery |
| TLS expiry (VM check) | same script, ≤ 14 days | critical | hourly while true |
| Postgres size | same script, ≥ `PG_WARN_MB`; also `cost_guard` and the KPI digest | critical / costs / kpis | hourly / per day |

An off-VM monitor (UptimeRobot free, 5 min) also watches the public URLs; until a Slack incoming webhook
is added it notifies by email. `POST /api/v1/ops/uptime-hook` (`UPTIME_HOOK_TOKEN`) accepts webhooks from
any monitor.

## Silencing

- Everything from API/worker: unset `SLACK_BOT_TOKEN` (or one `SLACK_CHANNEL_*`) and restart.
- Repeats: raise `SLACK_DEDUP_SECONDS`, lower `SLACK_MAX_PER_MINUTE` (20 per channel).
- Thresholds: `SLACK_SIGNUP_SPIKE_PER_HOUR`, `SLACK_AUTH_FAILURE_BURST`, `COST_*`, `WORKER_HEARTBEAT_STALE_SECONDS`.
- A scheduled check: remove it from `beat_schedule` in `app/worker/celery_app.py`.
- GlitchTip: disable the project alert or resolve/mute the issue. Uptime Kuma: pause or maintenance window.
- Deploy messages: delete repo variable `SLACK_CHANNEL_DEPLOYS`.

## Access to the ops tools

The public error-report host (`ERRORS_HOST` in `infra/docker/Caddyfile`) accepts only the Sentry ingest
paths, answers `robots.txt` with `Disallow: /` and sends `X-Robots-Tag: noindex, nofollow` on every reply. The
web app does not load the error reporter for known crawlers (`apps/web/src/lib/crawler.ts`), so search
engines neither fetch the SDK nor discover the host.

GlitchTip (`127.0.0.1:8001`) and Uptime Kuma (`127.0.0.1:3001`) listen on the VM's loopback only. Reach
them through an SSH tunnel; admin passwords are `GLITCHTIP_ADMIN_PASSWORD` and
`UPTIME_KUMA_ADMIN_PASSWORD` in Infisical.

## Known gaps

1. Browser error DSNs (`GLITCHTIP_DSN_WEB`, `GLITCHTIP_DSN_ADMIN`) need a public ingest hostname routed
   through Caddy.
2. Dedup and rate limits are per process; a restart can repeat an alert once.
3. Audit-driven alerts fire on flush; a request that later rolls back can alert on a change that did not persist.

## GitHub repository watch (added 2026-11-27)

`ops/vm/github-watch.py` runs every 5 minutes on the VM (`rap-github-watch.timer`) with a fine-grained,
read-only GitHub token (`/opt/rap/github-watch.env`, root-only, expires every 90 days). It posts to Slack
#security: HIGH alerts for workflow-file changes, known attack file/branch/commit patterns, new deploy keys,
webhooks, collaborators or Actions secrets, a repo made public, Actions re-enabled, new or vanished repos;
INFO for every push and branch create/delete. A GitHub outage of over an hour is reported once.
Renew the token before it expires (GitHub → Settings → Developer settings → Fine-grained tokens,
"rap-security-watch (read-only)") and replace the value in `/opt/rap/github-watch.env`.

## VM security watch (added 2026-11-28)

`ops/vm/security-watch.py` (env `/opt/rap/github-watch.env`):
- `rap-security-ssh.timer` (every 5 min): Slack #security on SSH logins from outside the home ranges
  (`TRUSTED_SSH_PREFIXES` in the env file only, never in the repo; unset means every login is reported),
  50+ failed logins from one address, and any change to `authorized_keys`, `/etc/passwd`, sudoers,
  `sshd_config`, `sshd_config.d/*` or `fail2ban/jail.d/*`.
- `rap-security-weekly.timer` (Mondays 08:00 Berlin): failed/successful SSH logins, open Dependabot alerts,
  watch-token expiry, last backup, disk, TLS certificate days left, pending OS security updates.
Uptime Kuma already checks web/API/admin every 60 s with certificate-expiry alerts to #alerts-critical.

## VM SSH hardening (applied 2026-12-24)

Baseline on the production VM, on top of key-only SSH. Re-apply it when the VM is rebuilt.

- `/etc/ssh/sshd_config.d/00-hardening.conf` (the `00-` prefix makes it win over later drop-ins):
  `PermitRootLogin no`, `MaxAuthTries 3`, `GSSAPIAuthentication no`, `PasswordAuthentication no`,
  `KbdInteractiveAuthentication no`. Check with `sudo sshd -t` before reloading `sshd`, and keep a
  second session open until a new login works.
- fail2ban: packages `fail2ban-server`, `fail2ban-firewalld` and `fail2ban-selinux`, installed from
  the `ol9_developer_EPEL` repository enabled only for that install (`dnf --enablerepo=ol9_developer_EPEL`;
  the repository stays disabled afterwards). Jail `/etc/fail2ban/jail.d/sshd.local`: `[sshd]` with
  `enabled = true`, `backend = systemd`, `maxretry = 5`, `findtime = 10m`, `bantime = 1h`.
  Status: `sudo fail2ban-client status sshd`; lift a ban: `sudo fail2ban-client set sshd unbanip <address>`.
- The SSH watch above still reports logins, failures and any change to `sshd_config`.

## Error tracking: Sentry (sentry.io)

Decision 2026-12-06: errors move from self-hosted GlitchTip to sentry.io (free Developer plan, no card).
GlitchTip keeps running for two weeks as a fallback, then is removed from `docker-compose.ops.yml`.

| App | SDK | DSN source |
|---|---|---|
| API + worker | `sentry_sdk` (`app/main.py` `init_sentry`; no PII, no local variables) | `SENTRY_DSN` in Infisical `INFISICAL_VM_PATH` → `/opt/rap/.env` via `ops/vm/render-env.sh` |
| Web | `@sentry/nextjs` (client, server, edge, `app/global-error.tsx`) | `SENTRY_DSN_WEB` in Infisical `INFISICAL_AUTOMATION_PATH`, baked in at build by `ops/deploy/manual-deploy.sh`; CSP `connect-src` follows the DSN host |
| Staff console | `@sentry/browser` (`apps/admin/src/app/ErrorReporting.tsx`; query strings stripped) | `SENTRY_DSN_ADMIN` in Infisical `INFISICAL_AUTOMATION_PATH`, build arg |

Every SDK is a no-op without a DSN. Releases are tagged with the git SHA.

### Owner setup (one time)
1. Create a sentry.io account (Developer plan; no card), organisation, and three projects: `api` (Python/FastAPI),
   `web` (Next.js), `admin` (Browser JavaScript). Pick the EU data region.
2. Put the three DSNs into Infisical: `INFISICAL_VM_PATH` `SENTRY_DSN` (api), `INFISICAL_AUTOMATION_PATH` `SENTRY_DSN_WEB`, `SENTRY_DSN_ADMIN`.
3. Use a Sentry **internal integration** with webhooks targeting
   `https://api.remoteaiplatform.com/api/v1/ops/sentry-webhook`. Store its signing secret as
   `SENTRY_WEBHOOK_SECRET` in Infisical `INFISICAL_VM_PATH`; never put it in the URL or browser bundle.
   Subscribe to issue-created/regression events and event alerts available on the current plan.
   The API verifies `Sentry-Hook-Signature`, then sends a compact summary to `#alerts-errors`.
   The official Sentry Slack integration requires a paid Team plan (observed in the dashboard
   on 2026-12-12); do not start a trial or upgrade under the no-cost requirement.
4. Configure project alert rules for new issues and regressions, and an error-volume rule if the
   current plan supports it. Verify the signed webhook reaches the API and the intended Slack channel.
   SDK ingestion alone does not establish alert delivery.
5. Then run `ops/vm/render-env.sh` and `ops/deploy/manual-deploy.sh` (Claude can do both).

Verified 2026-12-12: the `remote-ai-platform` organisation contains `api`, `web` and `admin`
projects, and the production API has a Sentry EU ingest host and a configured webhook secret.
End-to-end Slack delivery still needs separate evidence before this integration is considered complete.
