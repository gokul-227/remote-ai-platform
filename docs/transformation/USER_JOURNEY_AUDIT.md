# User journey audit

Phase 0 deliverable, 2026-12-12. Each journey from the master prompt is mapped to the screens
and the automated evidence that exercises it today. Evidence is the Playwright suite in
`tests/e2e/tests/` (29 specs) unless stated. Earlier per-screen crawl findings (53 member screens ×
phone/desktop × light/dark, no page errors) are in `docs/product-audit/ISSUE_REGISTER.md`.

Legend: **Covered** = a browser journey drives it end to end · **Partial** = some steps are driven
· **None** = no browser journey; only API tests or nothing.

| # | Journey | Screens | Browser evidence | Coverage | Friction / gaps found |
|---|---|---|---|---|---|
| 1 | New visitor | public pages, `#jobs` | `public-discovery`, `seo-ssr`, `navigation` | Covered | — |
| 2 | Registration | sign-in, `#onboarding` | `auth-workos`, `journeys` | Covered | Two identity providers live during migration (ISS-02) |
| 3 | Login / authentication | sign-in, `#security` | `auth-workos`, `navigation` (return to page) | Covered | Passkey path not verified on a real device |
| 4 | Professional onboarding | `#onboarding`, `#home` checklist | `feature-visibility` (checklist shown) | Partial | Completing onboarding end to end is not asserted |
| 5 | Resume upload and parsing | `#profile` | none | None | Parsing runs inline in the request with a time budget; slow providers block the request |
| 6 | Profile creation | `#profile` | `journeys` | Covered | LinkedIn-structured redesign pending (agent work lost) |
| 7 | Job discovery | `#jobs`, `#jobdetail` | `jobs-layout`, `journeys` | Covered | — |
| 8 | Job filtering | `#jobs` | `job-filters` | Covered | — |
| 9 | Job application | `#jobdetail`, `#applications` | `journeys` | Covered | — |
| 10 | Freelance discovery | `#work`, `#freelancework` | `platform` (toggle) | Partial | Proposal submission not driven in a browser |
| 11 | Hiring | `#postjob`, `#candidates`, `#codash` | `journeys` (post a job) | Partial | Reviewing applicants is not driven; members without an organisation hit 404-backed empty states (ISS-06) |
| 12 | Contract management | `#contracts`, `#contractsign` | none | None | Lifecycle covered by API tests (`contracts/lifecycle.py`) only |
| 13 | Professional networking | `#network`, `#invitations`, `#suggestions` | `safety` (block flow) | Partial | Sending/accepting an invitation not driven |
| 14 | Direct messaging | `#messenger` | `safety` (negative case) | Partial | No positive send/receive journey |
| 15 | Communities | `#groups`, `#group`, `#feed`, `#events` | `feed-discovery`, `events` | Partial | Joining and posting in a group not driven |
| 16 | Meetings and calls | `#meetings`, `#calls` | none | None | Calls need TURN; real-browser relay check outstanding |
| 17 | Project creation | `#projects`, `#project` | `feature-visibility` | Covered | — |
| 18 | Project collaboration | `#project`, `#backlog`, `#timeline` | `workspace-navigation` (single user) | Partial | No two-user collaboration journey |
| 19 | Documents | `#docs`, `#files` | `files`, `document-sharing` | Covered | — |
| 20 | Spreadsheets | `#sheets` | `files` (Office live) | Partial | Editing a sheet is not asserted |
| 21 | Presentations | `#slides` | `files` (Office live) | Partial | Editing slides is not asserted |
| 22 | GitHub integration | `#repos` | none | None | Requires an external OAuth app; needs a mocked provider for tests |
| 23 | AI assistant | `#assistant` | none | None | API tests only; needs a mocked model in E2E |
| 24 | Notifications | `#notifications`, `#notifysettings` | none | None | — |
| 25 | Account management | `#settings` | `accessibility` (menu only) | Partial | Updating settings not driven |
| 26 | Account deletion | `#privacydata` | `privacy` | Covered | Deletion refused while signed contracts exist (by design, `auth/retention.py`) |
| 27 | Administrative workflows | staff console | `staff-console`, `operations-console`, `team-audit` | Covered | — |

## Phase 0 baseline summary

- 11 of 27 journeys are covered end to end, 11 partially, 5 not at all.
- The uncovered journeys (resume parsing, contracts, meetings/calls, GitHub, AI assistant,
  notifications) are where regressions would go unnoticed. They are the Phase 9 E2E backlog,
  ordered by user impact: messaging → resume parsing → assistant → contracts → notifications →
  collaboration → calls → GitHub.
- No journey was found broken in the code inspected for this audit; "None" means unverified, not failing.


## Follow-up verification, 13 December 2026

The original table records the baseline. Chromium now covers journeys 13 and 14 together in
`tests/e2e/tests/member-journey.spec.ts`. Two independent sessions create profiles, connect by
invitation, verify acceptance after reload, and exchange messages. The sender reloads to verify the
reply persisted. This supplements the block-flow tests. Mobile delivery and offline recovery are
still separate checks.
