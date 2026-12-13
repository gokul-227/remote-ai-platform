# Master audit

Phase 0 deliverable, 2026-12-12. Prioritised findings across product, engineering and operations.
Detailed earlier evidence: `docs/product-audit/ISSUE_REGISTER.md` (ISS-01…31). Items marked
**re-verified** were checked against the current code in this session; the rest are carried forward.

Priorities: **P0** critical security / data loss / outage · **P1** major functional or reliability
defect · **P2** important UX, performance or architecture · **P3** polish.

Security details are kept deliberately brief here because the repository is public.

## P0

| ID | Finding | Evidence | Fix | Status |
|---|---|---|---|---|
| A-01 | Production does not yet run the tested authentication and database-access fixes ISS-27–30. | Live `/health/version` and `/api/version` both report `f228c42`; `git merge-base` shows the fixes are not in it (re-verified). | Deploy current `origin/prod` with the manual procedure after the outstanding image build check. | **Resolved 2026-12-12**: `c63dc2a` live, migration 096 at head |

## P1

| ID | Finding | Evidence | Fix | Status |
|---|---|---|---|---|
| A-02 | No automated release gate (Actions disabled by owner decision D-03). A release is only as tested as the person running it remembered. | `.github/workflows/*` disabled; R-02 | One local command running lint, types, API/web/admin tests and generated-doc drift, refusing to pass on any failure; required by the deploy runbook. | **Implemented** `ops/deploy/release-gate.sh`, enforced by `manual-deploy.sh` |
| A-03 | Public documentation describes a security issue that production has not received the fix for. | `docs/product-audit/ISSUE_REGISTER.md` on `prod` | Resolved by A-01; in future, describe security fixes in public docs only after they are deployed. | Process rule added to SECURITY plan (Phase 4) |

## P2

| ID | Finding | Evidence | Fix | Status |
|---|---|---|---|---|
| A-04 | **SEC-01** `GET /projects/reputation/{user_id}` returns raw review rows, including project and reviewer identifiers, to any signed-in member for any user. Ratings/comments are meant to be visible to hirers; the identifiers are not needed (the UI reads only id, rating, comment, date). | `apps/api/app/domains/projects/router.py` `get_reputation`; found by `route_audit.py --idor-triage` (re-verified) | Explicit response shape; identifiers only for the reviewee. Regression test. | **Fixed** `4b6e319` on the branch (not yet deployed) |
| A-05 | Owner-approved redesign items were lost with unpushed agent branches: LinkedIn-style profile with cover upload, Workspace launcher hub, Home/Feed second pass, five-plan billing. | T-05 | Re-implement in Phases 2/7. | NOT STARTED |
| A-06 | 5 of 27 user journeys have no browser test and 11 are partial (messaging, resume parsing, assistant, contracts, notifications, collaboration, calls, GitHub). | USER_JOURNEY_AUDIT.md | Phase 9 E2E backlog. | NOT STARTED |
| A-07 | Resume parsing runs inside the HTTP request with a time budget; slow model providers hold the request. | `CLAUDE.md`; to be measured | Move to the Celery worker with progress polling; preserve the current endpoint contract. | Phase 3/6 |
|  | A-07 update, 2026-12-13. Earlier timing samples grouped unrelated untagged calls. They cannot establish résumé latency. Parser calls now carry the stable key `resume_parser` and version `1`. Measure extraction and request duration separately. Worker migration and progress polling remain open. |  |  |
|  | A-07 done on branch, 2026-12-13 (owner chose to build it now). Upload stores the file, sets `resume_parse_status=processing` with a fresh `resume_parse_token` (migration `099_resume_parse_job`, downgrade drops the columns) and queues `engineers.parse_resume` with only the user id and token (max 2 attempts). The worker reads the object, extracts text and parses within the budget, then re-reads the profile under a row lock (`populate_existing`) and writes only if the token still matches: an older run never overwrites a newer upload (a test reproduces the race and caught a cached-row bug). A run with no result after `RESUME_PARSE_STALE_MINUTES` (10) reads as failed. The run result stores the outcome only. Web: onboarding and profile poll `GET /engineers/me` up to 60 s (`lib/resumeParse.ts`). Upload response fields unchanged; status `processing` added. Migration verified up/down/up on PostgreSQL 16. Not deployed (D-31). |  |  |
| A-08 | Members without an organisation see 404-backed empty states in hiring screens (ISS-06). | feature-audit.md | Explicit "set up an organisation" state. | Phase 2 |
|  | A-08 fixed 2026-12-13: Applicants, Your jobs and Talent matching show "Set up your organisation page first" (with a button to set it up) when the API answers 404 "Create your organisation profile first", instead of a load error (`OrgSetup.tsx`, `org_setup.test.tsx`). |  |  |
| A-09 | Eight frontend modules exceed 1,700 lines (largest 3,401); the app entry pulls Jobs/Profile/Network/Company together (+0.65 MB decoded JS vs landing). | `wc -l apps/web/src/figma/*.tsx`; PERFORMANCE_BASELINE_2026-12-12.md | Split per screen during each page redesign; re-measure. | Phase 2 |
| A-10 | AI match quality has never been measured. | No evaluation data in repo | Evaluation set + feedback capture. | Phase 6 |
|  | A-10 progress 2026-12-13: there is no labelled set; actions are descriptive signals only. "Not relevant" on Matches for you (the status endpoint crashed with a 500 after commit, so it was never used: all 3,362 production matches were still "recommended"; fixed, and statuses are validated). Staff console, AI usage: generated matches / saved or applied / not relevant per score band (`GET /admin/matching/quality`, aggregates only). Test `test_match_quality.py`. Next: read the bands once there is feedback; only then tune weights. |  |  |

## P3

| ID | Finding | Evidence | Status |
|---|---|---|---|
| A-11 | Job filter drawer overlays the page but is exposed as `role="region"`, not a modal dialog (ISS-21). | `apps/web/src/figma/JobFilters.tsx:324` (re-verified) | **Fixed** `080fa18`, `fb3bddb` |
| A-12 | Shared `Tabs` component behaves as toggle buttons, not ARIA tabs. | Handoff note | **Fixed** `29ecb2a` |
| A-13 | Expected 404s (`/engineers/me`, `/matching/*` without a profile) log as console errors (ISS-26). | TD-08 | Phase 3 (contract change needs care) |
|  | A-13 progress 2026-12-13: `GET /auth/me` returns `has_professional_profile`; the web refreshes the cached user once per load and, when it is false, answers `/engineers/me`, `/matching/recommendations` and `/matching/jobs/{id}` locally with the same 404 (no request, no console error). The 404 contract itself is unchanged for other clients. Side fixes: "Matches for you" and the dashboard invite members without a profile to create one (they showed a load error); onboarding and Settings skip the probe. Tests: `test_me_says_whether_a_professional_profile_exists`, `useApi.test.tsx`, `recs_no_profile.test.tsx`. |  |  |
| A-14 | Five moderate npm advisories via glob 7 / ExcelJS / archiver (ISS-31). | npm audit | Track upstream |
| A-15 | 70 endpoints return ORM rows or ad-hoc objects with no `response_model` (projects 41, network 8, applications 7, others 14). Reviewed 2026-12-12: none returns another party's private fields today (each returns the caller's own rows or rows of a project the caller is a verified member of; `JobApplication` has no employer-only columns). Risk is future drift: a new column becomes public silently, and the OpenAPI contract is untyped. | `route_audit`-based scan; manual review of cross-party cases | Add explicit response schemas domain by domain, starting with applications and network (Phase 3) |
|  | A-15 progress 2026-12-12: applications (7 endpoints), connections and conversations (3) now declare response models; responses are unchanged except `updated_at`, which writes had been dropping because the column is expired after a flush (rows are refreshed before returning). Contract test `test_application_responses_follow_the_declared_contract`. ~60 endpoints remain. |  |  |
|  | A-15 progress 2026-12-13: 36 projects endpoints (projects, milestones, tasks, ledger, payments, reviews, offers, submissions, sprints, dependencies, comments, AI reports, activity, sub-items) declare models generated from their tables (`projects/schemas.py`). `OrmOut` reads only loaded attributes, as the encoder did, so no lazy load after commit; every column is now present (null where it was missing). Contract test `test_projects_contract.py`. Left: ~19 projects routes returning composed dicts (detail, workspace, burndown, releases, offers lists, reputation, plan), and ~32 elsewhere. |  |  |
|  | A-15 remainder reviewed 2026-12-13: moderation reports, saved jobs and blocks are typed too. The ~45 routes still without a model build their dicts field by field (connections, messages, invites, contacts, meetings, channels, project detail/workspace/burndown/releases) or stream a download; none returns a raw row except the two application lists, whose rows hold only what the applicant sent to that employer (cover note, answers, attachments, status). No leak; typing them is documentation work, left open. |  |  |
|  | A-15 progress 2026-12-13 (later): untyped JSON responses fell from 145 of 509 operations to 34. Typed: notifications, my applications (now the public job model, without its 5 internal columns), feed stream (discriminated union on `type`, matching the web `StreamItem`), outside reading, topics, project detail/workspace/offers/tasks/reputation/ledger/releases/burndown/sprints/plan, documents, files, invites, contacts, endorsements, channels, meetings, GitHub, AI usage, attachment links, previews, assistant tools, staff roles, flags and feed moderation. Shared models moved to schema modules (`documents/schemas.py`, `channels/schemas.py`, `files/schemas.py`) to avoid circular imports. New `test_response_contracts.py` (76 checks) keeps them typed; first workspace test added. Left on purpose: billing and escrow (on hold, D-28/D-31), the account data export (an explicit document, `auth/export.py`), a deprecated browser route, health probes, and 20 staff-only console reads. |  |  |

## Verified as already fixed (no action)

- ISS-03 native `confirm()`/`alert()`: none remain in `apps/web/src/figma` (re-verified).
- ISS-11 lint scanning build output: `.open-next/` and `.wrangler/` are ignored in `eslint.config` (re-verified).
- Static asset compression in production: Caddy runs `encode zstd gzip`; the earlier local sample bypassed Caddy.

## Anonymous API surface (re-verified)

`route_audit.py` lists 50 anonymous endpoints. Every anonymous write is either part of sign-in
(WorkOS proxy) or verifies a shared secret or provider signature with a constant-time comparison
(backup report, uptime hook, Sentry, Slack with a timestamp window, Stripe). The retired in-app
browser view always returns 410 without any network request; public post images are served only
for public posts by active members; shared-file links check revocation and trash state.
No P0/P1 issue was found on the anonymous surface.

## Signed-in object-level access (triage)

An AST scan of the 350 member endpoints flagged every handler that takes an id in its path but
never consults the caller. One endpoint matched (A-04). This is a triage, not a proof: handlers
that use the caller but check the wrong thing are not caught, and are reviewed domain by domain in
Phase 4.
