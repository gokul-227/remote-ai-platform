# Account and profile integrity

## Production evidence

On 17 December 2026 the authorized read-only aggregate check established that Most accounts have no professional profile. All professional profiles in this snapshot belonged to active accounts and were public. No orphaned profile rows were found. The exact counts are reported privately to the owner, outside this public repository. Identity-provider links, deletion markers and company profiles are separate records and must not be added to the account count.

## Root causes and changes

| Surface | Baseline 7d6e8ef0 | Candidate 566e805d |
|---|---|---|
| Professionals and freelance search | Requested only the first 100 and reported filtered page length | Load subsequent pages, deduplicate IDs, retain previous results after a failed request and distinguish shown cards from eligible public profiles |
| Keyword search | Forced the availability flag to false, excluding most eligible members | Omit availability unless requested. Search public names and match wildcard characters literally |
| Global search | Returned a maximum of 20 people in the UI and used page length as total | Count before pagination, continue from the first search page in the People tab |
| Admin user directory | Pager read a missing total header | Filtered account count independent of pagination, stable ID tie-breaker |
| Dashboard | Counts users independently of professional profiles | Existing aggregate preserved |

Counts and rows now use shared predicates. Existing JSON arrays remain unchanged. The admin and directory endpoints use X-Total-Count. CORS already exposes the header. Search totals for other content types still require separate review.

## Verification and limits

- SQLite traversed 1,003 distinct accounts and checked a filtered page beyond the final row. Of 103 profile fixtures, 101 were public and active. Combined status and keyword search returned 50.
- Isolated PostgreSQL transaction verified 1,103 accounts, 1,100 public profiles, 11 full pages without duplicates and an empty final page. The two counts took 6 ms together in one local run. Rollback was verified. This is not a capacity benchmark.
- Chromium, Firefox and WebKit loaded a synthetic 166-profile response in two pages at 320 and 1440 pixels. All six checks reached the final card with no horizontal overflow.
- Directory rate, experience, region and sort controls operate on loaded rows. Concurrent changes may shift offset pages. No user or profile backfill and no migration. Never enroll a member into public discovery without consent.

## 18 December · Directory checks

The updated directory uses public sort fields. The internal profile score remains private. Tests in an isolated database covered loading beyond 100, keyword and region filters, rate limits and reset. Chromium, Firefox and WebKit passed at 390 and 1440 pixels. These checks use synthetic profiles. No user backfill, account merge or database migration was included in this release.

The post-deployment read-only count showed one more account than the earlier snapshot. Profile and eligible directory totals were unchanged. The production API reported the same eligible total for recent, rate and experience order. Aggregate counts cannot explain the account change or demonstrate individual record integrity.
