# Route discovery and verification matrix

18 December 2026 · local source review

| Surface | Count | Source |
|---|---:|---|
| Next.js page templates | 39 | Both app directories, including their roots |
| Next.js request handlers | 4 | Web route.ts files |
| Web screens | 69 | App.tsx REG |
| Authentication screens | 5 | live.ts AUTH_ROUTES |
| Staff screens | 37 | Console.tsx SECTIONS |
| Legacy URL patterns | 28 | Web catch-all page |

The same journey can span multiple rows. Dynamic paths represent templates. The inventory includes both root pages, which a recursive glob restricted to nested directories can miss.

**How to read the evidence.** The browser column lists up to three filenames from 35 Playwright specs in tests/e2e/tests, omitting .spec.ts. Literal fragment or path mentions are leads for review. They may occur in setup, comments or assertions. A dash means no literal match. Dynamic navigation and component tests may provide additional coverage. Each unchecked item requires a successful desktop and mobile journey, keyboard review, error handling and server-side persistence or access checks where applicable. No live workflow is certified by this matrix.

## Next.js paths

Verify direct entry, title, canonical or indexing controls, accessible navigation and unknown resource handling. For callbacks check invalid or expired state and successful return navigation. For handlers verify response format and caching.

| Review | App | Path | Type | Browser references |
|---|---|---|---|---|
| ☐ | admin | `/` | Page | — |
| ☐ | web | `/[...slug]` | Page | — |
| ☐ | web | `/about` | Page | — |
| ☐ | web | `/accessibility` | Page | — |
| ☐ | web | `/auth/callback` | Page | — |
| ☐ | web | `/community-guidelines` | Page | — |
| ☐ | web | `/companies/[id]` | Page | contract-review, jobs-layout, operations-console and 2 more |
| ☐ | web | `/contact` | Page | — |
| ☐ | web | `/contacts/callback` | Page | — |
| ☐ | web | `/cookies` | Page | — |
| ☐ | web | `/copyright` | Page | — |
| ☐ | web | `/employer-terms` | Page | — |
| ☐ | web | `/guides/[slug]` | Page | seo-ssr |
| ☐ | web | `/guides` | Page | seo-ssr |
| ☐ | web | `/help` | Page | — |
| ☐ | web | `/impressum` | Page | — |
| ☐ | web | `/jobs/[id]` | Page | journeys, navigation |
| ☐ | web | `/legal` | Page | — |
| ☐ | web | `/` | Page | accessibility, account-actions, auth-workos and 27 more |
| ☐ | web | `/people/[id]` | Page | — |
| ☐ | web | `/posts/[id]` | Page | — |
| ☐ | web | `/pricing` | Page | billing, zz-showcase |
| ☐ | web | `/privacy` | Page | responsive |
| ☐ | web | `/remote-jobs/[topic]/[skill]` | Page | public-discovery, seo-ssr |
| ☐ | web | `/remote-jobs/[topic]/in/[place]` | Page | public-discovery, seo-ssr |
| ☐ | web | `/remote-jobs/[topic]` | Page | public-discovery, seo-ssr |
| ☐ | web | `/remote-jobs/at/[employer]` | Page | — |
| ☐ | web | `/remote-jobs/at` | Page | seo-ssr |
| ☐ | web | `/remote-jobs/in/[place]` | Page | public-discovery, seo-ssr |
| ☐ | web | `/remote-jobs/in` | Page | public-discovery |
| ☐ | web | `/remote-jobs` | Page | job-filters, public-discovery, responsive and 1 more |
| ☐ | web | `/remote-work` | Page | — |
| ☐ | web | `/security` | Page | — |
| ☐ | web | `/sitemap` | Page | seo-ssr |
| ☐ | web | `/status` | Page | contract-review, public-discovery |
| ☐ | web | `/terms` | Page | billing, responsive |
| ☐ | web | `/trust` | Page | public-discovery, responsive |
| ☐ | web | `/upgrade` | Page | — |
| ☐ | web | `/work-from-home-jobs` | Page | — |
| ☐ | web | `/api/version` | Handler | figma-smoke |
| ☐ | web | `/health/version` | Handler | figma-smoke |
| ☐ | web | `/sitemap.xml` | Handler | seo-ssr |
| ☐ | web | `/sitemaps/[kind]/[page]` | Handler | seo-ssr |

## Web and authentication

Shell labels are literal navigation tuples in rap_shell.tsx. A contextual entry needs a discoverability check. For detail routes verify reload, invalid IDs and permission changes. Anonymous #home and #feed resolve to job discovery. The #admin entry links to the separate console.

| Review | Route | Component | Shell label or entry | Browser references |
|---|---|---|---|---|
| ☐ | `#admin` | AdminMoved | Check contextual entry | — |
| ☐ | `#applications` | Applications | Job tracker | journeys |
| ☐ | `#apps` | Settings | Connected apps | — |
| ☐ | `#assistant` | Assistant | Ask the assistant | account-actions |
| ☐ | `#backlog` | Projects | Backlog & sprints | workspace-navigation |
| ☐ | `#billing` | Settings | Billing & plans | billing |
| ☐ | `#browser` | Browser | Web browser | platform, public-discovery |
| ☐ | `#callback` | AuthFlow | Authentication | — |
| ☐ | `#calls` | Meetings | Calls | — |
| ☐ | `#candidates` | Candidates | Applicants | — |
| ☐ | `#channels` | Channels | Channel | channel-history, feature-visibility |
| ☐ | `#codash` | CoDash | Hiring dashboard | feature-visibility, figma-smoke |
| ☐ | `#cojobs` | CoJobs | Manage postings | — |
| ☐ | `#companies` | Companies | Explore companies | accessibility |
| ☐ | `#company/<id>` | Company | Check contextual entry | — |
| ☐ | `#contracts` | Contracts | Contracts | contract-review |
| ☐ | `#contractsign/<id>` | ContractSign | Check contextual entry | contract-review |
| ☐ | `#copayments` | CoPayments | Company payments | — |
| ☐ | `#coprofile` | CoProfile | My company page | feature-visibility, team-audit |
| ☐ | `#dash` | Dashboard | Career insights | — |
| ☐ | `#docs[/<id>]` | Office | Document | document-sharing, platform, workspace-navigation |
| ☐ | `#earnings` | Earnings | Payment records | — |
| ☐ | `#engineer/<id>` | EngineerDetail | Check contextual entry | journeys, member-journey, safety |
| ☐ | `#engineers` | Engineers | Discover professionals | accessibility |
| ☐ | `#events` | Events | Event | continuation-ui, events |
| ☐ | `#feed` | Feed | Post an update | continuation-ui, feature-visibility, feed-discovery and 2 more |
| ☐ | `#files` | Files | File | files |
| ☐ | `#forgot` | AuthFlow | Authentication | — |
| ☐ | `#freelancework` | Recs | AI-matched work | — |
| ☐ | `#group/<id>` | GroupDetail | Check contextual entry | — |
| ☐ | `#groups` | Groups | Community | feature-visibility |
| ☐ | `#help` | HelpCenter | Help center | accessibility |
| ☐ | `#home` | Home | Overview | feature-visibility, profile-setup |
| ☐ | `#impressum` | Impressum | Check contextual entry | — |
| ☐ | `#invitations` | Network | Invitations | member-journey |
| ☐ | `#jobdetail/<id>` | JobDetail | Check contextual entry | journeys, navigation, public-discovery |
| ☐ | `#jobs` | Jobs | Discover jobs | accessibility, figma-smoke, job-filters and 6 more |
| ☐ | `#login` | AuthFlow | Authentication | accessibility, auth-workos, figma-smoke and 3 more |
| ☐ | `#meetings` | Meetings | Meeting | platform |
| ☐ | `#messenger` | Messenger | Chats | journeys, member-journey, platform |
| ☐ | `#network` | Network | My network | — |
| ☐ | `#notifications` | Notifications | All notifications | account-actions, platform |
| ☐ | `#notifysettings` | Settings | Notification settings | account-actions, feature-visibility |
| ☐ | `#onboarding` | Onboarding | Profile setup & job preferences | journeys |
| ☐ | `#postjob` | PostJob | Post a job | journeys |
| ☐ | `#privacy` | Privacy | Check contextual entry | accessibility, journeys |
| ☐ | `#privacydata` | Settings | Privacy & data | continuation-ui |
| ☐ | `#profile` | Profile | My profile | — |
| ☐ | `#project` | Projects | Check contextual entry | — |
| ☐ | `#projects` | Projects | Project | feature-visibility, workspace-navigation |
| ☐ | `#quality` | Quality | Code review | — |
| ☐ | `#recs` | Recs | AI-matched jobs | platform |
| ☐ | `#register` | AuthFlow | Authentication | accessibility, journeys, navigation and 2 more |
| ☐ | `#repos` | Repositories / GithubConnect | Repositories | — |
| ☐ | `#reset` | AuthFlow | Authentication | — |
| ☐ | `#reviews` | TaskMarketplace | Reviews & ratings | — |
| ☐ | `#ride` | TalentMatching | Talent matching | — |
| ☐ | `#saved` | Saved | Saved jobs | — |
| ☐ | `#search` | Search | Search everything | — |
| ☐ | `#security` | Security | Security & verification | — |
| ☐ | `#settings` | Settings | Account settings | auth-workos, feature-visibility, journeys and 1 more |
| ☐ | `#sharedfile/<token>` | SharedFile | Check contextual entry | — |
| ☐ | `#sheets[/<id>]` | Office | Spreadsheets | platform |
| ☐ | `#slides[/<id>]` | Office | Presentations | — |
| ☐ | `#submissions` | TaskMarketplace | Deliverables | — |
| ☐ | `#suggestions` | Engineers | People you may know | — |
| ☐ | `#support` | Support | Support tickets | platform |
| ☐ | `#talent` | Talent | Find freelancers | — |
| ☐ | `#taskmarket` | TaskMarketplace | Proposals & offers | — |
| ☐ | `#terms` | Terms | Check contextual entry | accessibility |
| ☐ | `#timeline` | Projects | Timeline | platform, workspace-navigation |
| ☐ | `#work` | Work | All projects | — |
| ☐ | `#worklog` | WorkLedger | Time & activity | — |
| ☐ | `#workspace` | Workspace | Workspace | platform, responsive |

## Staff console

Each key below appears in the parameterized Console.test.tsx suite. It renders a staff session with offline requests and checks the screen heading and retry control except on integrations, where it checks the heading. A separate test denies nonstaff access. Verify successful reads, restricted staff scopes, confirmations, audit records and post-action refresh separately in an isolated environment.

| Review | Section | Navigation label | Route | Component test |
|---|---|---|---|---|
| ☐ | Dashboard | Operations overview | `#overview` | Heading and retry |
| ☐ | User Management | User directory | `#users` | Heading and retry |
| ☐ | User Management | Staff & roles | `#staff` | Heading and retry |
| ☐ | User Management | Company directory | `#companies` | Heading and retry |
| ☐ | User Management | Identity verification | `#verifications` | Heading and retry |
| ☐ | Trust & Safety | Review queue | `#reports` | Heading and retry |
| ☐ | Trust & Safety | Moderation history | `#decisions` | Heading and retry |
| ☐ | Trust & Safety | Restricted accounts | `#restricted` | Heading and retry |
| ☐ | Marketplace | Job listings | `#jobs` | Heading and retry |
| ☐ | Marketplace | Job sources | `#sources` | Heading and retry |
| ☐ | Marketplace | Background processing | `#background` | Heading and retry |
| ☐ | Marketplace | Contracts | `#contracts` | Heading and retry |
| ☐ | Delivery Operations | Project portfolio | `#portfolio` | Heading and retry |
| ☐ | Delivery Operations | Platform operations | `#operations` | Heading and retry |
| ☐ | Billing & Revenue | Revenue | `#revenue` | Heading and retry |
| ☐ | Billing & Revenue | Purchases & refunds | `#purchases` | Heading and retry |
| ☐ | Billing & Revenue | Subscriptions | `#subscriptions` | Heading and retry |
| ☐ | Billing & Revenue | Entitlements | `#entitlements` | Heading and retry |
| ☐ | Billing & Revenue | Prices | `#prices` | Heading and retry |
| ☐ | Customer Support | Ticket queue | `#tickets` | Heading and retry |
| ☐ | Customer Support | My assigned tickets | `#mytickets` | Heading and retry |
| ☐ | Customer Support | Resolved tickets | `#resolved` | Heading and retry |
| ☐ | AI & Automation | AI usage & allowances | `#ai` | Heading and retry |
| ☐ | AI & Automation | Assistant activity | `#assistant` | Heading and retry |
| ☐ | Platform Configuration | Feature flags | `#flags` | Heading and retry |
| ☐ | Platform Configuration | Integrations | `#integrations` | Heading |
| ☐ | Platform Configuration | Announcements | `#announcements` | Heading and retry |
| ☐ | Platform Configuration | System status | `#status` | Heading and retry |
| ☐ | Platform Configuration | Deploy & containers | `#deploy` | Heading and retry |
| ☐ | Platform Configuration | Incidents | `#incidents` | Heading and retry |
| ☐ | Platform Configuration | Operations inventory | `#inventory` | Heading and retry |
| ☐ | Platform Configuration | Service catalogue | `#catalogue` | Heading and retry |
| ☐ | Platform Configuration | Backups | `#backups` | Heading and retry |
| ☐ | Platform Configuration | Usage & limits | `#usage` | Heading and retry |
| ☐ | Platform Configuration | Google search | `#google` | Heading and retry |
| ☐ | Compliance & Audit | Audit log | `#audit` | Heading and retry |
| ☐ | Compliance & Audit | Security events | `#security` | Heading and retry |

## Compatibility routes

Patterns omit outer anchors. Verify route precedence with concrete Next.js pages, especially /jobs/new, /companies/[id] and /auth/callback. A capture reference carries the prior resource into the destination. Test unknown URLs for a real 404.

| Review | Old path pattern | Intended fragment |
|---|---|---|
| ☐ | <code>/auth/login</code> | `#login` |
| ☐ | <code>/auth/register</code> | `#register` |
| ☐ | <code>/auth/forgot-password</code> | `#forgot` |
| ☐ | <code>/auth/reset-password</code> | `#reset` |
| ☐ | <code>/auth/callback</code> | `#callback` |
| ☐ | <code>/jobs/new</code> | `#postjob` |
| ☐ | <code>/jobs</code> | `#jobs` |
| ☐ | <code>/saved</code> | `#saved` |
| ☐ | <code>/engineer/dashboard</code> | `#dash` |
| ☐ | <code>/engineer/recommendations</code> | `#recs` |
| ☐ | <code>/engineer/applications</code> | `#applications` |
| ☐ | <code>/engineer/profile$&#124;^profile</code> | `#profile` |
| ☐ | <code>/(engineer/)?workspace</code> | `#workspace` |
| ☐ | <code>/(?:engineers&#124;professionals)/([^/]+)</code> | `#engineer/$1` |
| ☐ | <code>/(?:people&#124;engineers&#124;freelancers&#124;professionals)</code> | `#engineers` |
| ☐ | <code>/companies/([^/]+)</code> | `#company/$1` |
| ☐ | <code>/companies</code> | `#companies` |
| ☐ | <code>/company/dashboard</code> | `#codash` |
| ☐ | <code>/company/jobs</code> | `#cojobs` |
| ☐ | <code>/company/candidates</code> | `#candidates` |
| ☐ | <code>/company/profile</code> | `#coprofile` |
| ☐ | <code>/messages</code> | `#messenger` |
| ☐ | <code>/payments</code> | `#earnings` |
| ☐ | <code>/contracts/([^/]+)</code> | `#contractsign/$1` |
| ☐ | <code>/groups/([^/]+)</code> | `#group/$1` |
| ☐ | <code>/projects/[^/]+</code> | `#projects` |
| ☐ | <code>/admin(/.*)?</code> | `#admin` |
| ☐ | <code>/(feed&#124;network&#124;groups&#124;notifications&#124;projects&#124;contracts&#124;quality&#124;settings&#124;security&#124;search&#124;onboarding&#124;privacy&#124;terms&#124;impressum)</code> | `#original path` |
