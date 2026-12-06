# User workflow map

Each workflow lists the route path and the E2E spec that covers it, matched by spec file name (`tests/e2e/tests/*`; coverage depth not yet verified). "—" means no E2E journey found.

| Persona | Workflow | Routes | E2E guard |
|---|---|---|---|
| Visitor | Discover jobs via SEO page → job detail → sign up | `/remote-jobs/*`, `/jobs/[id]` → `#login` → returns to job | public-discovery, seo-ssr |
| New member | Sign in → home checklist → profile (resume AI parse) → job preferences | `#login` → `#home` → `#profile` → `#onboarding` | journeys, auth-workos |
| Job seeker | Search/filter → save → AI-matched → apply → track | `#jobs` ⇄ `#recs` → `#jobdetail/<id>` → `#applications` | job-filters, journeys |
| Hirer | Post job → applicants → talent matching | `#postjob` → `#cojobs` → `#candidates` → `#ride` | journeys (partial) |
| Freelancer | Browse projects → proposal → contract sign → deliverables → payments | `#work` → `#taskmarket` → `#contractsign/<id>` → `#submissions` → `#earnings` | — (payments gated) |
| Professional | Connect, invitations, endorse, follow company | `#network`, `#invitations`, `#engineer/<id>`, `#company/<id>` | navigation, platform |
| Community member | Join group, post, events | `#groups` → `#group/<id>`, `#events`, `#feed` | feed-discovery, events |
| Team member | Chat, channels/threads, meetings, calls | `#messenger`, `#channels`, `#meetings`, `#calls` | channel-history, platform |
| Project lead | Board, backlog/sprints, timeline, docs, files, repos | `#projects`, `#backlog`, `#timeline`, `#docs`, `#files`, `#repos` | workspace-navigation, files, document-sharing |
| Any member | Assistant, settings, billing, privacy export/delete, support | `#assistant`, `#settings`, `#billing`, `#privacydata`, `#support` | billing, privacy |
| Staff | Moderation, job sources/imports, tickets, billing, health | admin console | staff-console, operations-console |
