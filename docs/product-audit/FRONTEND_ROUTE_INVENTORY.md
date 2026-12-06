# Frontend route inventory

Source of truth: `apps/web/src/figma/App.tsx` (`REG`, hash routes `#route[/id]`) and the navigation catalog in `apps/web/src/figma/rap_shell.tsx`. Generated from source on 2026-12-06; regenerate rather than hand-edit.

Unknown routes render `NotFound`. Signed-out visitors on `#feed`/`#home` are sent to `#jobs`. Auth screens (`AUTH_ROUTES` in `live.ts`) render `AuthFlow` outside the shell.

## Member app (hash routes)

| Route | Component | Section | Nav label | Deep-linkable id |
|---|---|---|---|---|
| `#submissions` | `() => <TaskMarketplace initial="submissions" />` | Work | Deliverables |  |
| `#reviews` | `() => <TaskMarketplace initial="reviews" />` | Work | Reviews & ratings |  |
| `#worklog` | `WorkLedger` | Work | Time & activity |  |
| `#help` | `HelpCenter` | Account | Help center |  |
| `#meetings` | `Meetings` | Messages | Meetings |  |
| `#support` | `Support` | Account | Support tickets |  |
| `#assistant` | `Assistant` | Home | AI assistant |  |
| `#channels` | `Channels` | Messages | Channels |  |
| `#files` | `Files` | Workspace | Files |  |
| `#sharedfile` | `() => <SharedFile token={readRoute().id} />` | Workspace | — | yes |
| `#freelancework` | `() => <Recs kind="freelance" />` | Work | — |  |
| `#docs` | `() => <Office initial="DOC" />` | Workspace | Documents |  |
| `#sheets` | `() => <Office initial="SHEET" />` | Workspace | Spreadsheets |  |
| `#slides` | `() => <Office initial="SLIDES" />` | Workspace | Presentations |  |
| `#invitations` | `() => <Network view="invitations" />` | Network | Invitations |  |
| `#suggestions` | `Engineers` | Network | People you may know |  |
| `#calls` | `() => <Meetings calls />` | Messages | Calls |  |
| `#backlog` | `() => <Projects initial="backlog" />` | Workspace | Backlog & sprints |  |
| `#timeline` | `() => <Projects initial="timeline" />` | Workspace | Timeline |  |
| `#repos` | `() => (` | Workspace | Repositories |  |
| `#home` | `Home` | Home | Overview |  |
| `#notifysettings` | `() => <Settings initial="Notifications" />` | Account | Notification settings |  |
| `#privacydata` | `() => <Settings initial="Privacy" />` | Account | Privacy & data |  |
| `#billing` | `() => <Settings initial="Billing" />` | Account | Billing & plans |  |
| `#apps` | `() => <Settings initial="Connected accounts" />` | Account | Connected apps |  |
| `#browser` | `Browser` | Workspace | Web browser |  |
| `#engineer` | `EngineerDetail` | Network | — | yes |
| `#jobdetail` | `JobDetail` | Jobs | — | yes |
| `#contractsign` | `ContractSign` | Work | — | yes |
| `#workspace` | `Workspace` | Workspace | Workspace |  |
| `#project` | `() => <Projects initial="workspace" />` | Workspace | — |  |
| `#quality` | `Quality` | Workspace | Code review |  |
| `#security` | `Security` | Account | Security & verification |  |
| `#search` | `Search` | Home | — |  |
| `#coprofile` | `CoProfile` | Network | My company page |  |
| `#copayments` | `CoPayments` | Work | — |  |
| `#taskmarket` | `TaskMarketplace` | Work | Proposals & offers |  |
| `#terms` | `Terms` | — (not in nav) | — |  |
| `#privacy` | `Privacy` | — (not in nav) | — |  |
| `#impressum` | `Impressum` | — (not in nav) | — |  |
| `#group` | `GroupDetail` | Network | — | yes |
| `#dash` | `Dashboard` | Jobs | Career insights |  |
| `#recs` | `Recs` | Jobs | — |  |
| `#applications` | `Applications` | Jobs | Job tracker |  |
| `#saved` | `Saved` | Jobs | Saved jobs |  |
| `#engineers` | `Engineers` | Network | People |  |
| `#companies` | `Companies` | Network | Company pages |  |
| `#settings` | `Settings` | Account | Account settings |  |
| `#onboarding` | `Onboarding` | Jobs | Job preferences |  |
| `#codash` | `CoDash` | Jobs | Hiring dashboard |  |
| `#postjob` | `PostJob` | Jobs | — |  |
| `#candidates` | `Candidates` | Jobs | Applicants |  |
| `#cojobs` | `CoJobs` | Jobs | Manage postings |  |
| `#admin` | `AdminMoved` | — (not in nav) | — |  |
| `#projects` | `() => <Projects initial="board" />` | Workspace | Boards |  |
| `#ride` | `TalentMatching` | Jobs | Talent matching |  |
| `#jobs` | `Jobs` | Jobs | Job search |  |
| `#profile` | `Profile` | Network | My profile |  |
| `#network` | `Network` | Network | Connections |  |
| `#company` | `Company` | Network | — | yes |
| `#work` | `Work` | Work | Browse projects |  |
| `#talent` | `Talent` | Jobs | — |  |
| `#contracts` | `Contracts` | Work | Contracts |  |
| `#earnings` | `Earnings` | Work | Payments |  |
| `#feed` | `Feed` | Home | Feed |  |
| `#groups` | `Groups` | Network | Communities |  |
| `#events` | `Events` | Network | Events |  |
| `#messenger` | `Messenger` | Messages | Chats |  |
| `#notifications` | `Notifications` | — (not in nav) | — |  |

## Public server-rendered routes (Next.js App Router, `apps/web/src/app`)

These are SEO-facing and must keep their URLs, metadata, JSON-LD and sitemap entries during any redesign.

| Path | File |
|---|---|
| `/[...slug]` | `apps/web/src/app/[...slug]/page.tsx` |
| `/about` | `apps/web/src/app/about/page.tsx` |
| `/accessibility` | `apps/web/src/app/accessibility/page.tsx` |
| `/auth/callback` | `apps/web/src/app/auth/callback/page.tsx` |
| `/community-guidelines` | `apps/web/src/app/community-guidelines/page.tsx` |
| `/companies/[id]` | `apps/web/src/app/companies/[id]/page.tsx` |
| `/contact` | `apps/web/src/app/contact/page.tsx` |
| `/contacts/callback` | `apps/web/src/app/contacts/callback/page.tsx` |
| `/cookies` | `apps/web/src/app/cookies/page.tsx` |
| `/copyright` | `apps/web/src/app/copyright/page.tsx` |
| `/employer-terms` | `apps/web/src/app/employer-terms/page.tsx` |
| `/guides/[slug]` | `apps/web/src/app/guides/[slug]/page.tsx` |
| `/guides` | `apps/web/src/app/guides/page.tsx` |
| `/help` | `apps/web/src/app/help/page.tsx` |
| `/impressum` | `apps/web/src/app/impressum/page.tsx` |
| `/jobs/[id]` | `apps/web/src/app/jobs/[id]/page.tsx` |
| `/legal` | `apps/web/src/app/legal/page.tsx` |
| `/` | `apps/web/src/app/page.tsx` |
| `/people/[id]` | `apps/web/src/app/people/[id]/page.tsx` |
| `/posts/[id]` | `apps/web/src/app/posts/[id]/page.tsx` |
| `/pricing` | `apps/web/src/app/pricing/page.tsx` |
| `/privacy` | `apps/web/src/app/privacy/page.tsx` |
| `/remote-jobs/[topic]/[skill]` | `apps/web/src/app/remote-jobs/[topic]/[skill]/page.tsx` |
| `/remote-jobs/[topic]/in/[place]` | `apps/web/src/app/remote-jobs/[topic]/in/[place]/page.tsx` |
| `/remote-jobs/[topic]` | `apps/web/src/app/remote-jobs/[topic]/page.tsx` |
| `/remote-jobs/at/[employer]` | `apps/web/src/app/remote-jobs/at/[employer]/page.tsx` |
| `/remote-jobs/at` | `apps/web/src/app/remote-jobs/at/page.tsx` |
| `/remote-jobs/in/[place]` | `apps/web/src/app/remote-jobs/in/[place]/page.tsx` |
| `/remote-jobs/in` | `apps/web/src/app/remote-jobs/in/page.tsx` |
| `/remote-jobs` | `apps/web/src/app/remote-jobs/page.tsx` |
| `/remote-work` | `apps/web/src/app/remote-work/page.tsx` |
| `/security` | `apps/web/src/app/security/page.tsx` |
| `/sitemap` | `apps/web/src/app/sitemap/page.tsx` |
| `/status` | `apps/web/src/app/status/page.tsx` |
| `/terms` | `apps/web/src/app/terms/page.tsx` |
| `/trust` | `apps/web/src/app/trust/page.tsx` |
| `/upgrade` | `apps/web/src/app/upgrade/page.tsx` |
| `/work-from-home-jobs` | `apps/web/src/app/work-from-home-jobs/page.tsx` |

Also: `robots.ts`, `sitemap.xml`, `sitemaps/`, `manifest.ts`, `api/` route handlers, `health/`, `not-found.tsx`.

