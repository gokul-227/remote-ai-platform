# Feature inventory

Phase 0 deliverable. Updated 2026-12-12 on branch `transformation/end-to-end`
(based on `integrate/polish-20261212` at `d5631c3`).

**How this was built.** The feature list is the repository's own catalog
(`tools/architecture/product.yaml`, which the architecture sync already forces every screen and
API router into). Endpoint counts come from the live FastAPI route table, not from documentation:

```bash
cd apps/api && .venv/bin/python ../../tools/transformation/feature_inventory.py
```

Every one of the 509 mounted endpoints (method + path) belongs to a catalog feature; none is
orphaned. The 73 hash routes in `apps/web/src/figma/App.tsx` (`REG`) are all assigned to a feature.
Earlier route-level detail is in `docs/product-audit/FRONTEND_ROUTE_INVENTORY.md`,
`BACKEND_DOMAIN_MAP.md` and `DATABASE_RELATIONSHIP_MAP.md`; this file does not repeat them.

## Generated: features, screens and endpoints

Access classes come from each route's dependency tree: *member* = signed in, *admin* =
`require_role(ADMIN)` (staff scope is checked on top, `admin/staff.py`), *optional* = anonymous
allowed with a richer signed-in response, *public* = anonymous. "Backend test files" is a
file-name match only; it shows where tests exist, not coverage.

| Feature | Screens (hash routes) | API ids | Endpoints (member/admin/optional/public) | Backend test files (name match) |
|---|---|---|---|---|
| Sign-in & onboarding | #onboarding, #settings, #notifysettings, #security, #privacydata, #apps | auth, auth.workos, auth.mfa | 20 (13/0/0/7) | 9 |
| Professional profiles | #profile, #dash, #engineer, #engineers | engineers, endorsements, analytics.views | 13 (9/0/2/2) | 3 |
| Job discovery | #jobs, #jobdetail, #saved, #search, #companies, #company | jobs, jobs.preferences, jobs.saved_searches, saved_jobs, search, seo | 29 (13/1/5/10) | 36 |
| AI matching | #recs, #ride, #freelancework | matching | 4 (4/0/0/0) | 2 |
| Organisation hiring | #codash, #cojobs, #postjob, #candidates, #talent, #coprofile | companies, companies.members | 18 (15/0/2/1) | 4 |
| Applications | #applications | applications | 11 (11/0/0/0) | 2 |
| Network & messaging | #network, #invitations, #suggestions, #messenger, #channels, #meetings, #calls, #notifications | network, network.contacts, notifications, meetings, channels | 72 (69/0/0/3) | 10 |
| Community | #home, #feed, #groups, #group, #events | social, social.admin, groups, events | 54 (36/11/4/3) | 8 |
| Contracts & payments | #contracts, #contractsign, #earnings, #copayments | contracts, payments, deliverables | 23 (22/0/0/1) | 6 |
| Paid plans & billing | #billing | billing, billing.admin | 34 (18/11/1/4) | 3 |
| Projects & delivery | #workspace, #project, #projects, #backlog, #timeline, #taskmarket, #submissions, #worklog, #work, #files, #sharedfile, #docs, #sheets, #slides, #repos, #browser | projects, projects.demos, documents, files, github, browser, browser.library | 126 (123/0/0/3) | 12 |
| Reviews, trust & quality | #reviews, #quality | trust, quality | 12 (6/2/3/1) | 4 |
| AI assistant | #assistant | assistant | 4 (4/0/0/0) | 1 |
| Platform operations & moderation (staff console app) | #admin | social.admin, admin, admin.moderation, admin.operations, admin.portfolio, admin.staff, admin.backup, admin.incident, admin.inventory, admin.sentry_webhook, analytics, health, tasks, slack | 90 (2/72/1/15) | 22 |
| Help & legal | #help, #support, #terms, #privacy, #impressum | support | 9 (5/4/0/0) | 1 |

Route modules not named by any catalog feature (counted by endpoint module, which can
differ from the router id the catalog uses): none

Total mounted endpoints (method+path): 509

## Status per feature

Status vocabulary from the master prompt. "Working" means a browser journey or API test exercises
the feature end to end today; it does not mean the screen has been redesigned.

| Feature | Status | Browser (E2E) evidence | Known defects / gaps | Improvement opportunities |
|---|---|---|---|---|
| Sign-in & onboarding | Working · onboarding **Needs redesign** | `auth-workos`, `journeys`, `navigation` | Passkey sign-in not verified on a real device; dual identity providers during the WorkOS move (ISS-02) | Onboarding completion tracking; one guided first-run path |
| Professional profiles | Working · **Needs redesign** | `journeys` (build profile) | Owner-approved LinkedIn-structured profile and cover upload (migration 097) were in an agent branch that no longer exists; must be redone. Resume parsing runs inline in the request | Move resume parsing to the worker; profile completeness guidance |
| Job discovery | Working | `job-filters`, `jobs-layout`, `public-discovery`, `seo-ssr` | — | Saved-search alerts exist; measure relevance |
| AI matching | Partially working (quality **Unverified**) | `platform` (toggle only) | No evaluation set; match quality has never been measured | Explainable factors exist; add feedback capture and an offline evaluation |
| Organisation hiring | Working | `journeys` (organisation posts a job), `team-audit` | Members without an organisation see 404-backed empty states (ISS-06) | Clear "set up organisation" entry; applicant pipeline states |
| Applications | Working | `journeys` (apply) | — | Application status timeline |
| Network & messaging | Working · calls **Unverified** in real networks | `safety`, `channel-history` | Sending a direct message has no positive E2E; TURN relay not proven from a real browser | Message E2E; call relay acceptance |
| Community | Working · groups **Unverified** | `feed-discovery`, `events` | No group journey test | Group E2E |
| Contracts & payments | Partially working (by design) | none | Money movement is gated off (`MARKETPLACE_PAYMENTS_ENABLED`); owner decided the platform will not hold client→freelancer money. No contract lifecycle E2E | Contract journey E2E; keep payments off |
| Paid plans & billing | Incomplete | `billing` (off and mocked) | Owner decided on exactly five plans; the restructure was in a lost agent branch. Live billing off | Implement the five-plan catalogue behind the existing billing gate |
| Projects & delivery | Working · Workspace **Needs redesign** | `files`, `document-sharing`, `workspace-navigation`, `feature-visibility` | Owner-approved Workspace launcher hub was in a lost agent branch. No two-user collaboration journey | Templates in empty states; collaboration E2E |
| Reviews, trust & quality | Working · **SEC-01** | none | `GET /projects/reputation/{user_id}` returns raw review rows (project and reviewer ids) for anyone signed in | Response model; reviews E2E |
| AI assistant | Unverified (browser) | none | API tests exist; no browser journey | Assistant E2E with a mocked model; action history |
| Staff console | Working | `staff-console`, `operations-console` | Plain-word status labels from the latest polish pass not re-verified by E2E | Analytics/health overviews per Phase 8 |
| Help & legal | Working | `legal-discovery` | — | — |

## Redundancy notes (no removals proposed)

- `ENGINEER` and `COMPANY` roles are one member account (documented in `CLAUDE.md`); both stay.
- `#earnings` and `#copayments` are two views of payments for the same member; keep both routes.
- `browser` view endpoints are retired (always 410) but kept so old links fail safely; keep.
