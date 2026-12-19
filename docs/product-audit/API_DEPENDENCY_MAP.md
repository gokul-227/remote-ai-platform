# API dependency map (frontend screen → API domain)

Derived from `useApi`/fetch paths in each `apps/web/src/figma/rap_*.tsx` module. Paths are under `/api/v1`.

| Frontend module | Screens | Primary API domains |
|---|---|---|
| `rap_jobs.tsx` | jobs, profile, network, company | jobs, saved_jobs, engineers, network, companies, matching, endorsements |
| `rap_home.tsx` | dash, recs, applications, saved, engineers, companies, settings, onboarding, codash, postjob, candidates, cojobs | matching, applications, jobs, engineers, companies, auth (export/delete), notifications, billing |
| `rap_start.tsx` | home | aggregates: network, notifications, projects, files, meetings, channels, matching |
| `rap_social.tsx` | feed, groups, messenger, notifications | social, groups, network, notifications |
| `rap_events.tsx` | events | events |
| `rap_pages.tsx` | engineer, jobdetail, contractsign, workspace, quality, security, search, coprofile, group | engineers, jobs, contracts, quality, trust, search, companies, groups |
| `rap_work.tsx` | work, talent, contracts, earnings, copayments, taskmarket | marketplace/contracts, deliverables, payments, billing |
| `rap_enterprise.tsx` | worklog, help | projects (work items), support |
| `rap_projects.tsx` | projects, backlog, timeline, project | projects |
| `rap_collab.tsx` | support, assistant, repos (re-exports the three below) | support, assistant, github |
| `collab_channels.tsx` | channels | channels, network (direct messages), meetings (huddle) |
| `collab_meetings.tsx` | meetings, calls | meetings |
| `collab_browser.tsx` | browser | browser |
| `rap_office.tsx` | docs, sheets, slides | documents |
| `rap_files.tsx` | files, sharedfile | files |
| `rap_talent.tsx` | ride | matching, engineers |
| `rap_billing*.tsx`, `rap_upgrade.tsx` | billing, upgrade | billing |
| `rap_auth.tsx` | sign-in flows | auth (WorkOS proxy / Supabase) |
| `apps/admin/src/console/*` | all staff screens | admin, tasks, billing, support, trust, analytics, slack |

Known contract quirk (from `docs/product/feature-audit.md`): `/engineers/me`, `/companies/me`,
`/jobs/company`, `/applications/company` return 404 for members without a profile/organisation; the UI
treats it as empty. Do not change to 200 without versioning — tests pin it.
