# Feature completeness matrix

Status legend: **W** implemented & working (route + API + tests) · **D** implemented but defective ·
**P** partial · **U** UI-only/placeholder · **N** not implemented · **?** unable to verify (needs a live signed-in walk).
Phase 0 is source-based; statuses marked W rely on unit/E2E tests existing, not a live production walk.

| Area | Feature | Status | Evidence / note |
|---|---|---|---|
| Public | SEO job pages, hubs, sitemap | W | `app/remote-jobs/*`, `sitemap.test.ts`, `seo-ssr.spec.ts` |
| Auth | Email code / OAuth sign-in | W/P | Supabase→WorkOS migration in progress; Google OAuth client deleted earlier (owner to recreate) |
| Home | Overview, feed, assistant dock | W | `rap_start.tsx`, `home.test.tsx`, `feed_interactions.test.tsx` |
| Network | Connections, invitations, PYMK, endorsements, follow company | W | network/endorsements domains, `company_follow.test.tsx` |
| Network | Communities, moderation, private access | W | groups domain, `GroupModeration.tsx` |
| Network | Events | W | `events.test.tsx`, `events.spec.ts` |
| Messages | Chats, edit/react | W | social domain |
| Messages | Channels, threads, attachments, search | W | `ChannelSearch.test.tsx`, `channel-history.spec.ts` |
| Messages | Meetings (schedule, waiting room), calls | P | WebRTC with free STUN only (no TURN) → fails behind strict NAT; Jitsi fallback |
| Jobs | Search, filters, saved, saved searches | W | `job_filters.test.tsx`, `job-filters.spec.ts` |
| Jobs | AI match + explanations | W | matching domain |
| Jobs | Applications tracker | W | applications domain |
| Jobs | Hiring: post, applicants, talent matching | W | requires organisation page; 404→empty-state handling |
| Work | Browse/proposals/contracts/deliverables | W | contracts lifecycle tests |
| Work | Payments / payouts | U (gated) | `MARKETPLACE_PAYMENTS_ENABLED` off; UI must not imply escrow (`claims.test.ts`) |
| Work | Reviews & ratings | P | tab of Proposals & offers, not its own screen (feature-audit.md) |
| Workspace | Boards, backlog/sprints, timeline | W | `projects.planning.test.tsx` |
| Workspace | Docs / Sheets / Slides (+xlsx, formulas, collab) | W/P | large surface, `office*.test.ts`; real-time collab depth `?` |
| Workspace | Files, sharing, previews | W | `files.spec.ts` |
| Workspace | GitHub connect, code review | P | OAuth connect; no GitHub App |
| Workspace | In-app browser | P | sandboxed; limited by framing rules of target sites |
| Account | Settings, notifications, push | W/? | Firebase push depends on owner project |
| Account | Billing & plans | W | Stripe live per owner; `billing.spec.ts` |
| Account | Privacy export / delete | W | `privacy.spec.ts`, retention rules |
| Account | Help center, support tickets | W | support domain |
| Admin | All 37 console screens | W/? | `staff-console.spec.ts`; per-screen depth `?` |
| Platform | Search (global) | P | single endpoint `search` domain (1 route) |
| Platform | i18n / localisation | N | English only |
