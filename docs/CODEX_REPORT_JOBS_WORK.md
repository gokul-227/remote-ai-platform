# Jobs and Work handoff

The redesign is partly complete. All edits are local. No commits, deployment, API, database, schema, payment flag, billing logic, dependency or shared shell changes. No root AGENTS.md was present. I followed apps/web/AGENTS.md and checked the installed Next CSS guide. The Work component imports styles/work.css directly.

## Jobs

| Page | Status | Changes or gap |
| --- | --- | --- |
| Search jobs | partly | Collections, saved searches, matches, network jobs, filter selectors, alerts, logos and temporary dismissal with restore. Sponsorship cannot establish visa-free eligibility. |
| Job detail in search | partly | Direct applicant counts, company follow, sharing, reporting and similar jobs by shared skills on the current page. No verified hiring team in the job response. |
| Easy Apply in search | done | Retained four steps, renamed Additional questions and added file loading and retry. |
| Standalone job detail | not touched | JobDetail in rap_pages.tsx needs equivalent updates. |
| Recommended jobs | done | Catalog heading, direct job links, matched and missing skills. |
| Saved jobs | partly | Shared tab styling only. Saved still opens Job tracker. |
| Job tracker | partly | Shared tab styling only. Existing Interview label and status mapping remain. Notes and next steps need review. |
| My career insights | not touched | Dashboard still says Career dashboard. |
| Hiring overview | not touched | Still says Your hiring workspace. |
| Job postings | not touched | Existing open and paused workflow. Draft and closed tabs and views remain outstanding. |
| Post a job | not touched | Guided layout and live preview remain outstanding. |
| Applicants | not touched | Existing Candidates board needs catalog title, split view and rating and notes review. |
| Recommended talent | done | Heading, responsive actions, public photo, available rate and availability, score breakdown and missing-profile handling. |

Only Recs was editable in rap_home.tsx. Claude will need to coordinate changes there for Saved, Applications, Dashboard and the hiring pages.

## Work

| Page | Status | Changes or gap |
| --- | --- | --- |
| Find work | partly | Search, relevant job types, profile and proposal column, expandable cards with terms, skills and direct proposal counts. Search uses the existing 50-result window. Saved uses up to 100 saved items and keyword matching without all server filters. |
| Job details | partly | Drawer, mobile sheet, save and apply actions, client and activity where returned. No inferred client spend, location, verification or rating. |
| Best matches | done | Catalog heading, posted time, terms and skill evidence. |
| Proposals and offers | done | Invitation responses, submitted, active and archived groups alongside existing offers and tasks. Groups filter pages of 100 applications. Summary counts the newest page. |
| Submit a proposal | done | Existing modal sends hourly or fixed-price terms and duration as cover note text, screening answers and up to three owned files. No separate route. |
| Your contracts | done | All, Active, Pending signature and Ended, next milestone, progress, three-step empty guidance and actions. |
| Contract detail | partly | Overview, Milestones, Time, Messages/Files and Details. Time and Files open existing tools without contract-specific lists. Chats targets the other party. Signing stays under Milestones. |
| Sign contract | not touched | Existing contractsign route retained. |
| Submitted work | partly | Catalog and tab names updated. Existing submission and revision flows retained. |
| Work diary | not touched | WorkLedger in rap_enterprise.tsx still says Time & activity. Manual task time exists. Weekly day columns and daily totals remain outstanding. |
| Financial overview | partly | Catalog heading and existing transaction table. No invented balance categories. |
| Reviews | partly | Heading and tab name updated. Existing feedback flow retained. |
| Find freelancers | partly | Public photos, optional details, reviews on demand, invitation states and Hire for shortlisted or accepted applicants found in the first 100 company applications. Hire preselects the candidate in the offer form. |
| Freelancer detail | not touched | Existing engineer screen outside ownership. |
| Payments to freelancers | partly | Catalog heading. Existing gated payment records and controls retained. |

## Verification

From apps/web I ran these exact commands for each pass.

- `npx tsc --noEmit`
- `npm run lint`
- `npm test`

| Pass | Typecheck | Lint | Tests |
| --- | --- | --- | --- |
| Jobs first | pass | pass | 560 passed, 5 failed because network jobs reused search fixtures |
| Jobs retry | pass | pass | 566 passed |
| Work first | drawer JSX error | failed | 486 passed, 11 suites failed to load |
| Work syntax fix | pass | pass | 564 passed, 2 expected the old split view |
| Combined | pass | 2 hook declaration order errors | 568 passed |
| Hook fix and freelancer actions | pass | pass | 568 passed |
| Proposal payload and filters | pass | pass | 569 passed |
| Final talent and recommendation polish | pass | 0 errors, 369 warnings | 569 passed across 110 files |

From the repository root `git diff --check` passed. No Python tests, production build, browser or live integration checks. Verify 1440, 1280, 768, 390 and 360 widths, dark theme, keyboard navigation, contrast, sheet stacking and bottom tab clearance before release.

Updated tests for intentional heading, tab, rate label and drawer changes. Kept selection assertions and added Escape and focus restoration checks. Separated network and search fixtures. New cases cover collections and dismissal, saved JSON filters, application grouping and proposal payloads. No tests skipped or removed.

## Bugs and follow-ups

- Converted saved JSON numbers and booleans before URL parsing to prevent a trim error. Separated switching alerts from saving in the filters panel.
- Corrected a 0–100 talent score display that could turn 1 into 100. Existing Actively recruiting uses a recent direct posting heuristic without proof of applicant review.
- Restricted Work job type controls to the two types the query supports. Shared tokens and legacy CSS remain under their existing owners.
- No migration is needed for delivered behavior. If absent, verified hiring contacts would require job-to-member links and visibility controls, visa eligibility would need explicit country and eligibility data, and persistent private tracker notes and hiring ratings would need application and author references with role-specific access. Structured proposal terms would need rate type, amount, currency and duration fields. Contract-filtered diary entries and files need reliable contract references. Confirm existing data before adding columns. Leave financial categories out until the service provides corresponding real states.
