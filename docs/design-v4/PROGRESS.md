STATUS: COMPLETE

# v4 redesign — progress

## Resume here
- Every route in ROUTE_MATRIX.md is `done`: 161 routes (48 public Next.js pages, 5 auth hash routes,
  71 member hash routes, staff sign-in, 37 staff console routes). AFTER screenshots are in
  `portfolio-program/evidence/rap/after` (331 files), BEFORE in `evidence/rap/before` (271 files).
- If more work follows: re-run the overflow audit (scrollWidth and elements wider than the viewport
  outside scroll containers) at 390 and 1440 after any shell or layout change, and re-shoot the routes
  it touches.
- Local stack used (no Docker): scratch Postgres :45432, Redis :46379, mock Supabase :49999, API :48000,
  web dev :43000, staff console dev :43002. Seeded example members (maya@example.com and five others,
  staff lena@example.com, code 123456), posts, a company, 3 jobs, a project, docs, a group, an event.
- Browser rule (owner, 2026-12-24): screenshots only through my own background tab of the shared
  `chrome` MCP server, closed at the end. No Playwright or other browser launches.

## What v4 changed
- Tokens and one CSS layer on top of the existing styles: `apps/web/src/figma/styles/v4.css` (loaded last)
  and `apps/admin/src/app/v4.css`. Brand blue #1B6EF3, system type stack, flat cards, no illustrations.
- Shell: the left rail starts with the person; the Workspace launcher names every app and what it is
  (Projects issue tracker, Files, Docs, Sheets, Slides, Browser, GitHub, Code review); top-bar section
  icons stay visible at 901–1200px; two-column app grid on phones.
- Screens: dense landing hero with a compact "Just posted" list; results-first job search with filled
  filter chips; assistant composer as one box; chat bubble kept clear of the composer; profile pages
  stack below 1280px; an expired share link explains itself and offers next steps; Work tab rows
  scroll sideways on phones and keep the selected tab in view; readable public breadcrumbs; a heading
  on public post pages; flat public profile; the crash page uses the brand blue and honest copy.
- Staff console: flat cards, plain quick links instead of the welcome banner, neutral phone tabs.

## Decisions taken
- Kept the existing hash-routed app and shell (it already follows the Facebook pattern); v4 is a token +
  layer refinement plus targeted screen changes, so no route, API call or permission changed.
- Dropped the self-hosted Inter download; v4 type is the system stack.
- Staff console keeps its ten rail groups (they map onto Overview, People, Moderation, Money,
  Operations, Security, Settings); renaming them would churn tests for no user gain.
- Workspace tracker is named "Projects" (tabs Board / Backlog / Timeline), like Jira.
- Messages rail keeps no person row: the conversation list needs the height.
- Work detail keeps its side panel at 1024px (the "View details" label wraps; nothing is cut off).
- Work tab rows wrap from 768px up so all nine tabs stay visible; only phones scroll them.
- `/invite` redirects to `/join` (existing behaviour), so it shares the join page's screenshots.
- `global-error` cannot be triggered in a running app; its exact markup was rendered in a tab for the
  screenshots. Its old line "We've been notified" was replaced: reporting is a no-op without a DSN.

## Known gaps (small, not blocking)
- Docs/Sheets/Slides search fields are about 16px narrower than the page column on phones.
- Find freelancers shows a large empty area when no public profile has a rate.
- In-app legal pages (#terms, #privacy, #impressum) highlight the Home tab in the bottom bar.
- People you may know shows a single card per row on phones.
- At 768px the bottom bar highlights Home on #assistant and #settings.
- A few phone screens (network, suggestions, invitations, events, backlog, files, browser) have some
  controls under 44px.
- Local-only noise in the screenshots: the console's "Environment mismatch" banner (dev API), the
  Next.js dev badge, `auth/v1/settings` 404 from the mock auth server (the sign-in card already says it
  couldn't check the options), salary pages say "Salary data is unavailable" (the local API has no
  salary endpoint data), object storage shows "Down" (no MinIO locally).

## Tests and checks (last run on the final commit)
- Web: `npx tsc --noEmit` ✓; `npx eslint src` 0 errors (362 warnings, all pre-existing kinds);
  `npx vitest run --maxWorkers=2` 136 files / 739 tests ✓; `npm run build` ✓.
- Staff console: `npx tsc --noEmit` ✓; `npx vitest run --maxWorkers=2` 18 files / 160 tests ✓;
  `npm run build` ✓ (earlier this run; no console code changed after it).
- Backend: not touched by v4 (no API change), so pytest and the 80% coverage gate were not re-run.

## Not run
- Playwright e2e journeys and axe scans (owner browser rule: no browser launches by me).
- Firefox and WebKit checks.
- Lighthouse.

## Questions for owner
- None blocking.

## Final report
- Routes done: 161 / 161 (see ROUTE_MATRIX.md).
- Major routes (feed, assistant, profile, network, messenger, jobs, work, workspace, projects, files,
  docs, settings, staff dashboard) checked at 360, 390, 768, 1024, 1280, 1440 and 1920; every other
  route at 390 and 1440, all with no horizontal overflow.
- Tests: see above. Known gaps: see above.
