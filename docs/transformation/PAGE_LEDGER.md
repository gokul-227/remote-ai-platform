# Page ledger

Every screen of the product, generated from the code on `transformation/platform-quality` at `4eeed55c`
(2026-12-14) and checked by hand. For each screen: where it sits, what it is for, which API endpoints it
calls, which UI states its code handles, which tests cover it and its v6 redesign status (D-35).

How the columns were filled:

- **Endpoints**: API paths the screen's component and the components it renders (two levels) call
  through `useApi` / `api.*` (app) or `useLoad` / `api` (console). `{id}` and `{…}` stand for path
  parameters. Up to four are listed, `+n` means more.
- **States**: whether the component code handles loading, empty and error. "static" means content
  with no data fetch. This is a code reading, not a visual check.
- **Unit tests**: test files that render or import the component (`apps/web/src/**`,
  `apps/admin/src/console`). **E2E**: Playwright specs in `tests/e2e/tests` that open the route
  (for public pages, specs that `goto` the path or one of its parents). Up to two to four are named.
- **v6**: "shell" means the screen gets the shared v6 look (colour menu tiles, photo section
  banner, card polish); anything extra is named.

Gaps are listed at the end.

## Signed-in app (`apps/web/src/figma`, hash routes)

Section is the menu area in `rap_shell.tsx`; "not in menu" means the screen is reached from links
(detail pages, settings tabs, legal pages).

| Route | Section | Purpose | Component | Endpoints | States | Unit tests | E2E | v6 |
|---|---|---|---|---|---|---|---|---|
| `#assistant` | Home | AI assistant chat with confirmable actions | `Assistant` (rap_collab.tsx) | `/assistant/actions/{id}/{…}`, `/assistant/chat` | empty error | `collab.test.tsx` | `account-actions.spec.ts` | shell |
| `#feed` | Home | Social feed: stories strip of new jobs, composer, posts, For-you stream | `Feed` (rap_social.tsx) | `/connections`, `/connections/suggestions`, `/files/upload`, `/jobs` +10 | loading empty error | `community_cold_start.test.tsx`, `feed_interactions.test.tsx` +1 | `feature-visibility.spec.ts`, `feed-discovery.spec.ts`, `navigation.spec.ts` +1 | shell + stories strip |
| `#home` | Home | Signed-in overview: greeting, key counts, getting-started checklist, jobs/hiring/messages/projects/files tiles | `Home` (rap_start.tsx) | `/companies/me/hiring-summary`, `/connections`, `/conversations`, `/engineers/me` +6 | loading empty error | `brand.test.tsx`, `home.test.tsx` +3 | `feature-visibility.spec.ts` | shell + colour icon tiles, photo cover on profile card |
| `#companies` | Network | Company pages directory | `Companies` (rap_home.tsx) | `/companies/public`, `/jobs` | loading empty | — | `accessibility.spec.ts` | shell |
| `#coprofile` | Network | Own organisation page, members and team activity log | `CoProfile` (rap_pages.tsx) | `/companies/me`, `/organisations/{id}/audit`, `/organisations/{id}/members`, `/organisations/{id}/members/{id}` +3 | loading empty error | `network_messages.test.tsx` | `feature-visibility.spec.ts`, `team-audit.spec.ts` | shell + photo company cover |
| `#engineers` | Network | People directory: search professionals | `Engineers` (rap_home.tsx) | `/applications/jobs/{id}/invite/{id}`, `/connections`, `/engineers/search` | loading empty error | `screen_states.test.tsx` | `accessibility.spec.ts` | shell |
| `#events` | Network | Events: browse, create, RSVP | `Events` (rap_events.tsx) | `/events`, `/events/{id}`, `/events/{id}/rsvp`, `/groups/me/joined` | loading empty error | `events.test.tsx` | `continuation-ui.spec.ts`, `events.spec.ts` | shell |
| `#groups` | Network | Communities: discover, join, post | `Groups` (rap_social.tsx) | `/groups`, `/groups/{id}`, `/groups/{id}/{…}`, `/groups/{id}/posts` +8 | loading empty error | — | `feature-visibility.spec.ts` | shell + photo group covers |
| `#invitations` | Network | Pending connection invitations | `Network` (rap_jobs.tsx) `view="invitations"` | `/connections`, `/connections/{id}`, `/connections/suggestions`, `/contacts/google/authorize` +6 | loading empty error | `home.test.tsx`, `network_messages.test.tsx` | `member-journey.spec.ts` | shell |
| `#network` | Network | Connections, invitations and suggestions | `Network` (rap_jobs.tsx) | `/connections`, `/connections/{id}`, `/connections/suggestions`, `/contacts/google/authorize` +6 | loading empty error | `home.test.tsx`, `network_messages.test.tsx` | — | shell + photo person covers |
| `#profile` | Network | Own professional profile: cover, about, experience, skills, résumé import | `Profile` (rap_jobs.tsx) | `/analytics/me`, `/auth/me/ai-usage`, `/connections`, `/engineers` +3 | loading error | `profile_images.test.tsx`, `tabs.test.tsx` | — | shell + photo cover |
| `#suggestions` | Network | People you may know (directory with filters) | `Engineers` (rap_home.tsx) | `/applications/jobs/{id}/invite/{id}`, `/connections`, `/engineers/search` | loading empty error | `screen_states.test.tsx` | — | shell + photo person covers |
| `#applications` | Jobs | Job tracker: applications and their status | `Applications` (rap_home.tsx) | `/applications/{id}/respond`, `/applications/{id}/proposal`, `/applications/{id}/withdraw`, `/applications/me` +2 | loading empty error | `jobs_refine.test.tsx`, `tracker.test.tsx` | `journeys.spec.ts` | shell |
| `#candidates` | Jobs | Applicants to own jobs: review, move status, message | `Candidates` (rap_home.tsx) | `/applications/{id}/status`, `/applications/company`, `/conversations` | loading empty error | `jobs_refine.test.tsx`, `org_setup.test.tsx` | — | shell |
| `#codash` | Jobs | Hiring dashboard: own analytics | `CoDash` (rap_home.tsx) | `/analytics/me` | loading error (analytics card, with retry) | `codash_postjob_states.test.tsx` | `feature-visibility.spec.ts`, `figma-smoke.spec.ts` | shell |
| `#cojobs` | Jobs | Manage own job postings | `CoJobs` (rap_home.tsx) | `/applications/company`, `/jobs/{id}`, `/jobs/company` | loading empty error | `jobs_refine.test.tsx` | — | shell |
| `#dash` | Jobs | Job-search dashboard: applications, matches, profile strength | `Dashboard` (rap_home.tsx) | `/applications/me`, `/engineers/me`, `/matching/recommendations` | loading empty error | `screen_states.test.tsx` | — | shell |
| `#jobs` | Jobs | Job search: filters, list and detail split view, Easy Apply, save | `Jobs` (rap_jobs.tsx) | `/applications/jobs/{id}`, `/applications/me`, `/applications/me/allowance`, `/billing/placements/jobs` +9 | loading empty error | `brand.test.tsx`, `home.test.tsx` +6 | `accessibility.spec.ts`, `figma-smoke.spec.ts`, `job-filters.spec.ts` +6 | shell + photo job-detail cover |
| `#onboarding` | Jobs | Build a professional profile (résumé parsing on the worker) | `Onboarding` (rap_home.tsx) | `/engineers/me`, `/engineers/me/resume` | empty error | — | `journeys.spec.ts` | shell |
| `#ride` | Jobs | Talent matching: ranked candidates for one of your jobs | `TalentMatching` (rap_talent.tsx) | `/conversations`, `/jobs/company`, `/matching/candidates/{id}` | loading empty error | `jobs_refine.test.tsx` | — | shell |
| `#saved` | Jobs | Saved jobs | `Saved` (rap_home.tsx) | `/applications/{id}/respond`, `/applications/{id}/proposal`, `/applications/{id}/withdraw`, `/applications/me` +2 | loading empty error | `jobs_refine.test.tsx`, `notice.test.tsx` +2 | — | shell |
| `#contracts` | Work | Contracts and milestones | `Contracts` (rap_work.tsx) | `/contracts`, `/contracts/{id}/milestones/{id}/status`, `/contracts/{id}/terminate`, `/contracts/me` +1 | loading empty error | `work_workspace_refine.test.tsx` | `contract-review.spec.ts` | shell |
| `#earnings` | Work | Payment records (members pay each other directly) | `Earnings` (rap_work.tsx) | `/payments/transactions`, `/payments/wallet` | loading empty error | `screen_states.test.tsx` | — | shell |
| `#reviews` | Work | Task marketplace: reviews | `TaskMarketplace` (rap_work.tsx) `initial="reviews"` | `/projects/{id}/reviews`, `/projects/my-offers`, `/projects/my-tasks`, `/projects/reputation/{id}` +4 | loading empty error | `work_workspace_refine.test.tsx` | — | shell |
| `#submissions` | Work | Task marketplace: my submissions | `TaskMarketplace` (rap_work.tsx) `initial="submissions"` | `/projects/{id}/reviews`, `/projects/my-offers`, `/projects/my-tasks`, `/projects/reputation/{id}` +4 | loading empty error | `work_workspace_refine.test.tsx` | — | shell |
| `#taskmarket` | Work | Task marketplace: offers, tasks, reputation | `TaskMarketplace` (rap_work.tsx) | `/projects/{id}/reviews`, `/projects/my-offers`, `/projects/my-tasks`, `/projects/reputation/{id}` +4 | loading empty error | `work_workspace_refine.test.tsx` | — | shell |
| `#worklog` | Work | Work ledger: logged time per task | `WorkLedger` (rap_enterprise.tsx) | `/projects/my-tasks`, `/projects/tasks/{id}/ledger` | loading empty error | `screen_states.test.tsx` | — | shell |
| `#calls` | Messages | Calls (meetings view) | `Meetings` (rap_collab.tsx) `calls` | `/files`, `/files/upload`, `/meetings`, `/meetings/{id}/cancel` +11 | loading empty error | `rap_start.test.tsx` | — | shell |
| `#channels` | Messages | Team channels with threads and canvas | `Channels` (rap_collab.tsx) | `/channels`, `/channels/{id}/canvas`, `/channels/{id}/messages`, `/channels/{id}/messages/{id}` +12 | loading empty error | `channels_open.test.tsx` | `channel-history.spec.ts`, `feature-visibility.spec.ts` | shell |
| `#meetings` | Messages | Meetings: schedule, join, cancel | `Meetings` (rap_collab.tsx) | `/files`, `/files/upload`, `/meetings`, `/meetings/{id}/cancel` +11 | loading empty error | `rap_start.test.tsx` | `platform.spec.ts` | shell |
| `#messenger` | Messages | Direct messages (chats) | `Messenger` (rap_social.tsx) | `/billing/messages/quote`, `/conversations`, `/conversations/{id}/messages`, `/files` | loading empty error | `network_messages.test.tsx` | `journeys.spec.ts`, `member-journey.spec.ts`, `platform.spec.ts` | shell |
| `#backlog` | Workspace | Backlog and sprints | `Projects` (rap_projects.tsx) `initial="backlog"` | `/channels`, `/documents`, `/projects`, `/projects/{id}` +15 | loading empty error | `rap_start.test.tsx`, `work_refinement.test.tsx` | `workspace-navigation.spec.ts` | shell |
| `#docs` | Workspace | Documents editor and list | `Office` (rap_office.tsx) `initial="DOC"` | `/documents`, `/documents/{id}` | loading empty error | `files-tags.test.tsx`, `office.test.tsx` | `document-sharing.spec.ts`, `platform.spec.ts`, `workspace-navigation.spec.ts` | shell |
| `#files` | Workspace | Files: folders, upload, share, tags, views | `Files` (rap_files.tsx) | `/documents`, `/files`, `/files/{id}`, `/files/{id}/download` +17 | loading empty error | `files-tags.test.tsx`, `home.test.tsx` +2 | `files.spec.ts` | shell + colour file-type tiles, title fix |
| `#projects` | Workspace | Project boards (Kanban) | `Projects` (rap_projects.tsx) `initial="board"` | `/channels`, `/documents`, `/projects`, `/projects/{id}` +15 | loading empty error | `rap_start.test.tsx`, `work_refinement.test.tsx` | `feature-visibility.spec.ts`, `workspace-navigation.spec.ts` | shell |
| `#quality` | Workspace | Pull request review with line comments, or pasted code, with an AI review | `CodeReview` (github/CodeReview.tsx) | `/quality/review-code`, `/github/reviews/{owner}/{repo}/{number}/comments` | empty | `screen_states.test.tsx` | — | shell |
| `#repos` | Workspace | GitHub: code, commits, issues and pull requests | `GitHub` (github/GitHub.tsx) | `/github/connect`, `/github/connection`, `/github/status` | loading error | `screen_states.test.tsx` | — | shell |
| `#sheets` | Workspace | Spreadsheets editor and list | `Office` (rap_office.tsx) `initial="SHEET"` | `/documents`, `/documents/{id}` | loading empty error | `files-tags.test.tsx`, `office.test.tsx` | `platform.spec.ts` | shell |
| `#slides` | Workspace | Presentations editor and list | `Office` (rap_office.tsx) `initial="SLIDES"` | `/documents`, `/documents/{id}` | loading empty error | `files-tags.test.tsx`, `office.test.tsx` | — | shell |
| `#timeline` | Workspace | Timeline / milestones | `Projects` (rap_projects.tsx) `initial="timeline"` | `/channels`, `/documents`, `/projects`, `/projects/{id}` +15 | loading empty error | `rap_start.test.tsx`, `work_refinement.test.tsx` | `platform.spec.ts`, `workspace-navigation.spec.ts` | shell |
| `#apps` | Account | Connected accounts | `Settings` (rap_home.tsx) `initial="Connected accounts"` | `/auth/logout-all`, `/auth/me`, `/auth/me/export`, `/engineers/me` +4 | loading empty error | `legal_public.test.tsx`, `settings_account.test.tsx` | — | shell |
| `#billing` | Account | Billing and plans (billing switched off in production) | `Settings` (rap_home.tsx) `initial="Billing"` | `/auth/logout-all`, `/auth/me`, `/auth/me/export`, `/engineers/me` +4 | loading empty error | `legal_public.test.tsx`, `settings_account.test.tsx` | `billing.spec.ts` | shell |
| `#help` | Account | Help centre | `HelpCenter` (rap_enterprise.tsx) | — | static | — | `accessibility.spec.ts` | shell |
| `#notifysettings` | Account | Notification settings | `Settings` (rap_home.tsx) `initial="Notifications"` | `/auth/logout-all`, `/auth/me`, `/auth/me/export`, `/engineers/me` +4 | loading empty error | `legal_public.test.tsx`, `settings_account.test.tsx` | `account-actions.spec.ts`, `feature-visibility.spec.ts` | shell |
| `#privacydata` | Account | Privacy and data: export, delete account | `Settings` (rap_home.tsx) `initial="Privacy"` | `/auth/logout-all`, `/auth/me`, `/auth/me/export`, `/engineers/me` +4 | loading empty error | `legal_public.test.tsx`, `settings_account.test.tsx` | — | shell |
| `#security` | Account | Security: two-step verification, sign out everywhere | `Security` (rap_pages.tsx) | `/auth/logout-all`, `/auth/mfa/disable`, `/auth/mfa/enable`, `/auth/mfa/setup` +4 | empty error | `legal_public.test.tsx` | — | shell |
| `#settings` | Account | Account settings and appearance | `Settings` (rap_home.tsx) | `/auth/logout-all`, `/auth/me`, `/auth/me/export`, `/engineers/me` +4 | loading empty error | `legal_public.test.tsx`, `settings_account.test.tsx` | `auth-workos.spec.ts`, `feature-visibility.spec.ts`, `journeys.spec.ts` +1 | shell |
| `#support` | Account | Support tickets | `Support` (rap_collab.tsx) | `/support/tickets`, `/support/tickets/{id}`, `/support/tickets/{id}/close`, `/support/tickets/{id}/messages` | loading empty error | — | `platform.spec.ts` | shell |
| `#admin` | not in menu | Pointer to the separate staff console | `AdminMoved` (App.tsx) | — | static | `screen_states.test.tsx` | — | shell |
| `#browser` | not in menu | In-app browser: bookmarks, history, downloads | `Browser` (rap_collab.tsx) | `/browser/bookmarks`, `/browser/downloads`, `/browser/downloads/{id}`, `/browser/history` +2 | loading empty error | `browser_library.test.tsx` | `platform.spec.ts`, `public-discovery.spec.ts` | shell |
| `#company` | not in menu | One company page and its open jobs | `Company` (rap_jobs.tsx) | `/billing/branding/{id}`, `/companies/{id}`, `/companies/public`, `/jobs/company/{id}` | loading error | `public_refinement.test.tsx`, `search_typeahead.test.ts` | — | shell + photo company cover |
| `#contractsign` | not in menu | Review and sign one contract; deliverables | `ContractSign` (rap_pages.tsx) | `/contracts/{id}/deliverables`, `/contracts/{id}/deliverables/{id}/download`, `/contracts/{id}/deliverables/{id}/review`, `/contracts/{id}` | loading error | — | `contract-review.spec.ts` | shell |
| `#copayments` | not in menu | Payment records for hiring side | `CoPayments` (rap_work.tsx) | `/payments/transactions`, `/payments/wallet` | loading empty error | `screen_states.test.tsx` | — | shell |
| `#engineer` | not in menu | Another member's profile: connect, message, invite, block | `EngineerDetail` (rap_pages.tsx) | `/applications/jobs/{id}/invite/{id}`, `/blocks`, `/blocks/{id}`, `/connections` +5 | loading empty error | — | `journeys.spec.ts`, `member-journey.spec.ts`, `safety.spec.ts` | shell + photo cover |
| `#freelancework` | not in menu | AI-matched freelance and contract work | `Recs` (rap_home.tsx) `kind="freelance"` | `/matching/{id}/status`, `/matching/recommendations`, `/saved-jobs`, `/saved-jobs/{id}` | loading empty error | `jobs_refine.test.tsx`, `recs_dismiss.test.tsx` +1 | — | shell |
| `#group` | not in menu | One community: posts and members | `GroupDetail` (rap_pages.tsx) | `/groups`, `/groups/{id}`, `/groups/{id}/{…}`, `/groups/{id}/posts` +2 | loading empty error | `screen_states.test.tsx` | — | shell + photo group cover |
| `#impressum` | not in menu | Legal notice (in-app) | `Impressum` (rap_pages.tsx) | — | static | `legal.test.tsx`, `legal_public.test.tsx` | — | shell |
| `#jobdetail` | not in menu | One job: details, match panel, apply, save | `JobDetail` (rap_pages.tsx) | `/applications/jobs/{id}`, `/applications/me`, `/jobs/{id}`, `/saved-jobs` +1 | loading error | — | `journeys.spec.ts`, `navigation.spec.ts`, `public-discovery.spec.ts` | shell + photo job-detail cover |
| `#notifications` | not in menu | Notifications grouped by time; mark read | `Notifications` (rap_social.tsx) | `/notifications`, `/notifications/{id}/read`, `/notifications/read-all` | loading empty error | `home_account_polish.test.tsx` | `account-actions.spec.ts`, `platform.spec.ts` | shell |
| `#postjob` | not in menu | Post a job | `PostJob` (rap_home.tsx) | `/companies/me`, `/jobs` | error (validation and server) | `codash_postjob_states.test.tsx` | `journeys.spec.ts` | shell |
| `#privacy` | not in menu | Privacy policy (in-app) | `Privacy` (rap_pages.tsx) | — | static | `legal.test.tsx`, `legal_public.test.tsx` +1 | `accessibility.spec.ts`, `journeys.spec.ts` | shell |
| `#project` | not in menu | One project workspace | `Projects` (rap_projects.tsx) `initial="workspace"` | `/channels`, `/documents`, `/projects`, `/projects/{id}` +15 | loading empty error | `rap_start.test.tsx`, `work_refinement.test.tsx` | — | shell |
| `#recs` | not in menu | AI-matched jobs with reasons; save or mark Not relevant | `Recs` (rap_home.tsx) | `/matching/{id}/status`, `/matching/recommendations`, `/saved-jobs`, `/saved-jobs/{id}` | loading empty error | `jobs_refine.test.tsx`, `recs_dismiss.test.tsx` +1 | `platform.spec.ts` | shell |
| `#search` | not in menu | Global search results | `Search` (rap_pages.tsx) | — | loading error | `ChannelSearch.test.tsx`, `browser_library.test.tsx` +5 | — | shell |
| `#sharedfile` | not in menu | A file shared by link | `SharedFile` (rap_files.tsx) `token={readRoute().id}` | `/files/shared/{…}` | loading error | `screen_states.test.tsx` | — | shell |
| `#talent` | not in menu | Find talent: search and invite professionals | `Talent` (rap_work.tsx) | `/applications/jobs/{id}/invite/{id}`, `/engineers/search` | loading error | `jobs_refine.test.tsx` | — | shell |
| `#terms` | not in menu | Terms (in-app) | `Terms` (rap_pages.tsx) | — | static | `legal.test.tsx`, `legal_public.test.tsx` +1 | `accessibility.spec.ts` | shell |
| `#work` | not in menu | Freelance work hub: proposals, active work, matches | `Work` (rap_work.tsx) | `/applications/jobs/{id}`, `/billing/me`, `/engineers/me`, `/jobs` +4 | loading empty error | `browser_library.test.tsx`, `home.test.tsx` +3 | — | shell |
| `#workspace` | not in menu | Workspace hub: create tiles, templates, all tools, recent and shared files | `Workspace` (rap_pages.tsx) | `/contracts/me`, `/documents`, `/projects`, `/projects/my-offers` +3 | loading empty error | `home.test.tsx`, `workspace_hub.test.tsx` | `platform.spec.ts`, `responsive.spec.ts` | shell + colour tool tiles |

Sign-in, registration, password reset and the auth callback (`#login`, `#register`, `#forgot`,
`#reset`, `#callback`) are rendered by `AuthFlow` (`rap_auth.tsx`) outside the shell. They are covered by
`auth-workos.spec.ts`, `journeys.spec.ts` and `responsive.spec.ts` (320px fix `adf8a668`). Unknown
routes render `NotFound`.

## Public site (`apps/web/src/app`, server-rendered)

| Path | Purpose | Data | Unit tests | E2E | v6 |
|---|---|---|---|---|---|
| `/[...slug]` | Legacy paths: redirect into the app (`LegacyRedirect`), not indexed | static | — | `figma-smoke.spec.ts`, `public-discovery.spec.ts`, `seo-ssr.spec.ts` | v5 (no v6 change) |
| `/about` | About Remote AI Platform | static | — | — | photo page hero |
| `/accessibility` | Accessibility Statement | static | — | — | photo page hero |
| `/auth/callback` | Sign-in callback | `fetchBackendUser` | — | — | v5 (no v6 change) |
| `/community-guidelines` | Community Guidelines | static | — | — | photo page hero |
| `/companies/[id]` | Public company page | `fetchCompany`, `fetchCompanyJobs` | `app/public_refinement.test.tsx`, `figma/company_follow.test.tsx` +2 | — | photo cover |
| `/contact` | Contact us | static | — | — | photo page hero |
| `/contacts/callback` | Google contacts import callback | client call to the API | — | — | v5 (no v6 change) |
| `/cookies` | Cookie Policy | static | — | — | photo page hero |
| `/copyright` | Copyright and Takedown Policy | static | — | — | photo page hero |
| `/employer-terms` | Job Posting and Employer Terms | static | `app/pricing/pricing.test.tsx` | — | photo page hero |
| `/guides/[slug]` | One guide | `fetchLandingStats` | `lib/seoRank.test.ts`, `lib/structuredData.test.ts` | `seo-ssr.spec.ts` | photo page hero |
| `/guides` | Guides index | static guide content (`lib/guides`) | `lib/seoRank.test.ts`, `lib/structuredData.test.ts` | `seo-ssr.spec.ts` | photo page hero |
| `/help` | Help centre | static | — | — | photo page hero |
| `/impressum` | Legal notice | static | `lib/brand.test.tsx` | — | photo page hero |
| `/jobs/[id]` | Public job page | `fetchLandingJobs`, `fetchPublicJob` | `app/public_refinement.test.tsx`, `app/sitemap.test.ts` +2 | `figma-smoke.spec.ts`, `navigation.spec.ts` | v5 (no v6 change) |
| `/legal` | Legal | static | `app/legal_public.test.tsx` | — | photo page hero |
| `/` | Landing: search, live counts, latest jobs, five pillars, photo band, FAQ | `fetchLandingJobs`, `fetchLandingStats` | — | `figma-smoke.spec.ts`, `public-discovery.spec.ts`, `seo-ssr.spec.ts` | photo hero, pillar icons, photo band |
| `/people/[id]` | Public profile (members who chose public) | `fetchPerson` | `app/public_refinement.test.tsx` | — | photo cover |
| `/posts/[id]` | Public post | `fetchPost` | `app/public_refinement.test.tsx`, `figma/search_typeahead.test.ts` | — | v5 (no v6 change) |
| `/pricing` | Plans (shows coming soon while billing is off) | `fetchCatalog` | `app/pricing/pricing.test.tsx` | `billing.spec.ts` | photo page hero |
| `/privacy` | Privacy Policy | static | `lib/brand.test.tsx` | — | photo page hero |
| `/remote-jobs/[topic]/[skill]` | Jobs by role and skill | `LandingPage`: `fetchLandingJobs`, `fetchLandingStats` | `app/public_refinement.test.tsx`, `lib/brand.test.tsx` +2 | `job-filters.spec.ts`, `public-discovery.spec.ts`, `seo-ssr.spec.ts` | photo page hero |
| `/remote-jobs/[topic]/in/[place]` | Jobs by role in a place | `LandingPage`: `fetchLandingJobs`, `fetchLandingStats` | `app/public_refinement.test.tsx`, `lib/brand.test.tsx` +2 | `job-filters.spec.ts`, `public-discovery.spec.ts`, `seo-ssr.spec.ts` | photo page hero |
| `/remote-jobs/[topic]` | Jobs by role or category | `LandingPage`: `fetchLandingJobs`, `fetchLandingStats` | `app/public_refinement.test.tsx`, `lib/brand.test.tsx` +2 | `job-filters.spec.ts`, `public-discovery.spec.ts`, `seo-ssr.spec.ts` | photo page hero |
| `/remote-jobs/at/[employer]` | One employer's jobs | `fetchEmployer`, `fetchEmployers` | `app/public_refinement.test.tsx`, `lib/landing.test.ts` +1 | — | photo page hero |
| `/remote-jobs/at` | Companies hiring remotely | `fetchEmployers` | `app/public_refinement.test.tsx`, `lib/landing.test.ts` +1 | — | photo page hero |
| `/remote-jobs/in/[place]` | Jobs in one country or region | `LandingPage`: `fetchLandingJobs`, `fetchLandingStats` | `lib/brand.test.tsx`, `lib/seoRank.test.ts` | `public-discovery.spec.ts` | photo page hero |
| `/remote-jobs/in` | Jobs by country index | `RemoteHub`: `fetchLandingJobs`, `fetchLandingStats` | `lib/brand.test.tsx`, `lib/seoRank.test.ts` | `public-discovery.spec.ts` | photo page hero |
| `/remote-jobs` | All remote jobs with filters | `fetchFilteredJobs`, `fetchLandingJobs` | `app/public_refinement.test.tsx`, `lib/brand.test.tsx` +2 | `job-filters.spec.ts`, `public-discovery.spec.ts`, `seo-ssr.spec.ts` | photo page hero |
| `/remote-work` | Remote work hub | `RemoteHub`: `fetchLandingJobs`, `fetchLandingStats` | — | — | photo page hero |
| `/security` | Security Policy | static | — | — | photo page hero |
| `/sitemap` | Human site map | `fetchEmployers` | — | `seo-ssr.spec.ts` | v5 (no v6 change) |
| `/status` | Service status | static | `lib/brand.test.tsx` | `public-discovery.spec.ts` | v5 (no v6 change) |
| `/terms` | Terms of Service | static | `lib/brand.test.tsx` | — | photo page hero |
| `/trust` | Trust and Security | static | `lib/brand.test.tsx` | `public-discovery.spec.ts` | photo page hero |
| `/upgrade` | Plan comparison | `fetchCatalog` | `app/upgrade/upgrade.test.tsx`, `figma/upgrade.test.tsx` | — | photo page hero |
| `/work-from-home-jobs` | Work-from-home hub | `RemoteHub`: `fetchLandingJobs`, `fetchLandingStats` | — | — | photo page hero |

## Staff console (`apps/admin`, admin.remoteaiplatform.com)

All screens need a staff (`ADMIN`) account and two-step verification. v6 applies to every screen:
module colours restored, filled colour menu tiles, photo banner per module. "Changes" screens are
read-only when the console points at the wrong environment.

| Screen | Module | Component | Endpoints | States | Unit tests | E2E | v6 |
|---|---|---|---|---|---|---|---|
| `#overview` Operations overview | Dashboard | `Overview` (modules.tsx) | `/admin/deploy/status`, `/admin/health/details`, `/admin/kpis`, `/admin/support/tickets` +2 | loading empty error | `screens.test.tsx` | — | shell + colour queue tiles |
| `#users` User directory | User Management | `People` (modules.tsx) | `/admin/users`, `/admin/users/{…}` | loading empty error | `modules.test.tsx` | — | shell + avatars |
| `#staff` Staff & roles | User Management | `StaffRoles` (staff.tsx) | `/admin/me/permissions`, `/admin/staff-roles/{…}` | loading empty error | — | `responsive.spec.ts`, `staff-console.spec.ts` | shell |
| `#companies` Company directory | User Management | `Organisations` (modules.tsx) | `/companies/public` | loading empty error | `screens.test.tsx` | — | shell |
| `#verifications` Identity verification | User Management | `Verifications` (modules.tsx) | `/trust/verifications`, `/trust/verifications/{…}` | loading empty error | `modules.test.tsx` | — | shell |
| `#reports` Review queue | Trust & Safety | `Moderation` (modules.tsx) | `/moderation/reports`, `/moderation/reports/{…}` | loading empty error | `Console.test.tsx`, `modules.test.tsx` | — | shell |
| `#decisions` Moderation history | Trust & Safety | `Moderation` (modules.tsx) | `/moderation/reports`, `/moderation/reports/{…}` | loading empty error | `Console.test.tsx`, `modules.test.tsx` | — | shell |
| `#restricted` Restricted accounts | Trust & Safety | `People` (modules.tsx) | `/admin/users`, `/admin/users/{…}` | loading empty error | `modules.test.tsx` | — | shell + avatars |
| `#jobs` Job listings | Marketplace | `Jobs` (modules.tsx) | `/admin/jobs`, `/admin/jobs/{…}` | loading empty error | `modules.test.tsx` | `responsive.spec.ts` | shell |
| `#sources` Job sources | Marketplace | `JobSources` (modules.tsx) | `/admin/sync-logs` | loading empty error | `screens.test.tsx` | — | shell |
| `#background` Background processing | Marketplace | `Background` (background.tsx) | `/admin/background/dead-letters`, `/admin/background/dead-letters/{…}`, `/admin/background/overview`, `/admin/background/runs` +8 | loading empty error | `Console.test.tsx`, `modules.test.tsx` | — | shell |
| `#contracts` Contracts | Marketplace | `Contracts` (modules.tsx) | `/admin/contracts` | loading empty error | `Console.test.tsx` | — | shell |
| `#portfolio` Project portfolio | Delivery Operations | `ProjectPortfolio` (operations.tsx) | `/admin/operations/projects`, `/admin/operations/projects/{…}` | loading empty error | `modules.test.tsx` | `operations-console.spec.ts` | shell |
| `#operations` Platform operations | Delivery Operations | `PlatformOperations` (operations.tsx) | `/admin/operations/summary` | loading empty error | — | `operations-console.spec.ts` | shell |
| `#revenue` Revenue | Billing & Revenue | `BillingRevenue` (billing.tsx) | `/admin/billing/revenue` | loading empty error | `billing.test.tsx` | — | shell |
| `#purchases` Purchases & refunds | Billing & Revenue | `BillingPurchases` (billing.tsx) | `/admin/billing/purchases`, `/admin/billing/purchases/{…}` | loading empty error | `billing.test.tsx` | — | shell |
| `#subscriptions` Subscriptions | Billing & Revenue | `BillingSubscriptions` (billing.tsx) | `/admin/billing/subscriptions` | loading empty error | `screens.test.tsx` | — | shell |
| `#entitlements` Entitlements | Billing & Revenue | `BillingEntitlements` (billing.tsx) | `/admin/billing/entitlements`, `/admin/billing/entitlements/{…}` | loading empty error | `screens.test.tsx` | — | shell |
| `#prices` Prices | Billing & Revenue | `BillingPrices` (billing.tsx) | `/admin/billing/plans`, `/admin/billing/plans/{…}` | loading empty error | `billing.test.tsx` | — | shell |
| `#tickets` Ticket queue | Customer Support | `Support` (modules.tsx) | `/admin/support/tickets` | loading empty error | `modules.test.tsx`, `refine.test.tsx` | — | shell |
| `#mytickets` My assigned tickets | Customer Support | `Support` (modules.tsx) | `/admin/support/tickets` | loading empty error | `modules.test.tsx`, `refine.test.tsx` | — | shell |
| `#resolved` Resolved tickets | Customer Support | `Support` (modules.tsx) | `/admin/support/tickets` | loading empty error | `modules.test.tsx`, `refine.test.tsx` | — | shell |
| `#ai` AI usage & allowances | AI & Automation | `AiUsage` (modules.tsx) | `/admin/matching/quality` | loading empty error | `screens.test.tsx` | — | shell |
| `#assistant` Assistant activity | AI & Automation | `AssistantActivity` (modules.tsx) | `/admin/assistant-actions` | loading empty error | `screens.test.tsx` | — | shell |
| `#flags` Feature flags | Platform Configuration | `FeatureFlags` (staff.tsx) | `/admin/feature-flags/state`, `/admin/feature-flags/{…}`, `/admin/me/permissions` | loading empty error | `modules.test.tsx` | `staff-console.spec.ts` | shell |
| `#integrations` Integrations | Platform Configuration | `Integrations` (modules.tsx) | `/admin/slack/identities`, `/admin/slack/identities/{…}`, `/admin/slack/link-code` | loading empty error | `Console.test.tsx` | — | shell |
| `#announcements` Announcements | Platform Configuration | `Announcements` (modules.tsx) | `/admin/announcements`, `/admin/announcements/{…}` | loading empty error | `Console.test.tsx` | — | shell |
| `#status` System status | Platform Configuration | `SystemStatus` (modules.tsx) | `/admin/health/details` | loading empty error | `screens.test.tsx` | — | shell |
| `#deploy` Deploy & containers | Platform Configuration | `DeployStatus` (dashboard.tsx) | `/admin/deploy/status` | loading empty error | `dashboard.test.tsx` | — | shell |
| `#incidents` Incidents | Platform Configuration | `Incidents` (incidents.tsx) | `/admin/incidents` | loading empty error | `Console.test.tsx`, `incidents.test.tsx` | — | shell |
| `#inventory` Operations inventory | Platform Configuration | `OperationsInventory` (inventory.tsx) | `/admin/operations/inventory` | loading empty error | `inventory.test.tsx` | — | shell |
| `#catalogue` Service catalogue | Platform Configuration | `ServiceCatalogue` (catalogue.tsx) | `/admin/catalogue` | loading empty error | `screens.test.tsx` | — | shell |
| `#backups` Backups | Platform Configuration | `Backups` (catalogue.tsx) | `/admin/backups` | loading empty error | `Console.test.tsx` | — | shell |
| `#usage` Usage & limits | Platform Configuration | `UsageLimits` (modules.tsx) | `/admin/usage` | loading empty error | `screens.test.tsx` | — | shell |
| `#google` Google search | Platform Configuration | `GoogleSearch` (modules.tsx) | `/admin/search-status` | loading empty error | `screens.test.tsx` | — | shell |
| `#audit` Audit log | Compliance & Audit | `Audit` (modules.tsx) | `/admin/audit-events` | loading empty error | `Console.test.tsx` | — | shell |
| `#security` Security events | Compliance & Audit | `Audit` (modules.tsx) | `/admin/audit-events` | loading empty error | `Console.test.tsx` | — | shell |

## Gaps

- **Closed on 2026-12-14** (Sub-agent G): `#codash` now shows a loading state and an error with retry
  for its analytics card; `#postjob` already showed server errors and now has a test for them. Every app
  screen that had neither a unit test nor an E2E spec (`#admin`, `#copayments`, `#dash`, `#earnings`,
  `#group`, `#quality`, `#repos`, `#sharedfile`, `#suggestions`, `#worklog`) is covered by
  `screen_states.test.tsx`, and the eleven console screens without one by `apps/admin/src/console/screens.test.tsx`.
  `#channels` opens the most recently active channel on desktop (`channels_open.test.tsx`).
- **Visual check**: v6 screenshots were taken of Home, Feed, Profile, Network, Groups, Jobs, Messages,
  Notifications, Workspace, Files, Meetings, Settings, the landing, pricing and remote-jobs pages and
  eight console screens. Editors (Docs, Sheets, Slides), the meeting room, contract detail and boards
  with real data were not screenshotted with content.
- **"static"** in States or Data means the screen fetches nothing by design (legal pages, help).
- **Coverage is matched by name**: a test listed for a public hub may exercise the shared hub
  component rather than that exact path. `#overview` in the console is tested in `screens.test.tsx`; its
  KPI cards are also covered by `dashboard.test.tsx`.

