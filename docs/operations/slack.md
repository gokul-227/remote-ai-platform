# Slack: alerts and the `/rap` staff console

Slack is the single point of contact for the platform: every alert lands in a channel, and everything the
staff console (`apps/admin`, `/api/v1/admin/*`) can do can also be done with the `/rap` slash command. The
bot is the existing **RAP Alerts** app; its manifest is [`ops/slack/manifest.yaml`](../../ops/slack/manifest.yaml).

## How `/rap` works

1. Slack posts the command to `POST /api/v1/slack/commands` and button clicks to
   `POST /api/v1/slack/interactions`. Both verify `X-Slack-Signature` with `SLACK_SIGNING_SECRET` and refuse
   timestamps more than 5 minutes off (replays). While the secret is unset every request is refused.
2. The Slack user is mapped to a staff (`ADMIN`) account through the `slack_identities` table. A row is only
   created by redeeming a one-time code generated in the console (**Platform › Integrations › Slack (/rap)**,
   `POST /api/v1/admin/slack/link-code`; valid `SLACK_LINK_CODE_MINUTES`, single use, stored hashed).
   Unlinked, suspended, demoted or other-workspace users get "Not authorised", and `#security` is told.
3. Quick answers (help, link, confirmation prompts) come back inside Slack's 3 seconds. Real work is queued
   on Celery (`slack.run_command`, queue `default`) and the answer is posted to the command's `response_url`.
   If the broker is unreachable the API runs it in-process instead, so `/rap status` still answers when Redis
   is down.
4. Every command calls the same `/api/v1` staff endpoints as the console, in-process, as the linked staff
   member (`app/domains/slack/api.py`). Staff-role scope (`admin/staff.py`), validation and audit are therefore
   identical to the console. Each run also writes a `slack.command` audit row, and every audit row written
   during a Slack call carries `channel: slack` with the staff user as actor.
5. Destructive or monetary commands ("yes" under Confirm) first answer with a **Confirm / Cancel** Block Kit
   prompt. The button carries a token signed with the signing secret, bound to the Slack user who asked and
   valid for `SLACK_CONFIRM_MINUTES`; nobody else can confirm it. Confirming replaces the prompt with the result.
6. `<id|email>` takes a user id or an exact email. `[reason]` is free text recorded in the audit trail
   (default "Slack /rap"). Quote arguments that contain spaces: `/rap sources cron remotive "0 */2 * * *"`.

`/rap help` lists the modules, and `/rap help <module>` shows that module's commands. `/rap link <code>`,
`/rap whoami` and `/rap unlink` manage the link.

## Command reference

This table matches `app/domains/slack/commands.py`. `tests/test_slack_ops.py` fails if a command is missing here.

| Command | What it does | Confirm | Aliases |
| --- | --- | --- | --- |
| `/rap ai actions` | Recent assistant actions |  | `assistant` |
| `/rap ai usage` | AI usage and allowances |  | `ai` |
| `/rap announce create <INFO\|WARNING\|CRITICAL> <title> \| <body>` | Broadcast a banner to every member | yes | `broadcast` |
| `/rap announce end <id>` | Take an announcement down |  |  |
| `/rap announce list` | Announcements |  |  |
| `/rap announce restore <id>` | Put an ended announcement back up |  |  |
| `/rap audit [action prefix]` | Audit log |  | `audit log` |
| `/rap backups` | Last backup and restore check |  | `backups status` |
| `/rap billing entitlements [user id\|email]` | Entitlements |  |  |
| `/rap billing fulfil <purchase id> <queued\|done> [reason]` | Set fulfilment status |  |  |
| `/rap billing grant <user id\|email> <key> [quantity] [days] [reason]` | Grant an entitlement | yes |  |
| `/rap billing plans` | Price list |  | `billing prices` |
| `/rap billing price <plan slug> <price cents> [reason]` | Change a price | yes |  |
| `/rap billing purchases [status]` | Purchases |  |  |
| `/rap billing refund <purchase id> [amount cents] [reason]` | Refund through Stripe | yes |  |
| `/rap billing revenue` | Revenue summary |  | `revenue` |
| `/rap billing revoke <entitlement id> [reason]` | Revoke an entitlement | yes |  |
| `/rap billing subs [status]` | Subscriptions |  | `billing subscriptions` |
| `/rap catalogue` | Service catalogue |  |  |
| `/rap companies list [query]` | Company directory |  |  |
| `/rap contracts list [status]` | Freelancing contracts |  |  |
| `/rap deploy status` | Live git SHA (`/api/version`) and container health; read-only |  | `deploy` |
| `/rap feed block <domain> [reason]` | Block a domain and purge its posts | yes |  |
| `/rap feed hide <item id> [reason]` | Hide an external feed post |  |  |
| `/rap feed reported` | External posts members reported |  |  |
| `/rap feed stats` | External post volume |  |  |
| `/rap feed unhide <item id>` | Show a hidden external feed post |  |  |
| `/rap flags list` | Feature flags and overrides |  |  |
| `/rap flags set <name> <on\|off\|default> [reason]` | Override a feature flag | yes |  |
| `/rap imports deadletters` | Open dead letters |  | `tasks deadletters` |
| `/rap imports failures` | Failing and dead import runs |  |  |
| `/rap imports retry <dead letter id> [reason]` | Retry a dead letter |  |  |
| `/rap imports runs [status]` | Latest import runs |  |  |
| `/rap incidents list [status]` | Incidents |  |  |
| `/rap incidents note <id> <note>` | Add a timeline note to an incident |  |  |
| `/rap incidents open <SEV1-4> <service> <title> [\| description]` | Open an incident |  |  |
| `/rap incidents status <id> <ACKNOWLEDGED\|INVESTIGATING\|MONITORING\|RESOLVED> [reason]` | Move an incident |  |  |
| `/rap integrations` | Integration settings (feature flags view) |  |  |
| `/rap inventory` | Operations inventory |  |  |
| `/rap kpis` | Dashboard KPI cards (users, sign-ups, jobs, imports, revenue, AI) |  |  |
| `/rap jobs delete <job id>` | Delete a listing | yes |  |
| `/rap jobs hidden` | Hidden listings |  |  |
| `/rap jobs hide <job id>` | Hide a listing |  |  |
| `/rap jobs search <query>` | Find listings (hidden ones included) |  |  |
| `/rap jobs unhide <job id>` | Show a hidden listing |  |  |
| `/rap projects list` | Project portfolio |  |  |
| `/rap projects status <project id> <STATUS> [reason]` | Change a project's status | yes |  |
| `/rap projects summary` | Delivery operations summary |  |  |
| `/rap reports dismiss <id> [note]` | Dismiss a report |  |  |
| `/rap reports history` | Decided reports |  |  |
| `/rap reports queue` | Open moderation reports |  | `moderation queue` |
| `/rap reports resolve <id> <HIDE_JOB\|SUSPEND_USER\|REMOVE_POST\|NO_ACTION> [note]` | Resolve a report | yes | `moderation resolve` |
| `/rap security` | Security events (privileged changes) |  |  |
| `/rap seo` | Indexing status and sitemap counts |  | `seo status` |
| `/rap sources boards <name>` | ATS boards of a source |  |  |
| `/rap sources cron <name> "<cron>" [reason]` | Set a source schedule |  |  |
| `/rap sources list` | Job sources, schedule and state |  |  |
| `/rap sources pause <name> [reason]` | Stop scheduling a source |  |  |
| `/rap sources permission <name> <on\|off> [reason]` | Confirm or withdraw a source's permission to import | yes |  |
| `/rap sources resume <name> [reason]` | Resume a source |  |  |
| `/rap sources run <name> [reason]` | Run an import now |  |  |
| `/rap sources validate <name> [reason]` | Validate up to 100 ATS boards |  |  |
| `/rap staff list` | Staff accounts and their roles |  |  |
| `/rap staff roles <id\|email> <role,role> [reason]` | Set staff roles (super_admin only) | yes |  |
| `/rap stats` | Platform totals (console overview) |  | `overview` |
| `/rap status` | API, DB, Redis, worker, queue depth, last deploy SHA |  | `health` |
| `/rap tasks overview` | Background processing: runs, outbox, heartbeats |  |  |
| `/rap tasks runs [status] [task]` | Recent background runs |  |  |
| `/rap tickets list [active\|overdue\|mine\|resolved]` | Support queue |  |  |
| `/rap tickets note <id> <message>` | Internal note |  |  |
| `/rap tickets reply <id> <message>` | Reply to the requester |  |  |
| `/rap tickets status <id> <OPEN\|IN_PROGRESS\|WAITING_ON_USER\|RESOLVED\|CLOSED> [reason]` | Move a ticket |  |  |
| `/rap tickets view <id>` | A ticket and its thread |  |  |
| `/rap usage` | Free-tier usage and limits |  |  |
| `/rap users delete <id\|email>` | Permanently delete an account | yes |  |
| `/rap users find <email or name>` | Search accounts |  |  |
| `/rap users role <id\|email> <ENGINEER\|COMPANY\|ADMIN> [reason]` | Change account role | yes |  |
| `/rap users signout <id\|email> [reason]` | Revoke every session | yes |  |
| `/rap users suspend <id\|email> [reason]` | Suspend and sign out | yes |  |
| `/rap users suspended` | Suspended accounts (restricted) |  |  |
| `/rap users unsuspend <id\|email> [reason]` | Reactivate an account |  |  |
| `/rap users view <id\|email>` | One account, its entitlements |  |  |
| `/rap verifications list` | Identity verification queue |  |  |
| `/rap verifications review <id> <verified\|rejected> [note]` | Decide a verification |  |  |

Console sections and their commands: Dashboard (`status`, `stats`, `kpis`, `deploy status`); Users (`users`, `staff`), Organisations
(`companies list`), Trust (`verifications`); Safety (`reports`, `users suspended`); Marketplace (`jobs`,
`sources`, `imports`, `tasks`, `contracts list`); Delivery (`projects`); Billing (`billing`); Support
(`tickets`); AI (`ai`); Platform (`flags`, `integrations`, `announce`/`broadcast`, `status`, `incidents`,
`inventory`, `catalogue`, `backups`, `usage`, `seo`); Compliance (`audit`, `security`).

## Interactive alerts

Alerts can carry buttons. `/slack/interactions` handles them with the same identity and scope rules as `/rap`:

| Alert | Buttons |
| --- | --- |
| Job import failing (`#job-imports`) | Run now · Pause source · Acknowledge |
| Task moved to dead letters (`#alerts-critical`) | Retry · Acknowledge |

Failure alerts are grouped so they stay useful: a failing import posts **once per source per hour**, with the
reason (for example `HTTPStatusError 429`, `RemoteProtocolError`, `ValidationError (title: string_too_short)`)
and how many runs of that source failed in the hour; dead letters post once per task per hour. The grouping key
is held in Redis, so every worker process shares it. Retries are logged as warnings, not errors. Every
failure still appears in the console and in the **daily import digest** (07:00 UTC, `#job-imports`): runs by
status, jobs saved per source and import health per source (runs ok / failed and the latest reason).

Imports themselves retry transient upstream errors (dropped connections, timeouts, 429 and 5xx, honouring
`Retry-After`) before failing, keep what a checkpointed sweep (Bundesagentur, JobTech) already fetched when
the upstream drops mid-sweep, and skip a single malformed posting instead of failing the whole source.

**Acknowledge** posts "Acknowledged by @user" in the channel and writes `slack.alert.ack` to the audit log. A
button that maps to a confirm-type command asks for confirmation first. To add buttons in code, use
`slack.post(..., actions=slack.alert_buttons(slack.button(label, "rap_alert", "cmd:<rap command>")))`.

## Channel map

| Channel | Setting | What arrives |
| --- | --- | --- |
| `#alerts-critical` | `SLACK_CHANNEL_ALERTS_CRITICAL` | Health DOWN/DEGRADED, stale worker/scheduler, dead letters, missed/failed backups, incidents, Uptime Kuma (uptime, TLS), and from `ops/vm/slack-health.sh`: VM disk/memory/CPU, TLS expiry, Postgres size |
| `#alerts-errors` | `SLACK_CHANNEL_ALERTS_ERRORS` | GlitchTip new issues (through the relay), Stripe Tax off |
| `#deploys` | `SLACK_CHANNEL_DEPLOYS` (repo variable) | Deploy, CI, API image, CodeQL and Release runs (`deploy-notify.yml`) |
| `#backups` | `SLACK_CHANNEL_BACKUPS` | Every backup/restore report, missed backups |
| `#job-imports` | `SLACK_CHANNEL_JOB_IMPORTS` | Import failures (with buttons), board discovery, daily import summary |
| `#signups` | `SLACK_CHANNEL_SIGNUPS` | Hourly signup spikes only; fallback for `#payments`, `#kpis`, `#seo` |
| `#security` | `SLACK_CHANNEL_SECURITY` | Role/staff/flag changes, session revocations, rejected-token bursts, non-staff accounts on staff endpoints, refused `/rap` users |
| `#costs` | `SLACK_CHANNEL_COSTS` | Free-tier usage, Postgres size included, at 70 % / 90 % |
| `#seo` | `SLACK_CHANNEL_SEO` | Weekly Search Console report (Mondays 07:30 UTC) |
| `#payments` | `SLACK_CHANNEL_PAYMENTS` | New purchases, invoices paid, new and cancelled subscriptions, failed payments, refunds, Stripe Tax off |
| `#kpis` | `SLACK_CHANNEL_KPIS` | Daily digest at 07:05 UTC: users, sign-ups, jobs live, imports, active subscriptions, revenue, Postgres size |

### Shared portfolio workspace

The owner's workspace has six shared channels. Point several settings at the same channel id:

| Portfolio channel | RAP settings |
| --- | --- |
| `#portfolio-incidents` | `SLACK_CHANNEL_ALERTS_CRITICAL`, `SLACK_CHANNEL_ALERTS_ERRORS`, `SLACK_CHANNEL_BACKUPS`, `SLACK_CHANNEL_JOB_IMPORTS`, `SLACK_CHANNEL_COSTS` |
| `#portfolio-deployments` | `SLACK_CHANNEL_DEPLOYS` (GitHub repository variable) |
| `#portfolio-security` | `SLACK_CHANNEL_SECURITY` |
| `#portfolio-growth` | `SLACK_CHANNEL_SIGNUPS`, `SLACK_CHANNEL_KPIS`, `SLACK_CHANNEL_SEO`, `SLACK_CHANNEL_PAYMENTS` |
| `#portfolio-support` | `SLACK_CHANNEL_SUPPORT` |
| `#mdp-moderation` | not used by RAP |

Every message starts with `RAP · <severity>`, so RAP's alerts can be told apart in a shared channel.

Senders: API and worker (`app/services/slack.py`, `app/worker/ops.py`), the relay for GlitchTip and Uptime
Kuma (`infra/ops/slack-relay`, `http://slack-relay:8080/<channel>`), GitHub Actions (`deploy-notify.yml`),
the VM timer (`ops/vm/slack-health.sh`) and the backup scripts (`ops/backup`, through
`/api/v1/ops/backups/report`). Full alert catalogue: [monitoring-and-alerts.md](monitoring-and-alerts.md).

## Setup

### 1. Slack app (owner, once)

1. api.slack.com/apps → **RAP Alerts** → **App Manifest** → paste `ops/slack/manifest.yaml` → Save. This adds
   the `/rap` command (`https://api.remoteaiplatform.com/api/v1/slack/commands`), interactivity
   (`https://api.remoteaiplatform.com/api/v1/slack/interactions`) and the `commands` and `chat:write.public` scopes.
2. Reinstall the app to the workspace when Slack asks. If Slack issues a new bot token, update
   `SLACK_BOT_TOKEN` in Infisical.
3. **Basic Information → Signing Secret**: store it in Infisical as `SLACK_SIGNING_SECRET`, let the sync reach
   the VM, re-render `/opt/rap/.env` and restart `api` and `worker`.
4. Create `#payments` and `#kpis` (or pick existing channels), invite RAP Alerts, and put their channel ids in
   Infisical as `SLACK_CHANNEL_PAYMENTS` and `SLACK_CHANNEL_KPIS`. Until then both post to `#signups`.

### 2. Each staff member

Console → Platform › Integrations → **Generate link code** → in Slack run `/rap link ABCD-EFGH`. Check with
`/rap whoami`. Unlink in the console or with `/rap unlink`.

### 3. VM health timer

```bash
sudo cp /opt/rap/repo/ops/vm/systemd/rap-slack-health.service /opt/rap/repo/ops/vm/systemd/rap-slack-health.timer /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now rap-slack-health.timer
sudo systemctl start rap-slack-health.service && journalctl -u rap-slack-health -n 20
```

The thresholds are environment variables of the script (`DISK_WARN_PERCENT` 85, `MEM_WARN_PERCENT` 90,
`LOAD_WARN_PER_CORE` 2.0, `TLS_WARN_DAYS` 14, `PG_WARN_MB` 40000, `TLS_HOSTS`). Override them with
`systemctl edit rap-slack-health.service`. Each alert repeats at most hourly and posts one recovery message.

## External services into Slack

None of these can be set up from the repo. Each one needs the owner in that service's dashboard.

| Service | How | Channel | Owner clicks |
| --- | --- | --- | --- |
| GitHub (PRs, issues, releases, Dependabot/security) | Install the **GitHub app for Slack**, then in the channel run `/github subscribe <owner>/<repo> pulls issues releases deployments reviews` | `#deploys` or a new `#github` | Yes: install and authorise the org |
| Cloudflare (DDoS, origin health, SSL/TLS, DNS) | Notifications → Destinations → **Webhooks**, pointing at a Slack incoming-webhook URL; then add the notifications you want | `#alerts-critical` | Yes. Needs an incoming webhook (see below); which alert types are available depends on the Cloudflare plan |
| Oracle Cloud budget | Budget alert rule → **email** to the channel's email address, or an OCI **Notifications** topic with an HTTPS subscription to a Slack incoming webhook | `#costs` | Yes: create the alert or topic and confirm the subscription |
| Stripe | Money events already reach `#payments` from the API's webhook. For account-level events (payouts, disputes, Radar) use Stripe's Slack app or email notifications forwarded to the channel email | `#payments` | Yes |
| WorkOS | Team email alerts forwarded to the channel email. Rejected tokens and non-staff access already reach `#security` from the API | `#security` | Yes |
| Brevo | Account notifications (quota, blocked sender) to the channel email | `#costs` | Yes |
| UptimeRobot (off-VM) | Slack alert contact (incoming webhook), or a webhook to `/api/v1/ops/uptime-hook` with `UPTIME_HOOK_TOKEN` | `#alerts-critical` | Yes |
| GlitchTip, Uptime Kuma | Already wired through `slack-relay` (`http://slack-relay:8080/errors`, `/critical`) | as listed | Only if not yet set in their UIs |

Slack's "Send emails to this channel" needs a paid Slack plan. On the free plan, add the **Incoming Webhooks**
feature to RAP Alerts and create one webhook per target channel; store the URLs in Infisical, not in the repo.

## Event policies (staff console)

Every API and worker message names an event from `apps/api/app/services/slack_events.py`. The event sets
the channel, the severity in the message header and, for some, a threshold. A test fails if code posts
without a registered event.

- `GET /api/v1/admin/slack-events` lists every event: channel (and whether its id is configured),
  severity, on/off and threshold with defaults and overrides. Events posted outside the API (deploy
  notices, VM health, VM and GitHub security watches) are listed read-only.
- `PUT /api/v1/admin/slack-events/{event}` with `{"enabled": false|true|null, "threshold": n|null,
  "reason": "..."}` switches an event or sets its threshold. `null` returns to the default. Only
  `ops_admin` or `super_admin` can change these. Each change is written to the audit log
  (`slack_event.update`, with before, after and reason) and announced in `#security`. That
  announcement cannot be switched off.
- The defaults come from settings: `SLACK_AUTH_FAILURE_BURST`, `SLACK_SIGNUP_SPIKE_PER_HOUR`,
  `SLACK_AI_FAILURE_BURST` (5 per 10 min), `SLACK_QUEUE_BACKLOG` (50 tasks) with
  `SLACK_QUEUE_BACKLOG_MINUTES` (30), `SLACK_USER_MILESTONE_STEP` (100 members, 0 = off) and
  `COST_WARN_PERCENT`. Overrides live in `slack_event_policies`. The API reloads them every 60 s and
  the worker reloads them on use, at most every 60 s.
- Payment events (`payment.*`) stay quiet while `BILLING_ENABLED` is false, whatever the policy says.
  The relay's `/payments` route is also quiet then.

New producers in this release:

- `security.staff_new_device`: staff sign-in from a browser/OS the account has not used before.
  Version numbers are ignored. Only a hash and a coarse label are stored (`staff_devices`), never
  the IP address. The first device an account uses is recorded without an alert.
- `support.critical`: a SAFETY ticket opened, or a ticket raised to URGENT. Carries ids only.
- `ai.provider_failure`: a burst of requests where every AI provider in the chain failed.
- `queue.backlog`: tasks still queued after the configured number of minutes, checked with the
  heartbeat loop.
- `growth.milestone`: the member count passed a multiple of the step. Posted once with the daily digest.

Digests report real database counts only. Zero is shown as zero. Feedback and enterprise inquiries come
in as support tickets in this product, so the support-ticket count includes them.

## Slack for organisations (customer app)

Status: **built, waiting for Slack app registration.** It is off until the owner registers the app
and sets the secrets below. Until then every endpoint answers 503 and the status says
`configured: false`.

An organisation's owner or admins add **Remote AI Platform** to their own Slack workspace and pick one
channel. RAP then posts three kinds of message there, each of which can be switched off:
`run_completed` (bulk job upload finished, AI project plan ready), `approvals` (work waiting for
approval, approved, changes requested, plan approved) and `team_activity` (invites, joins, role
changes, removals, jobs posted or closed, contract offers, company page edits). A message carries the
kind, the project or organisation name and a link back to RAP. It never contains message bodies,
submission summaries, review notes, member names or email addresses. Mentions are escaped.

- **App:** separate from RAP Alerts. Manifest: `ops/slack/customer-manifest.yaml`. Code: `apps/api/app/domains/slack_connect/`.
- **Scopes:** `incoming-webhook` only. Slack returns a webhook for the chosen channel and a token that
  can only post there. RAP refuses an install that returns any other scope or a webhook outside
  `https://hooks.slack.com/services/`.
- **OAuth:** `POST /slack-connect/organisations/{id}/install` (owner/admin) creates a one-time state,
  bound to that member and that organisation. It is stored as a SHA-256 hash and expires after
  `SLACK_CONNECT_STATE_MINUTES`. Slack redirects to `/slack-connect/callback`, which connects
  nothing: it puts code and state in the URL fragment, and the signed-in member finishes with
  `POST /slack-connect/complete`. That member must own the state and still be owner/admin. Another
  member's state is refused and left unused.
- **Storage:** the token and webhook URL are encrypted with Fernet. The key is derived (HKDF) from
  `SLACK_CONNECT_ENCRYPTION_KEY`. API responses, the audit log and the staff view never include them.
- **Events:** `POST /slack-connect/events`. Each request is checked against
  `SLACK_CONNECT_SIGNING_SECRET` (v0 HMAC) and must be inside a replay window of
  `SLACK_CONNECT_REPLAY_SECONDS` (300 s). Slack event ids are kept for a day so a retried delivery
  is dropped. `app_uninstalled` and `tokens_revoked` revoke that workspace's connections and leave
  every other workspace untouched.
- **Disconnect:** `DELETE /slack-connect/organisations/{id}` calls `auth.revoke` and deletes the
  encrypted secrets. If Slack reports the webhook as gone (`channel_not_found`,
  `channel_is_archived`, `no_service`, `invalid_token`), the connection is revoked the same way.
  Deleting the owner's account (which removes the organisation profile) revokes the token first too.
- **Tenant isolation:** one connection per organisation. Producers look the connection up by the
  organisation that owns the event. A non-member gets 404 and a recruiter or member gets 403.
- **Audit and staff view:** `slack_connect.connected`, `.updated` and `.disconnected` are written to
  the audit log against the organisation. `GET /admin/slack-connections` lists every connection
  (workspace and channel name, status, kinds, last delivery, last error) without secrets.
- **Delivery:** each delivery runs in the background with its own session and is retried up to 3
  times on 5xx, network errors and 429 (when `Retry-After` is 30 s or less). It records
  `last_delivery_at` or `last_error`. `SLACK_OPS_ENABLED=false` and `SLACK_DRY_RUN=true` also stop
  customer delivery.

Secrets (Infisical names, no values in the repo): `SLACK_CONNECT_CLIENT_ID`,
`SLACK_CONNECT_CLIENT_SECRET`, `SLACK_CONNECT_SIGNING_SECRET`, `SLACK_CONNECT_ENCRYPTION_KEY`. Then
set `SLACK_CONNECT_ENABLED=true`. `SLACK_CONNECT_REDIRECT_URL` is optional and must match the
manifest. Tests: `apps/api/tests/test_slack_connect.py`. Slack is fully mocked there.

## Kill switch and dry run

- `SLACK_OPS_ENABLED=false` stops every sender: API and worker posts, `/rap` responses, the relay
  (`200 suppressed`), `infra/ops/slack-notify.sh` (deploy notices, VM health) and the VM and GitHub
  security watches. `/rap` requests themselves are still verified and answered inline.
- `SLACK_DRY_RUN=true` runs the same checks (policy, dedup, rate limit) without contacting Slack. Each
  post that would go out is logged as `Slack dry run` with its channel and event.
- GitHub Actions reads both from repository variables. On the VM they come from `/opt/rap/.env`.
- Delivery is logged as `Slack delivered`, `Slack delivery failed` or `Slack event switched off`,
  with the channel, event and attempt count. A transient failure (network, 5xx, 429 with
  `Retry-After` of 30 s or less) is retried twice with backoff. Dedup and the per-channel rate limit
  are per process. Grouped alerts (imports, dead letters, milestones) use Redis across processes.

## Operations

- **Turn `/rap` off:** clear `SLACK_SIGNING_SECRET` (every request then gets 401) or remove the command from the
  app. Alerts keep working.
- **Remove someone's access:** unlink them in the console, or suspend or demote the account. `/rap` checks the
  account on every command and every click.
- **Audit:** `/rap audit slack.`, or the console audit log filtered by `slack.`.
- **Rotate the signing secret:** regenerate it in Slack, update Infisical, restart. Unclicked confirmation
  buttons stop working, because they are signed with it.

### Support ticket classification

Daily and weekly digests count tickets with the exact subjects `Feedback` and
`Enterprise inquiry` (case insensitive) separately within total support.
Other subjects count only toward total support. Enterprise inquiries trigger
`growth.inquiry` with a ticket reference. No message content is forwarded.
