# Database relationship map

132 tables (`__tablename__` count in `apps/api/app`), 93 Alembic migrations (latest `093_doc_share_links`).
Hub entity is `users` (app-owned role; `user_identities` links Supabase/WorkOS subjects by verified email).

| Cluster | Core tables (domain) | Key relations |
|---|---|---|
| Identity | users, user_identities, sessions/consents (auth) | everything references users.id |
| Profiles | engineers (professional profile), skills, experience (engineers); companies, org members (companies) | profile 1:1 user; company N:M users via membership |
| Jobs | jobs, job_sources, imports/checkpoints (jobs, tasks), saved_jobs, applications, matches (matching) | jobs ← applications → users; matches user×job |
| Social | posts, comments, reactions (social), groups + members (groups), events, connections/invitations (network), endorsements | |
| Messaging | conversations/messages (social/network), channels + threads + attachments (channels), notifications | |
| Collaboration | meetings, participants, calls/signals (meetings); projects, boards, tasks, sprints, work items (projects); documents + share links (documents); files, folders, shares (files) | projects owned by user/company |
| Freelance | contracts, milestones (contracts), deliverables, marketplace tasks/proposals, payments | lifecycle in `contracts/lifecycle.py`; retention blocks account delete |
| Billing | 37 classes: products, prices, subscriptions, purchases, entitlements, webhooks (billing) | Stripe ids |
| Ops/Trust | tasks/runs/dead letters, admin audit, moderation reports, verifications, support tickets, analytics, slack | |

Invariants enforced by tests: export list covers every user-linked table (`auth/export.py`);
migration ids ≤ 32 chars; concurrency tested on PostgreSQL. A full ERD can be regenerated with
`make docs-sync` (`docs/architecture`).
