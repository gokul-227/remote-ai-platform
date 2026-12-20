# Transformation changelog

Newest first. One line per committed batch on `transformation/end-to-end`.

## 2026-12-20

- `feat(admin)`: staff console audit: names instead of ids in every queue, a company directory with owners and counts, account counts in the user panel, 14-day trends on the dashboard, staff pickers for tickets and incidents, audit search, and a menu limited to what each staff role may read. Identity verification works again (members' requests were never counted or decidable), job changes keep their reason, and contrast and phone layout issues are fixed. No migrations.

## 2026-12-19

- `feat(pricing)` adds six launch plans, monthly and yearly euro prices, a shared limits catalogue and a read-only admin comparison. Billing stays off.

- `perf(jobs)`: employer job lists and counts use the employer index again (one employer's count went from about 1 s to 20 ms on production data), and a public page's job lists give up after 8 seconds instead of holding the page; slow first loads were the likely cause of the 5xx errors Google reported on job pages.
- `feat(channels)`: "Ada is typing…" in channels: a member's browser reports typing at most every 3 seconds, the hint expires after 6 seconds or when the message is sent, and it lives in Redis only (nothing stored).
- `feat(seo)` adds numbered employer sitemaps, cached combination counts, related hubs ranked by openings and remote salary pages with 90-day pay distributions and sample thresholds.
- `fix(seo)`: a job's `updated_at` (its sitemap `lastmod`) now moves only when its content changes or it is listed again after expiring; the routine "still listed" refresh no longer marks every job as changed each day, which wasted Google's crawl budget.
- `feat(channels)`: member list in the channel header, pinned messages (Pinned tab, shared with the channel) and saved messages (private, in Saved); migration `104_channel_pins_saved` adds two tables.
- `feat(admin)`: every admin console screen redesigned: top bar with search and section tabs, grouped side menu with waiting counts, filter chips, sortable tables that become cards on phones, side panels for tickets and incidents, and background jobs split into sources, dead letters and recent runs.
- `feat(people)`: profile, network, companies, groups, events, notifications, settings and the signed-out pages redesigned; a single event now uses the full column.
- `feat(collab)`: channels, direct messages, meetings, calls and the browser redesigned; calls now connect reliably when network details arrive early.
- `feat(files)`: sortable Kind column and reverse sorting, rename in place, select mode, Quick Look for Docs, Sheets and Slides, location summary in the info panel, and loading and error states in the sidebar.
- `feat(office)`: expandable templates gallery, sorting of recent files, full-height editors, Review tab in Sheets and Slides, Layout tab in Sheets, layout switch in the Docs status bar, and keyboard movement between ribbon tabs.
- `feat(boards)`: story points on work items, in the backlog, list and sprint velocity; optional limits per board column with a warning when a column is over; project keys and item numbers are stored, so `BAR-8` stays the same when items or the project name change (migration 103, adds columns only); new Members, Activity and Settings tabs; Back closes an open work item.
- `feat(boards)`: project menu grouped into Planning, Development and Project; project keys made from the project name (`BAR-8`); white columns and cards on the grey page; work items show the reporter and last change from the activity log; on phones the status sits under the title, the timeline opens on today and projects can be switched.
- `feat(github)`: pull requests have Conversation, Commits and Files changed tabs with reviewers and their decisions; comments left on GitHub show on their lines; a file tree sits beside an open file; the light-theme file viewer is readable again. Approving and requesting changes still happen on GitHub, and the screen says so.

## 2026-12-18

- **Production release** of `e542129`: Jobs with LinkedIn contents (collections, recent searches, recommended and best-skill-match jobs, job alert switch) and Work with Upwork contents (project feed with proposals, credits and profile column, job drawer, grouped proposals, contract tabs, freelancer cards); remaining Jobs titles match the menu. No migrations. Gate with E2E passed; backup before deploy; live SHA and health verified.
- **Production release** of `37d6403`: navigation rebuild, member listing, Network, Boards, Files, Office apps, GitHub and code review, Browser, Apps (migrations 101 and 102 applied, both additive). Gate with E2E passed; on-demand encrypted backup before deploy; live SHA, health, migration head and row level security verified.
- `feat(nav)`: member navigation rebuilt: LinkedIn-style profile card on Home, short section lists, and a Workspace app bar (Apps, Boards, Files, Docs, Sheets, Slides, Browser, GitHub, Code review). Page titles match their menu names; payments keep "Payment records" (D-22).
- `feat(network)`: every member is listed to signed-in members, like suggested profiles (migration `101_member_listing`, additive); existing members are shown with a notice (owner decision). Network screens rebuilt.
- `feat(workspace)`: Boards as a full-width planning app; Files as a full file manager; Docs, Sheets and Slides as full Office apps (pages, ribbon, formulas, charts, themes, .docx/.xlsx/.pptx export, templates).
- `feat(github)`: GitHub viewer for public repositories (code, commits, issues, pull requests) read by the member's browser, plus a server relay for connected members; pull request review with line comments stored in Remote AI (migration `102_github_review_comments`, additive) and AI review of changed code.
- `feat(browser)`: full-window browser with tabs, a new tab page, bookmarks, history and Shields; non-addresses search in a new browser tab.
- `feat(apps)`: Workspace home is now Apps: app tiles with live counts, recent and shared files as page previews, visual templates, and tasks, contracts, projects, deadlines and the time tracker in a side column.
- `fix(auth)`: visitors on Settings, Privacy and data, Notification settings and Security are asked to sign in and returned afterwards.
- `fix(docs)`: a shared document keeps its address after a guest signs in (the early `#docs` address was written back by Next.js).
- `fix(a11y)`: slide cover text passes WCAG AA in every theme.

## 2026-12-14

- `feat(billing)`: D-37 four plans. Catalogue and migration `100_four_plans` sell only Pro (€9), Pro Max (€29) and Ultra (€99), monthly, no trials or packs; the D-20 plans and packs are retired but keep working for anyone who bought them. New grants: active-job limits (Pro Max 3, Ultra 25, 402 `JOB_LIMIT` while the hiring paywall is on), plan file storage (2/10/10/50 GB), Ultra priority support (tickets open as high severity). The hiring paywall asks for Pro Max or Ultra. `/pricing`, `/upgrade`, Settings > Billing and the upgrade sheet show Free, Pro, Pro Max and Ultra with "Coming soon" while billing is off; pack "Buy more" became a Pro upgrade link; terms and billing runbook updated. No Stripe object touched; billing stays off.

## 2026-12-13

- `fix(jobs)`: keyword facets (`/jobs/facets?query=…`) returned 500 on PostgreSQL (two keyword CTEs with one name); one CTE per query now. Landing totals that hit the count cap carry `total_capped` / `capped` and the public pages say "10,000+" instead of stating the cap as an exact figure. `ops/deploy/pg-tests.sh` runs every `test_postgres_*.py` on a disposable PostgreSQL 17 and is now a release-gate step (`api-postgres`); the PostgreSQL tests had not run since GitHub Actions was disabled, which is how both bugs went unnoticed. Three stale PostgreSQL tests fixed (missing ANALYZE, pre-cap expectations).
- `feat(engineers)`: résumé parsing on the worker (A-07, owner decision): migration `099_resume_parse_job`, token-guarded against out-of-order runs, stale runs read as failed after 10 minutes, web polls the profile. Account erasure checked on real PostgreSQL 16 and 17 (`test_postgres_erasure.py`): no key in the user cascade tree can block a deletion.
- `refactor(api)`: A-15 typed responses for notifications, my applications, feed stream, projects, documents, files, invites, contacts, channels, meetings, GitHub, attachment links and staff feed/roles/flags; untyped JSON responses 145 → 34 of 509 (left: billing, escrow, data export, health, staff reads). `test_response_contracts.py`. D-32 recorded.
- `feat(admin)`: funnel totals (30 days) on the console overview.
- `feat(analytics)`: sign-up (both providers), first profile, search and opened-match events are recorded; before, only applications, projects and messages were. Phase 10 documents: GROWTH_STRATEGY, MONETIZATION_STRATEGY, INVESTOR_DEMO_READINESS, PRODUCT_METRICS.
- `refactor(api)`: typed responses for 36 projects endpoints, moderation reports, saved jobs and blocks (A-15); `OrmOut` never lazy-loads after commit; the rest reviewed, no leak.
- `feat(matching)`: "Not relevant" on Matches for you (the status endpoint returned 500 after commit and was never usable); staff match-quality bands (A-10). A-07 measured and deferred.
- `fix(privacy)`: uploading a new resume deletes the old file; `app.scripts.orphaned_objects` counts objects no row points to (production dry run: 5 resume files, 0.4 MB; deletion awaits the owner, D-23).
- `feat(billing)`: paid hiring finished behind the switch (D-24…D-26): paused posts are hidden and take no applications, coded 402s open the upgrade sheet with Hire or Hire Pro, team members use the owner's plan and are logged. Billing go-live deferred (D-28).
- `fix(privacy)` on `transformation/next`: deleting an account also removes the member's stored files (D-23).
- `fix(web)`: A-13 expected-404 noise: `/auth/me` reports `has_professional_profile`; profile-only requests are skipped when it is false; members without a profile get a "create your profile" prompt on Matches instead of an error; the cached user refreshes once per load (name/photo from other devices).
- **Production release** of `132e442`: Feed, Home hiring tile (`/companies/me/hiring-summary`), Settings and Messages second pass. Gate with E2E passed; backup before deploy; live SHAs and health verified.
- `fix(settings)`: profile-load errors no longer pose as "no profile"; account-deletion refusals show inside the dialog (A-05 second pass).
- `feat(home)`: Hiring tile (open jobs, new applicants, or post a job) backed by `GET /companies/me/hiring-summary`; photos and readable meeting times (A-05 second pass).
- `feat(feed)`: author photos on posts and comments; comment loading and retry; delete asks first (A-05 second pass).
- `feat(messages)`: a failed message load offers "Try again" instead of loading forever; chats show profile photos; polling pauses while the tab is hidden; a failed "start conversation" is reported (A-05 second pass).
- **Production release** of `34b8611`: five plans (migration 098 applied; 8 plan rows active, old items retired, billing still off), team activity log, "Payment records", landing pillars, A-15 response models, Notifications routing and day groups. Gate with E2E passed; backup taken before deploy; live SHA, health, pages and plan rows verified.
- `feat(notifications)`: every notification kind opens its own screen; Today / This week / Earlier groups; mark-all failure is reported.

## 2026-12-12

- `feat(billing)` on `transformation/next`: five plans only, yearly = 10x monthly, other items retired (D-20, migration 098 with downgrade); Urgent, monthly social boost and promoted profile wired as plan benefits; pricing, compare and upgrade UI and Terms updated. No Stripe object touched.
- `feat(teams)`: team activity log records company page edits, jobs posted/closed and contract offers (D-21).
- `copy(work)`: "Payment records" (D-22).
- **Production release** of `9b5103d`: Workspace hub, profile photo and cover (migration 097), job-list cache fix, accessibility fixes, the reviewed UI redesign (D-15).
- `fix(jobs)`: a posted job shows on every worker's next list (shared cache generation); E2E stack runs two workers with the Redis tier.
- `feat(profile)`: upload a profile photo and cover image (A-05; migration 097, checked up and down on PostgreSQL 17).
- `feat(web)`: Workspace hub lists every tool and starts from templates (A-05).
- `fix(projects)`: reputation endpoint shows project and reviewer ids only to the person reviewed (SEC-01 / A-04); regression assertions in `tests/test_project_management.py`.
- `docs(transformation)`: Phase 0 inventories generated from code (`tools/transformation/route_audit.py`, `feature_inventory.py`) and the first set of transformation documents.
- **Production release** of `origin/prod` `c63dc2a`: security fixes ISS-27–30 and migration 096 now live (P0 A-01 resolved).
- `ops(deploy)`: local release gate enforced by `manual-deploy.sh` (A-02); MinIO health wait fix.
- `fix(web)`: job filter panel is a modal dialog with managed focus, hidden when closed (A-11).
- `feat(web)`: shared `Tabs` follow the WAI-ARIA tabs pattern (A-12).
- `docs(transformation)`: Phase 1 strategy set; BASELINE_REPORT, TEST_RESULTS, DESIGN_SYSTEM.
