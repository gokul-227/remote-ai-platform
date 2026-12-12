# Product overview (Phase 0 discovery, 2026-12-06)

Remote AI Platform is a live social-professional platform for remote work (200+ members). One member
account can do everything (roles `ENGINEER` and `COMPANY` both mean "member"); staff (`ADMIN`) use a
separate console. Evidence: `CLAUDE.md`, `apps/api/app/core/deps` (`require_role`), `apps/web/src/figma/rap_shell.tsx`.

## Surfaces
| Surface | Where | Users |
|---|---|---|
| Public site (SSR, SEO) | `apps/web/src/app/*` — job pages, remote-jobs hubs, people/company/post pages, legal, help, pricing | Visitors, search engines |
| Member app (client, hash-routed) | `apps/web/src/figma/*` — 69 registered routes in 7 sections (recounted 2026-12-12; auth/public routes are separate) | Members |
| Staff console | `apps/admin` — 37 screens in 9 sections | Staff |
| API | `apps/api` — 35 domains, ~480 endpoints, 93 migrations | All |

## Seven member sections (`catalog` in `rap_shell.tsx`)
Home (overview, feed, assistant) · Network (profile, connections, people, companies, communities, events) ·
Messages (chats, channels, meetings, calls) · Jobs (search, saved, tracker, hiring, talent matching) ·
Work (freelance projects, proposals, contracts, deliverables, payments, reviews) · Workspace (boards,
backlog, timeline, docs/sheets/slides, files, repositories, code review, browser) · Account (settings,
billing, security, notifications, privacy, apps, help, support).

## Personas served
Visitor, job seeker, professional, freelancer, hirer/company, team member, community member, project
lead, staff/operator — see `USER_WORKFLOW_MAP.md`.

## Constraints that shape any redesign
- Payments: money movement gated off (`MARKETPLACE_PAYMENTS_ENABLED`); billing (Stripe) live per owner.
- Copy rules enforced by `claims.test.ts` (no escrow claims, "professional" not "engineer").
- Auth migrating Supabase → WorkOS; do not touch during UI work.
- Single Oracle VM production, manual deploys; no staging environment (`CLAUDE.md`).
