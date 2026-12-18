# Transformation changelog

## 17 December 2026

- Refreshed feature and endpoint inventory against the local FastAPI application.
- Untracked generated OpenNext files and updated public contact references.
- Added filtered account and profile totals without changing JSON contracts or database schema. Added directory pagination and retry controls.

## Production-based candidate 566e805d

- Ported directory, search and admin count corrections onto the current production ancestry to preserve 150 newer commits.
- Added optional profile creation, public visibility choice, retry on lookup failure and partial updates. Preserved worker-based resume parsing.
- Updated the browser journeys for explicit public-directory consent and private resume import. Added a 182-entry route verification matrix.
- Updated the frontend toolchain dependencies. Kept the confirmed support address on the website domain.

Production deployment of 566e805d completed on 17 December 2026. Web and API versions, public totals and pagination were verified after rollout. See the progress log for transient deployment errors and remaining limitations.

## 18 December 2026

- 5298cd09 restores /people, provides a visible search action and applies filters and ordering across the full public directory before pagination.
- aab4487d refreshes public navigation, member screens, phone search, workspace tools and staff navigation. Public job filters retain their selections when changing pages.
- 1dcc3962 improves contrast on directory and page actions and indicates the selected theme.
- 972103ce prevents the tool launcher reopening after Enter. A keyboard regression test covers phone and desktop.

- 1c5cef87 changes the first-use checklist, profile setup paths, feed job disclosure, recent workspace files, Messenger discovery and the notification settings tooltip. The release includes new regression tests and no database changes.
