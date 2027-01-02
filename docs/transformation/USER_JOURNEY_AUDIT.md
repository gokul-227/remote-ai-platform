# User journey audit

Updated 13 December 2026 from the 32 Playwright spec files in [tests/e2e/tests](../../tests/e2e/tests/).
Of 27 journeys, **15 have a complete core flow, 10 have partial coverage and 2 have only screen checks**.

## Recorded runs

[TEST_RESULTS.md](TEST_RESULTS.md) records the following Chromium evidence for 13 December.

- The gate at `ae914a4` recorded 103 passed and 10 skipped. That aggregate applies to that revision only.
- A separate two-session member run passed in 7.3 seconds, including invitation acceptance,
  messages in both directions and persistence after reload.
- The isolated `journeys.spec.ts` run recorded 11 passes. Its resume case expected the worker
  to report `failed` without an AI provider and the UI to offer manual entry. **Successful
  resume parsing remains unverified.** No new run was performed for this audit.

## Browser coverage by journey

The table describes assertions in the checkout. Spec names omit `.spec.ts`. **Covered** means
a spec drives the core flow to its expected outcome. **Partial** means it checks selected steps
or a fallback. **None** means no functional browser flow was found. Screen crawls and API-only
checks do not establish a browser journey. See the [issue register](../product-audit/ISSUE_REGISTER.md)
for earlier screen findings.

| # | Journey | Screens | Browser evidence | Coverage | Friction / gaps found |
|---|---|---|---|---|---|
| 1 | New visitor | public pages, `#jobs` | `public-discovery`, `seo-ssr`, `navigation` | Covered | — |
| 2 | Registration | sign-in, `#onboarding` | `public-discovery`, `journeys`, `auth-workos` | Covered | WorkOS tests require the WorkOS stack |
| 3 | Login / authentication | sign-in, `#security` | `auth-workos`, `navigation` (return to page) | Covered | Passkey path not verified on a real device |
| 4 | Professional onboarding | `#onboarding`, `#home` checklist | `journeys`, `feature-visibility` | Covered | Manual setup ends at “You’re ready to explore”. Resume import is separate (#5). |
| 5 | Resume upload and parsing | `#onboarding` | `journeys` (synthetic PDF) | Partial | Expects `processing` → `failed` without AI and prompts manual entry. Successful extraction and prefill remain unverified. |
| 6 | Profile creation | `#onboarding` | `journeys` | Covered | Saves headline, role, skills and rate, then checks the profile ID via API. |
| 7 | Job discovery | `#jobs`, `#jobdetail` | `jobs-layout`, `journeys` | Covered | — |
| 8 | Job filtering | `#jobs` | `job-filters` | Covered | — |
| 9 | Job application | `#jobdetail`, `#applications` | `journeys` | Covered | — |
| 10 | Freelance discovery | `#work`, `#freelancework` | `latest-refinement` (screen crawl only) | None | No freelance search or proposal flow. The `platform` toggle checks job matches. |
| 11 | Hiring | `#postjob`, `#candidates`, `#codash` | `journeys`, `contract-review` | Partial | Job publication and invitation acceptance are driven. Review and shortlisting use API setup. |
| 12 | Contract management | `#contracts`, `#contractsign` | `contract-review` | Partial | Organisation sends an offer, the professional reads and signs, the organisation finishes the contract and reviews the professional. A contract without a project is reviewed on the contract (`/contracts/{id}/reviews`). |
| 13 | Professional networking | `#network`, `#invitations`, `#suggestions` | `member-journey`, `safety` | Covered | Invitation, acceptance and reload across two sessions, plus blocking. |
| 14 | Direct messaging | `#messenger` | `member-journey`, `journeys`, `safety` | Covered | Two-way messaging and reply persistence. Mobile delivery and offline recovery remain open. |
| 15 | Communities | `#groups`, `#group`, `#feed`, `#events` | `feature-visibility`, `channel-history`, `feed-discovery`, `events` | Partial | Community and channel creation, posting, history and RSVP are exercised. Joining an existing group remains open. |
| 16 | Meetings and calls | `#meetings`, `#calls` | `platform` | Partial | Checks guidance without connections. No completed scheduling or call. |
| 17 | Project creation | `#projects`, `#project` | `feature-visibility` | Covered | — |
| 18 | Project collaboration | `#project`, `#backlog`, `#timeline` | `workspace-navigation` (single user) | Partial | No two-user collaboration journey |
| 19 | Documents | `#docs`, `#files` | `files`, `document-sharing` | Covered | — |
| 20 | Spreadsheets | `#sheets` | `platform` | Covered | Calculation, save, history and local draft recovery on conflict. |
| 21 | Presentations | `#slides` | `workspace-navigation` | Partial | Opens the presentations library. No slide editing assertion. |
| 22 | GitHub integration | `#repos` | `latest-refinement` (screen crawl only) | None | No provider connection or repository sync. |
| 23 | AI assistant | `#assistant` | `platform`, `account-actions` | Partial | Unavailable chat and mocked cancellation before execution. No successful model response or confirmed action. |
| 24 | Notifications | `#notifications`, `#notifysettings` | `account-actions`, `feature-visibility` | Partial | Digest and message email preferences persist after reload. Delivery and read state remain open. |
| 25 | Account management | Account menu, `#security`, `#notifysettings` | `accessibility`, `journeys`, `account-actions` | Partial | Menu, session revocation and notification preferences. General account edits remain open. |
| 26 | Account deletion | `#privacydata` | `privacy`, `auth-workos` | Covered | Data export and deletion. WorkOS session rejection requires the provider-specific stack. |
| 27 | Administrative workflows | staff console | `staff-console`, `operations-console`, `team-audit` | Covered | — |
