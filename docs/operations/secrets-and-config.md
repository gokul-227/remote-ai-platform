# Secrets and configuration

**Infisical is the only source of secrets.** Nothing secret goes in this repository, in docs, in chat or
on a command line. This page lists setting **names** only. Full list with defaults:
`apps/api/app/core/config.py`; VM compose names: `infra/docker/.env.prod.example`.

## Private configuration

Get the folder variables from the private ops notes. Set INFISICAL_APP_PATH,
INFISICAL_VM_PATH and INFISICAL_AUTOMATION_PATH to the approved absolute paths.
Set VM_USER, VM_HOST and VM_SSH_KEY_FILE locally. Verify the SSH host key independently.

`ops/vm/render-env.sh` merges `INFISICAL_APP_PATH` then `INFISICAL_VM_PATH` (later wins), drops `DATABASE_URL`, `REDIS_URL`,
`CELERY_*` (compose owns them), keeps `POSTGRES_PASSWORD` and image tags from the VM, and installs
`/opt/rap/.env` (mode 600). Values are never printed. The ops stack reads `/opt/rap/ops/ops.env`; backups
read `/opt/rap/backup.env` (root only).

## Setting names by area

| Area | Names |
| --- | --- |
| Runtime | `APP_ENV`, `DEBUG`, `APP_URL`, `API_URL`, `FRONTEND_URL`, `ADMIN_URL`, `CORS_ORIGINS`, `WEB_CONCURRENCY`, `API_PUBLIC_HOST`, `EDGE_ENABLED` |
| Images | `RAP_IMAGE`, `WEB_IMAGE`, `ADMIN_IMAGE`, `CADDY_IMAGE` |
| Database | `POSTGRES_PASSWORD`, `RAP_DATABASE_URL`, `DATABASE_POOL_*`, `DATABASE_SIZE_BUDGET_MB` |
| Edge | `CLOUDFLARE_API_TOKEN` (DNS edit, for Caddy DNS-01) |
| Sign-in | `WORKOS_CLIENT_ID`, `WORKOS_API_KEY`, `WORKOS_ISSUERS`, `WORKOS_AUTHORIZE_URL`, `AUTH_PRIMARY_PROVIDER`, `AUTH_ACCEPT_SUPABASE`; transitional `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`; OAuth `GOOGLE_OAUTH_CLIENT_ID/SECRET`, `GITHUB_CLIENT_ID/SECRET`, `MICROSOFT_OAUTH_CLIENT_ID` |
| Storage | `STORAGE_PROVIDER`, `MINIO_ENDPOINT`, `MINIO_PUBLIC_ENDPOINT`, `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY`, `MINIO_SECURE`, `MINIO_BUCKET_RESUMES`, `MINIO_BUCKET_ASSETS`, `MINIO_BUCKET_DELIVERABLES`, `FILES_BUCKET`, `FILES_MAX_UPLOAD_MB`, `FILES_USER_QUOTA_MB`, `FILES_TRASH_RETENTION_DAYS`, `OCI_S3_*` (usage metering) |
| Email | `EMAIL_PROVIDER`, `BREVO_API_KEY`, `EMAIL_FROM_ADDRESS`, `EMAIL_FROM_NAME`, `SUPPORT_EMAIL` |
| AI | `AI_FREE_TIER_CHAIN`, `GROQ_API_KEY`, `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `CEREBRAS_API_KEY`, `MISTRAL_API_KEY`, `AI_FREE_CALLS_PER_WEEK`, `AI_GLOBAL_DAILY_TOKENS` |
| Job sources | `USAJOBS_AUTH_KEY`, `THEMUSE_API_KEY`, `ADZUNA_APP_ID`, `ADZUNA_APP_KEY`, `ADZUNA_LICENSE_CONFIRMED`, `JOOBLE_API_KEY`, `WORKINGNOMADS_PERMISSION_CONFIRMED`, `GREENHOUSE_BOARDS`, `LEVER_BOARDS`, `ASHBY_BOARDS`, `SMARTRECRUITERS_COMPANIES` |
| Search | `GOOGLE_INDEXING_CREDENTIALS_B64`, `INDEXNOW_KEY` |
| Push | `WEB_PUSH_VAPID_PUBLIC_KEY`, `WEB_PUSH_VAPID_PRIVATE_KEY`, `WEB_PUSH_SUBJECT` |
| Contacts invites | `INVITE_SIGNING_KEY`, `CONTACT_INVITES_PER_DAY` |
| Anti-spam caps (per member, 24 h) | `CONNECTION_REQUESTS_PER_DAY` (default 100), `COLD_CONVERSATIONS_PER_DAY` (default 50; people messaged who have not replied) |
| Organisation invites (per organisation, 24 h) | `ORG_INVITES_PER_DAY` (default 50; every invite attempt counts) |
| Alerts and `/rap` | `SLACK_BOT_TOKEN`, `SLACK_SIGNING_SECRET`, `SLACK_CHANNEL_*` (11: + `PAYMENTS`, `KPIS`, `SEO`), `SLACK_LINK_CODE_MINUTES`, `SLACK_CONFIRM_MINUTES`, `SLACK_KPI_DIGEST_ENABLED`, `SLACK_DEDUP_SECONDS`, `SLACK_MAX_PER_MINUTE`, `SLACK_OPS_ENABLED`, `SLACK_DRY_RUN`, `SLACK_AUTH_FAILURE_BURST`, `SLACK_SIGNUP_SPIKE_PER_HOUR`, `SLACK_AI_FAILURE_BURST`, `SLACK_QUEUE_BACKLOG`, `SLACK_QUEUE_BACKLOG_MINUTES`, `SLACK_USER_MILESTONE_STEP`, `UPTIME_HOOK_TOKEN`, `COST_*` (thresholds are defaults; staff override them per event, see [slack.md](slack.md#event-policies-staff-console)) |
| Slack for organisations | `SLACK_CONNECT_ENABLED`, `SLACK_CONNECT_CLIENT_ID`, `SLACK_CONNECT_CLIENT_SECRET`, `SLACK_CONNECT_SIGNING_SECRET`, `SLACK_CONNECT_ENCRYPTION_KEY`, `SLACK_CONNECT_REDIRECT_URL`, `SLACK_CONNECT_STATE_MINUTES`, `SLACK_CONNECT_REPLAY_SECONDS` (off until the app is registered; see [slack.md](slack.md#slack-for-organisations-customer-app)) |
| Analytics ([EVENTS.md](../analytics/EVENTS.md)) | `POSTHOG_KEY` (alias `POSTHOG_KEY_RAP`), `POSTHOG_HOST`, `ANALYTICS_ID_SALT`, `POSTHOG_TIMEOUT_SECONDS`, `VIEW_HASH_SECRET` (member view counts) |
| Errors | `SENTRY_DSN` (= `GLITCHTIP_DSN`), `GLITCHTIP_DSN_WEB`, `GLITCHTIP_DSN_ADMIN`, `GLITCHTIP_SECRET_KEY`, `GLITCHTIP_DB_PASSWORD`, `GLITCHTIP_ADMIN_PASSWORD`, `UPTIME_KUMA_ADMIN_PASSWORD` |
| Backups | `BACKUP_PASSPHRASE`, `BACKUP_REPORT_TOKEN`, `BACKUP_REPORT_URL`, `ARCHIVE_BUCKET`, `ARCHIVE_KEEP`, `BACKUP_ENVIRONMENT` |
| Payments (off) | `MARKETPLACE_PAYMENTS_ENABLED`, `PAYMENT_PROVIDER` |
| Billing ([billing.md](billing.md)) | `BILLING_ENABLED`, `STRIPE_TAX_ENABLED`, `BILLING_FREE_TEAM_SEATS`, `BILLING_REFERRAL_MAX_ATTEMPTS`, `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET`, `BILLING_FREE_PROPOSALS_MONTHLY`, `BILLING_SPONSORED_DEFAULT_CPC_CENTS`, `BILLING_REFERRAL_CREDIT_CENTS`, `BILLING_MESSAGE_REFUND_DAYS` |

## GitHub

Secrets: `VM_SSH_KEY`, `SLACK_BOT_TOKEN`. Variables: `VM_HOST`, `VM_SSH_KNOWN_HOSTS`, `VM_SSH_USER`,
`VM_EDGE_LIVE`, `SLACK_CHANNEL_DEPLOYS`, `SLACK_OPS_ENABLED`, `SLACK_DRY_RUN` (optional), `AUTH_PROVIDER`. Browser-public values are variables, never secrets.

## Rotation

Rotate at the provider, update Infisical, run `render-env.sh`, recreate the services, revoke the old
value. Any value ever pasted into a chat, issue or log counts as leaked.

## Browser push and job imports

Browser subscriptions are checked at registration and delivery. Review any additional push provider before adding its exact DNS name to WEB_PUSH_EXTRA_HOSTS. Never add user-controlled domains. Check provider coverage before rollout because the worker revokes unsupported subscriptions.

Job board, seed and government feed redirects must stay on the original origin. Configure a reviewed canonical URL when a provider moves.
