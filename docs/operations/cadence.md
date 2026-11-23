# Operations cadence

- **Daily:** Slack alert channels (see [monitoring and alerts](monitoring-and-alerts.md)), new GlitchTip
  issues, failed GitHub Actions runs, the support inbox ([support](support.md)).
- **Weekly:** job import health (newest job age, failed/dead runs in *Background processing*), AI usage
  against allowances (staff console), signups → profiles → applications funnel, open reports and tickets.
- **Monthly:** restore drill from the latest backup ([backups and restore](backups-restore.md)); access
  review (GitHub collaborators, Oracle Cloud, Cloudflare, WorkOS, Brevo, Stripe, Slack and Infisical
  members, staff accounts in the app); dependency updates (Dependabot, npm/pip audit); VM disk, memory and
  free-tier usage against [free-tier limits](free-tier-limits.md): warn at 50 %, act at 75 %, escalate at 90 %.
- **Every release:** CI green (including the secret scan), deploy health gate green, `/health/version`
  equals the tested commit ([deploy](deploy.md)).
- **Incidents:** [incident runbook](incident-runbook.md); a blameless note within a week, with the test
  that now covers it.
- **Secrets:** rotate on any exposure immediately, otherwise yearly, in Infisical only. Never paste keys
  into chats, issues or docs.
