# Claude continuation checkpoint — 24 November 2026

Recovered the latest Claude session and its completed seven-group Codex UI pass.
The original source worktrees remain intact. Work continued in `integrate/v2`.

## Released

Direct Oracle deployment, without GitHub Actions:
`03da8caa86e365529eab8b6d4473bb4c9e1348c7`.
The public web and API version endpoints reported this SHA after deployment;
database, Redis, worker and scheduler readiness were healthy. The staff site returned 200.
The deployment health gate passed. The local wrapper's immediate public smoke returned
nonzero during the transition; the subsequent public version and browser checks passed.

- Recovered UI changes across collaboration, projects, Office, files, account, hiring,
  contracts, earnings and staff modules.
- Events discovery, creation, editing, cancellation, community privacy and capacity-aware RSVP.
- Bounded recurring meetings, channel audio huddles, document canvases and a recording-file library.
- Task sub-items, release planning and observed sprint burndown, with access and version checks.
- Private owner file tags, filtering and account export.
- Document revision review, heartbeat presence, persisted spreadsheet tools and slide motion/presenter controls.
- Searchable tool launcher, network catch-up and company Life/Insights panels using actual profile data.
- Deterministic importer tests across UTC midnight, midday and 23:00.
- Repaired the assistant's direct file-list call after adding tag filtering.
- Public HTTPS browser error reporting, verified against an active project key and the deployed bundle.
- [Member workspace guide](../product/workspace-guide.md).

Migrations 086–088 applied in production. Fresh empty PostgreSQL migration and upgrade
from 085 passed locally. All seven new tables have RLS enabled. An encrypted production
backup completed before deployment, with the service reporting success.

## Verification

- Backend: 1,401 passed, 21 skipped. Skips remain explicit; they are not passing checks.
- PostgreSQL concurrency: 11 passed separately, including event capacity and document restores.
- Web: 304 unit tests; admin: 19 unit tests. TypeScript, Ruff and mypy passed.
- Both production builds passed; frontend lint had no errors and 342 warnings.
- Generated architecture and OpenAPI checks passed.
- Browser: Events create/RSVP persistence/edit/cancel passed; 16 workspace routes checked
  in light/dark at 320/1440 px, with no serious/critical automated accessibility findings.
  The checks wait for page content, not just the lazy-loading shell. Fixed Files overflow.
- Three authenticated staff journeys passed: delivery changes, access denial and audited feature flags.
- Live browser: guest light theme despite saved/device dark preference, zero overflow at
  375 px, complete public job description, signup required to apply, retained return route,
  no external popup, and job content/canonical available without JavaScript.
- Live robots, sitemap and public Events endpoint returned 200. This proves crawlability,
  not that Google has indexed or ranked the pages.

## Still open — do not describe every transformation phase as finished

- The measured phrase-relevance search performance gap remains; the assigned optimisation
  agent hit its usage limit before making a patch.
- Full Office parity is not delivered. Revision review is whole-document review; presence
  is heartbeat-based, without live cursors. Full pivot/chart galleries, all ribbon tools,
  advanced share-link scopes and complete external Office-format fidelity remain beyond this release.
- Company posts and post-type filters need a company-authored posts API. The UI states
  that they are unavailable instead of fabricating posts or analytics. Birthday reminders
  need actual birthday data and consent.
- Browser bookmarks/history/downloads and vertical tabs remain on the reference gap list.
- Google Search Console validation/reprocessing, provider account verification, legal/VAT
  review and exposed-key rotations require their own verified operational work. No
  Google index status, provider approval or legal completion is claimed here.
- No marketplace money-movement, payout or escrow lifecycle has been certified or enabled
  by this release. Product parity does not remove the existing payment/provider gates.
- Broad concurrency certification, production load testing and a fresh full restore drill
  are separate from the passing targeted concurrency checks and backup above.

Commits after the deployed SHA contain verification/documentation only; the final staff
test selector distinguishes the page h1 from the identically named section h2.
