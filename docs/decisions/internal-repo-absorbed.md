# The private companion docs repository is absorbed (ADR 016 follow-up)

Date: 2026-11-23. The private companion repository (88 tracked files) was reviewed file by file. Useful
material was rewritten for the current infrastructure (one Oracle VM, Cloudflare DNS/proxy only, WorkOS,
Brevo, Stripe, Slack, Infisical by secret name) and moved here. The companion repository is then archived
with its history kept, read-only.

## Moved

| From (companion repo) | To | Notes |
| --- | --- | --- |
| `transformation/07-community-content.md` | [`docs/product/community-content.md`](../product/community-content.md) | Branch/status notes dropped |
| `transformation/08-google-contacts.md` | [`docs/operations/google-contacts.md`](../operations/google-contacts.md) | Render and dev-environment steps replaced by Infisical + VM env |
| `transformation/09-linkedin-signin.md` | [`docs/operations/linkedin-signin.md`](../operations/linkedin-signin.md) | Supabase provider steps dropped |
| `go-live/support-runbook.md` | [`docs/operations/support.md`](../operations/support.md) | Identity linking via `user_identities`; imports via the console |
| `go-live/operations-cadence.md` | [`docs/operations/cadence.md`](../operations/cadence.md) | Sentry/Render/Supabase/Workers checks replaced |

No scripts were moved: the companion repo's only executable content was two GitHub Actions workflows for
the retired hosting (see below); their current equivalents are `ops/backup` and the VM monitoring.

## Already covered here (not moved)

Architecture, tech stack, CI/CD, background processing, feature list, staff manual, ADRs 001–004,
job sources, backups/restore, incident runbook, monitoring and alerts, WorkOS cut-over and rollback,
secrets, free-tier limits, competitor research (condensed) — see `architecture.md`, `operations/`,
`product/`, `research/` and the [ADR log](README.md).

## Intentionally not moved

| Category | What, in general terms | Why |
| --- | --- | --- |
| Infrastructure-identifying or personal | Session hand-offs, continuation notes, owner provisioning guides, phase audits and checkpoints containing host addresses, account and project identifiers, local machine paths, agent session ids and personal details | Must not be public; the current facts they held are already documented here without identifiers |
| Obsolete (pre-VM hosting era) | Handbook chapters and runbooks for Render, Supabase, Cloudflare Workers, Upstash, Neon, R2, Sentry, Resend and Firebase; the backup and quota-watch workflows built on them; the AWS migration plan; branch-protection JSON snapshots; launch gates and owner checklists from the October launch | Describe infrastructure that no longer exists; history is in [cut-over history](../operations/cutover-history.md) and the ADR log |
| Dated evidence | Test logs, lint baselines, screenshots, REA capture summaries, evidence index, findings register, implementation audits, Figma migration map, release-recovery and guest-experience notes | Point-in-time evidence with no ongoing use; their outcomes are in the code, tests and changelog |
| End-user manuals (professionals, companies) | Step-by-step guides for the September UI and Supabase sign-in | Out of date with the redesigned UI and WorkOS sign-in; rewriting needs a walk-through of the live product |
| Research notes per product and REA research runbooks | Detailed per-product notes and tool-setup records | Condensed into [competitor research](../research/competitors.md); setup records are machine-specific |

The archived repository keeps all of the above in its history for the owner.
