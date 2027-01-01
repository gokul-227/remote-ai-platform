# Documentation

Everything about building and running Remote AI Platform lives here. This repository is public: these
docs contain no secrets, personal data or account identifiers. Settings are referred to by their
**Infisical secret name**; values live only in Infisical.

Generated, never hand-edited: [`architecture/`](architecture/) (diagrams + models, `make docs-sync`) and
[`api/`](api/) (OpenAPI). CI fails when they drift (`make docs-check`).

Member instructions start at the [member guide](product/member-guide.md); staff use the [staff console manual](operations/staff-console.md).

| Area | Documents |
| --- | --- |
| Overview | [architecture.md](architecture.md) |
| Operations | [deploy](operations/deploy.md) · [rollback](operations/rollback.md) · [backups and restore](operations/backups-restore.md) · [server rebuild](operations/server-rebuild.md) · [incident runbook](operations/incident-runbook.md) · [monitoring and alerts](operations/monitoring-and-alerts.md) · [Slack: alerts and /rap](operations/slack.md) · [job imports](operations/job-imports.md) · [secrets and config](operations/secrets-and-config.md) · [sign-in providers](operations/auth.md) · [free-tier limits and costs](operations/free-tier-limits.md) · [billing (paid features)](operations/billing.md) · [cut-over history](operations/cutover-history.md) · [support](operations/support.md) · [operations cadence](operations/cadence.md) · [Google Contacts invite](operations/google-contacts.md) · [LinkedIn sign-in](operations/linkedin-signin.md) · [staff console manual](operations/staff-console.md) · [data retention](operations/data-retention.md) · [Cloudflare edge cache](operations/cloudflare-cache.md) |
| Member guides | [member guide](product/member-guide.md) · [home and feed](product/home-and-feed.md) · [network](product/network.md) · [jobs](product/jobs.md) · [work](product/work.md) · [messages](product/messages.md) · [notifications](product/notifications.md) · [workspace](product/workspace-guide.md) · [AI assistant](product/ai-assistant.md) · [account](product/account.md) · [help and support](product/help-and-support.md) |
| Development | [local setup](development/local-setup.md) · [testing](development/testing.md) · [end-to-end](development/e2e.md) · [migrations](development/migrations.md) · [conventions](development/conventions.md) |
| Product | [features](product/features.md) · [feature visibility audit](product/feature-audit.md) · [job ingestion and sources](product/job-ingestion.md) · [privacy and data handling](product/privacy-and-data.md) · [community content](product/community-content.md) |
| Analytics | [event taxonomy and privacy](analytics/EVENTS.md) · [PostHog setup checklist](analytics/POSTHOG_SETUP.md) · staff Growth screen ([console manual](operations/staff-console.md#growth)) |
| Decisions | [ADR log](decisions/README.md) · [companion repo absorbed](decisions/internal-repo-absorbed.md) |
| Design | [image sources](design/IMAGE-SOURCES.md) · [enterprise foundations](design/enterprise-foundations.md) |
| Research | [competitor research](research/competitors.md) |

Production in one line: one Oracle Cloud VM running docker compose, Cloudflare in front for DNS and
proxy, Oracle Object Storage for files and backups, Brevo for email, WorkOS for sign-in (Supabase Auth
being retired), Slack for every alert, Infisical for every secret. There is no dev environment.
