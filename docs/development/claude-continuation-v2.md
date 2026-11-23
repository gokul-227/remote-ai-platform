# Claude continuation: 23 November 2026

Recovered the stopped `integrate/v2`, `feat/jobs-v2` and `feat/ui-v2` work without
resetting their worktrees. The original uncommitted edits remain in their source
worktrees; copies are integrated and committed here.

## Integrated changes

- Jobs API: title, city, benefit, yearly salary, easy-apply, applicant count,
  network and geographic filters; matching facets and importer resilience.
- Shared blue brand tokens and the saved consistent navigation rail.
- Existing monetization v2 and staff-console changes retained.
- Recovered cursor-based For you stream, source discovery, 30-day external-item
  retention, reporting and staff moderation. Feed requests pin public DNS addresses,
  recheck redirects and bound response size.
- Verified identity names replace placeholders without deriving public names from email.
- Benefit identifiers aligned between derivation, API and frontend.
- Migration branches merged at `083_merge_feed_v2`, including the recovered feed.
- Importer telemetry remains compatible with the staff-console counter.
- Invalid theme CSS repaired and the feed loading state given a status role.
- Generated OpenAPI and product architecture refreshed.

## Verification

The integrated frontend has 275 passing unit tests and passes TypeScript.
Both web and admin production builds pass. Ruff and mypy pass. A fresh disposable
PostgreSQL 17 database upgraded from empty to the merged head; both PostgreSQL
filter tests pass. All nine public Chromium browser checks pass, including
public no-JavaScript discovery, signup-to-apply, guest light theme, narrow phone
layouts and homepage accessibility. Member navigation and the mobile drawer pass.
The pre-feed full backend suite passed 1,324 tests with 20 skipped. The recovered
feed, name and moderation suite passed 54 tests; the feed and request-security
suite passed 43. The complete recovered integration passed 1,358 backend tests (20 skipped). Professional and
organisation screens pass both light and dark responsive/accessibility scans at
320, 390, 820, 1024 and 1440 pixels. Dark link text and empty candidate columns
were corrected from actual axe findings. The partial-FTS PostgreSQL regression
isolates its keyword predicate from optional workplace-index plan selection.

## Capacity evidence and limits

The existing disposable local PostgreSQL dataset contains 2,000,007 synthetic
jobs. The query benchmark completed successfully; raw output is in
`tests/load/evidence/2026-11-23-jobs-v2/queries.txt`. Ordinary first-page search
was 1.4 ms, keyset pagination after 100,000 rows 1.3 ms, and default count 392 ms.
These are local query timings, not a production load or concurrent-user test.
Phrase relevance search took 25.5 seconds (26.9 seconds on a targeted repeat),
and uncached facets approximately 2.5 seconds. These remain performance gaps.
No synthetic jobs were added to production and no external import quota was used.

## Remaining scope

The screen-by-screen phase-two redesign in `docs/design/reference-ui-spec.md`
is not complete. Do not represent this integration as all transformation phases
finished. Remaining items include detailed collaboration/editor/meeting/file
screen styling, cross-theme contrast coverage, the phrase-search performance
gap, full concurrency certification, production OAuth-provider verification,
and live payment-provider lifecycle proof. Public job descriptions must remain
crawlable; signup is required for application actions. Guests must remain light.
