# v4 route matrix

Every route of the customer app (`apps/web`: Next.js public pages + hash routes in `src/figma/App.tsx`) and the staff console (`apps/admin`, hash routes in `console/Console.tsx`).

Status: todo / in-progress / done. 'done' = AFTER screenshots reviewed and fixed (see PROGRESS.md).

| URL | Role | Purpose | Current UX problems | v4 design | Status | Responsive | A11y | Tests |
|---|---|---|---|---|---|---|---|---|
| `/` | visitor | Landing: live remote jobs, topics, places, guides, FAQ | Long marketing page, emoji flags, decorative illustrations | Compact top nav; dense hero with live job list preview; capability sections; FAQ; legal footer | todo | – | – | – |
| `/pricing` | visitor | Plans (Free during launch) | Check after screenshot | Honest plan table, 'Free during launch', FAQ | todo | – | – | – |
| `/upgrade` | member | Premium entry (billing off) | Check | Plan summary, no payment | todo | – | – | – |
| `/about` | visitor | About the product | Check | Content page template | todo | – | – | – |
| `/help` | visitor | Public help index | Check | Help centre search + topics | todo | – | – | – |
| `/contact` | visitor | Contact form/address | Check | Form card, contact@ address | todo | – | – | – |
| `/join` | visitor | Sign-up landing / invite | Check | Split brand + form card | todo | – | – | – |
| `/invite` | visitor | Invite landing | Check | Split brand + form card | todo | – | – | – |
| `/status` | visitor | Public status | Check | Status list | todo | – | – | – |
| `/trust` | visitor | Trust centre | Check | Content template | todo | – | – | – |
| `/security` | visitor | Security policy page | Check | Legal template | todo | – | – | – |
| `/terms` | visitor | Terms | Check | Legal template with TOC | todo | – | – | – |
| `/privacy` | visitor | Privacy policy | Check | Legal template with TOC | todo | – | – | – |
| `/cookies` | visitor | Cookie policy | Check | Legal template | todo | – | – | – |
| `/impressum` | visitor | Impressum | Check | Legal template | todo | – | – | – |
| `/legal` | visitor | Legal index | Check | Legal index list | todo | – | – | – |
| `/accessibility` | visitor | Accessibility statement | Check | Legal template | todo | – | – | – |
| `/copyright` | visitor | Copyright policy | Check | Legal template | todo | – | – | – |
| `/employer-terms` | visitor | Employer terms | Check | Legal template | todo | – | – | – |
| `/community-guidelines` | visitor | Community guidelines | Check | Legal template | todo | – | – | – |
| `/sitemap` | visitor | HTML sitemap | Check | Link index | todo | – | – | – |
| `/guides` | visitor | Remote-work guides index | Cover art illustrations | Article list | todo | – | – | – |
| `/guides/[slug]` | visitor | Guide article | Check | Reading column 680px | todo | – | – | – |
| `/remote-jobs` | visitor | SEO job hub | Check | Job list + filters | todo | – | – | – |
| `/remote-jobs/[topic]` | visitor | Jobs by topic | Check | Job list template | todo | – | – | – |
| `/remote-jobs/[topic]/[skill]` | visitor | Jobs by topic+skill | Check | Job list template | todo | – | – | – |
| `/remote-jobs/[topic]/in/[place]` | visitor | Jobs by topic+place | Check | Job list template | todo | – | – | – |
| `/remote-jobs/in` | visitor | Places index | Check | Link grid | todo | – | – | – |
| `/remote-jobs/in/[place]` | visitor | Jobs by place | Check | Job list template | todo | – | – | – |
| `/remote-jobs/at` | visitor | Employers index | Check | Link grid | todo | – | – | – |
| `/remote-jobs/at/[employer]` | visitor | Jobs by employer | Check | Job list template | todo | – | – | – |
| `/remote-salaries` | visitor | Salary index | Check | Table | todo | – | – | – |
| `/remote-salaries/[role]` | visitor | Salary by role | Check | Table | todo | – | – | – |
| `/remote-work` | visitor | Remote work hub | Check | Content template | todo | – | – | – |
| `/work-from-home-jobs` | visitor | WFH hub | Check | Job list template | todo | – | – | – |
| `/tools/[tool]` | visitor | Free tools | Check | Tool card | todo | – | – | – |
| `/jobs/[id]` | visitor | Public job page | Check | Job detail two-column | todo | – | – | – |
| `/companies/[id]` | visitor | Public company page | Check | Page header + tabs | todo | – | – | – |
| `/people/[id]` | visitor | Public profile | Check | Profile header + sections | todo | – | – | – |
| `/groups/[id]` | visitor | Public group page | Check | Group header | todo | – | – | – |
| `/events/[id]` | visitor | Public event page | Check | Event header | todo | – | – | – |
| `/posts/[id]` | visitor | Public post page | Check | Single post card | todo | – | – | – |
| `/[...slug]` | visitor | Catch-all (404 / redirects) | Check | Error template | todo | – | – | – |
| `not-found` | visitor | 404 | Check | Error template with search + links | todo | – | – | – |
| `global-error` | visitor | Crash page | Check | Error template with retry | todo | – | – | – |
| `/auth/callback` | visitor | OAuth callback | Transitional | Centered progress | todo | – | – | – |
| `/contacts/callback` | member | Google contacts callback | Transitional | Centered progress | todo | – | – | – |
| `#login` | visitor | Sign in (email code / WorkOS) | Check | FB split: brand left, card right | todo | – | – | – |
| `#register` | visitor | Create account | Check | FB split | todo | – | – | – |
| `#forgot` | visitor | Account recovery | Check | FB split | todo | – | – | – |
| `#reset` | visitor | Reset | Check | FB split | todo | – | – | – |
| `#callback` | visitor | Auth callback | Transitional | Centered progress | todo | – | – | – |
| `#feed` | member | Home: Home feed | Check before screenshot | LinkedIn-style profile card left, feed centre, rail right | todo | – | – | – |
| `#home` | member | Home: Dashboard (your day) | Check before screenshot | Overview cards | todo | – | – | – |
| `#assistant` | member | Home: AI assistant | Check before screenshot | Mature chat layout | todo | – | – | – |
| `#search` | any | Home: Search everything | Check before screenshot | Grouped results tabs | todo | – | – | – |
| `#notifications` | member | Home: Notifications | Check before screenshot | Notification list w/ filters | todo | – | – | – |
| `#profile` | member | Network: My profile | Check before screenshot | Profile header, sections | todo | – | – | – |
| `#network` | member | Network: My network | Check before screenshot | Connections grid | todo | – | – | – |
| `#suggestions` | member | Network: People you may know | Check before screenshot | Suggestion cards grid | todo | – | – | – |
| `#invitations` | member | Network: Invitations | Check before screenshot | List rows | todo | – | – | – |
| `#companies` | any | Network: Company pages | Check before screenshot | Directory | todo | – | – | – |
| `#company` | any | Network: Company page (detail) | Check before screenshot | Page header + tabs | todo | – | – | – |
| `#coprofile` | member | Network: My company page | Check before screenshot | Editor | todo | – | – | – |
| `#groups` | member | Network: Groups | Check before screenshot | Groups list | todo | – | – | – |
| `#group` | member | Network: Group (detail) | Check before screenshot | Group header + feed | todo | – | – | – |
| `#events` | member | Network: Events | Check before screenshot | Event list/detail | todo | – | – | – |
| `#engineers` | any | Network: Find people (directory) | Check before screenshot | Directory w/ filters | todo | – | – | – |
| `#engineer` | any | Network: Professional profile (detail) | Check before screenshot | Profile view | todo | – | – | – |
| `#member` | member | Network: Member page | Check before screenshot | Profile view | todo | – | – | – |
| `#messenger` | member | Messages: Chats | Check before screenshot | Slack/Messenger 3-pane | todo | – | – | – |
| `#channels` | member | Messages: Channels | Check before screenshot | Slack-like | todo | – | – | – |
| `#meetings` | member | Messages: Meetings | Check before screenshot | Zoom-like list + room | todo | – | – | – |
| `#calls` | member | Messages: Calls | Check before screenshot | Call log | todo | – | – | – |
| `#jobs` | any | Jobs: Search jobs | Check before screenshot | LinkedIn Jobs list+detail | todo | – | – | – |
| `#jobdetail` | any | Jobs: Job detail | Check before screenshot | Two-column | todo | – | – | – |
| `#recs` | member | Jobs: Recommended jobs | Check before screenshot | List | todo | – | – | – |
| `#saved` | member | Jobs: Saved jobs | Check before screenshot | List | todo | – | – | – |
| `#applications` | member | Jobs: Job tracker | Check before screenshot | Table/kanban | todo | – | – | – |
| `#dash` | member | Jobs: My career insights | Check before screenshot | Real figures only | todo | – | – | – |
| `#codash` | member | Jobs: Hiring overview | Check before screenshot | Real figures | todo | – | – | – |
| `#cojobs` | member | Jobs: Job postings | Check before screenshot | Table | todo | – | – | – |
| `#postjob` | member | Jobs: Post a job | Check before screenshot | Form layout | todo | – | – | – |
| `#candidates` | member | Jobs: Applicants | Check before screenshot | Table + drawer | todo | – | – | – |
| `#ride` | member | Jobs: Recommended talent | Check before screenshot | Cards | todo | – | – | – |
| `#work` | member | Work: Find work | Check before screenshot | Upwork-like | todo | – | – | – |
| `#freelancework` | member | Work: Best matches | Check before screenshot | List | todo | – | – | – |
| `#taskmarket` | member | Work: Proposals and offers | Check before screenshot | List | todo | – | – | – |
| `#contracts` | member | Work: Your contracts | Check before screenshot | Table | todo | – | – | – |
| `#contractsign` | member | Work: Contract signing | Check before screenshot | Document review | todo | – | – | – |
| `#submissions` | member | Work: Submitted work | Check before screenshot | List | todo | – | – | – |
| `#worklog` | member | Work: Work diary | Check before screenshot | Table | todo | – | – | – |
| `#earnings` | member | Work: Payment records | Check before screenshot | Table | todo | – | – | – |
| `#reviews` | member | Work: Reviews | Check before screenshot | List | todo | – | – | – |
| `#talent` | member | Work: Find freelancers | Check before screenshot | Directory | todo | – | – | – |
| `#copayments` | member | Work: Payments to freelancers | Check before screenshot | Table | todo | – | – | – |
| `#workspace` | member | Workspace: All apps (launcher) | Check before screenshot | Named app tiles: Issues, Files, Docs, Sheets, Slides, Browser, GitHub, Code review | todo | – | – | – |
| `#projects` | member | Workspace: Boards (Jira-like) | Check before screenshot | Board | todo | – | – | – |
| `#backlog` | member | Workspace: Backlog | Check before screenshot | List | todo | – | – | – |
| `#timeline` | member | Workspace: Timeline | Check before screenshot | Gantt | todo | – | – | – |
| `#project` | member | Workspace: Project workspace | Check before screenshot | Board detail | todo | – | – | – |
| `#files` | member | Workspace: Files (Apple Files-like) | Check before screenshot | Sidebar + grid/list | todo | – | – | – |
| `#sharedfile` | member | Workspace: Shared file | Check before screenshot | Viewer | todo | – | – | – |
| `#docs` | member | Workspace: Docs (Word-like) | Check before screenshot | Editor | todo | – | – | – |
| `#sheets` | member | Workspace: Sheets (Excel-like) | Check before screenshot | Grid | todo | – | – | – |
| `#slides` | member | Workspace: Slides (PowerPoint-like) | Check before screenshot | Editor | todo | – | – | – |
| `#browser` | member | Workspace: Browser (Brave-like) | Check before screenshot | Tabs + address bar | todo | – | – | – |
| `#repos` | member | Workspace: GitHub | Check before screenshot | Repos list | todo | – | – | – |
| `#quality` | member | Workspace: Code review | Check before screenshot | PR diff view | todo | – | – | – |
| `#settings` | member | Account: Account settings | Check before screenshot | SettingsLayout | todo | – | – | – |
| `#onboarding` | member | Account: Profile setup & job preferences | Check before screenshot | Stepper | todo | – | – | – |
| `#billing` | member | Account: Billing & plans | Check before screenshot | Free during launch | todo | – | – | – |
| `#security` | member | Account: Security & verification | Check before screenshot | SettingsLayout | todo | – | – | – |
| `#notifysettings` | member | Account: Notification settings | Check before screenshot | SettingsLayout | todo | – | – | – |
| `#privacydata` | member | Account: Privacy & data | Check before screenshot | SettingsLayout | todo | – | – | – |
| `#apps` | member | Account: Connected apps | Check before screenshot | SettingsLayout | todo | – | – | – |
| `#help` | any | Account: Help center | Check before screenshot | Search + articles | todo | – | – | – |
| `#support` | any | Account: Support tickets | Check before screenshot | List + form | todo | – | – | – |
| `#terms` | any | Account: Terms (in app) | Check before screenshot | Legal | todo | – | – | – |
| `#privacy` | any | Account: Privacy (in app) | Check before screenshot | Legal | todo | – | – | – |
| `#impressum` | any | Account: Impressum (in app) | Check before screenshot | Legal | todo | – | – | – |
| `#admin` | member | Account: Administration has moved | Check before screenshot | Notice | todo | – | – | – |
| `#(unknown)` | any | Account: Not found | Check before screenshot | Error template | todo | – | – | – |
| `admin: sign-in` | visitor | Staff sign-in | Check | Split card | todo | – | – | – |
| `admin #overview` | staff (ADMIN) | Dashboard | Decorative illustrations; check | Ops console: grouped left rail, dense table, drawer | todo | – | – | – |
| `admin #users` | staff (ADMIN) | User directory | Decorative illustrations; check | Ops console: grouped left rail, dense table, drawer | todo | – | – | – |
| `admin #staff` | staff (ADMIN) | Staff & roles | Decorative illustrations; check | Ops console: grouped left rail, dense table, drawer | todo | – | – | – |
| `admin #companies` | staff (ADMIN) | Company directory | Decorative illustrations; check | Ops console: grouped left rail, dense table, drawer | todo | – | – | – |
| `admin #verifications` | staff (ADMIN) | Identity verification | Decorative illustrations; check | Ops console: grouped left rail, dense table, drawer | todo | – | – | – |
| `admin #reports` | staff (ADMIN) | Review queue | Decorative illustrations; check | Ops console: grouped left rail, dense table, drawer | todo | – | – | – |
| `admin #decisions` | staff (ADMIN) | Moderation history | Decorative illustrations; check | Ops console: grouped left rail, dense table, drawer | todo | – | – | – |
| `admin #restricted` | staff (ADMIN) | Restricted accounts | Decorative illustrations; check | Ops console: grouped left rail, dense table, drawer | todo | – | – | – |
| `admin #jobs` | staff (ADMIN) | Job listings | Decorative illustrations; check | Ops console: grouped left rail, dense table, drawer | todo | – | – | – |
| `admin #sources` | staff (ADMIN) | Job sources | Decorative illustrations; check | Ops console: grouped left rail, dense table, drawer | todo | – | – | – |
| `admin #background` | staff (ADMIN) | Background processing | Decorative illustrations; check | Ops console: grouped left rail, dense table, drawer | todo | – | – | – |
| `admin #contracts` | staff (ADMIN) | Contracts | Decorative illustrations; check | Ops console: grouped left rail, dense table, drawer | todo | – | – | – |
| `admin #portfolio` | staff (ADMIN) | Project portfolio | Decorative illustrations; check | Ops console: grouped left rail, dense table, drawer | todo | – | – | – |
| `admin #operations` | staff (ADMIN) | Platform operations | Decorative illustrations; check | Ops console: grouped left rail, dense table, drawer | todo | – | – | – |
| `admin #revenue` | staff (ADMIN) | Revenue | Decorative illustrations; check | Ops console: grouped left rail, dense table, drawer | todo | – | – | – |
| `admin #purchases` | staff (ADMIN) | Purchases & refunds | Decorative illustrations; check | Ops console: grouped left rail, dense table, drawer | todo | – | – | – |
| `admin #subscriptions` | staff (ADMIN) | Subscriptions | Decorative illustrations; check | Ops console: grouped left rail, dense table, drawer | todo | – | – | – |
| `admin #entitlements` | staff (ADMIN) | Entitlements | Decorative illustrations; check | Ops console: grouped left rail, dense table, drawer | todo | – | – | – |
| `admin #prices` | staff (ADMIN) | Prices | Decorative illustrations; check | Ops console: grouped left rail, dense table, drawer | todo | – | – | – |
| `admin #tickets` | staff (ADMIN) | Ticket queue | Decorative illustrations; check | Ops console: grouped left rail, dense table, drawer | todo | – | – | – |
| `admin #mytickets` | staff (ADMIN) | My assigned tickets | Decorative illustrations; check | Ops console: grouped left rail, dense table, drawer | todo | – | – | – |
| `admin #resolved` | staff (ADMIN) | Resolved tickets | Decorative illustrations; check | Ops console: grouped left rail, dense table, drawer | todo | – | – | – |
| `admin #ai` | staff (ADMIN) | AI usage & allowances | Decorative illustrations; check | Ops console: grouped left rail, dense table, drawer | todo | – | – | – |
| `admin #assistant` | staff (ADMIN) | Assistant activity | Decorative illustrations; check | Ops console: grouped left rail, dense table, drawer | todo | – | – | – |
| `admin #flags` | staff (ADMIN) | Feature flags | Decorative illustrations; check | Ops console: grouped left rail, dense table, drawer | todo | – | – | – |
| `admin #integrations` | staff (ADMIN) | Integrations | Decorative illustrations; check | Ops console: grouped left rail, dense table, drawer | todo | – | – | – |
| `admin #announcements` | staff (ADMIN) | Announcements | Decorative illustrations; check | Ops console: grouped left rail, dense table, drawer | todo | – | – | – |
| `admin #status` | staff (ADMIN) | System status | Decorative illustrations; check | Ops console: grouped left rail, dense table, drawer | todo | – | – | – |
| `admin #deploy` | staff (ADMIN) | Deploy & containers | Decorative illustrations; check | Ops console: grouped left rail, dense table, drawer | todo | – | – | – |
| `admin #incidents` | staff (ADMIN) | Incidents | Decorative illustrations; check | Ops console: grouped left rail, dense table, drawer | todo | – | – | – |
| `admin #inventory` | staff (ADMIN) | Operations inventory | Decorative illustrations; check | Ops console: grouped left rail, dense table, drawer | todo | – | – | – |
| `admin #catalogue` | staff (ADMIN) | Service catalogue | Decorative illustrations; check | Ops console: grouped left rail, dense table, drawer | todo | – | – | – |
| `admin #backups` | staff (ADMIN) | Backups | Decorative illustrations; check | Ops console: grouped left rail, dense table, drawer | todo | – | – | – |
| `admin #usage` | staff (ADMIN) | Usage & limits | Decorative illustrations; check | Ops console: grouped left rail, dense table, drawer | todo | – | – | – |
| `admin #google` | staff (ADMIN) | Google search | Decorative illustrations; check | Ops console: grouped left rail, dense table, drawer | todo | – | – | – |
| `admin #audit` | staff (ADMIN) | Audit log | Decorative illustrations; check | Ops console: grouped left rail, dense table, drawer | todo | – | – | – |
| `admin #security` | staff (ADMIN) | Security events | Decorative illustrations; check | Ops console: grouped left rail, dense table, drawer | todo | – | – | – |
