# Jobs and Work handoff, second pass

All changes are local. No route, dependency, API, database, schema, permission, payment or billing changes. No commit, push or deployment. The root had no AGENTS.md. I read CLAUDE.md, apps/web/AGENTS.md, the installed Next CSS guide and the earlier report.

## Page status

Done means implemented and covered by local unit checks. The browser pass is described under Bugs and follow-ups.

| Page | Status | Changes and limits |
| --- | --- | --- |
| Post a job (#postjob) | done | Five selectable steps, retained fields, checks and publish call. Preview and job page share the heading, facts, description renderer and skills. Posting date, applicant counts and viewer actions are only available on the published page. The existing API mapping sends Staff and Principal as lead. |
| Job postings (#cojobs) | done | Open, Paused and Closed tabs. Closed means expired. No draft state or independent close action exists. View opens the standalone page. Pause and Reactivate change the active flag only. Applicant counts use the posting, shortlist counts include accepted applications. |
| Job detail (#jobdetail) | done | Company and terms, description, skills, match evidence, company profile, share, source and mobile apply/save controls. Related roles use up to ten skills, eight search results and three other unexpired roles with shared skills. Direct application now sends screening answers. |
| Applicants (#candidates) | done | Ranked list with arrow-key selection, profile, match reasons, cover note, answers and attachment links. Preserved filters, export, saved selection, messaging and stage controls. Stage names now describe API states. Back explains the API's forward-only rule. Saved selection remains local to the screen. |
| Work diary (#worklog) | done | Monday to Sunday by local creation date, daily blocks and totals, week controls, stacked days on narrow screens, all-entry list and task logging. Excludes voided entries from totals. Only projects found through assigned tasks are included. Partial results warn and offer retry. |
| Freelancer detail (#engineer) | done | Existing profile links from Find freelancers and Recommended talent. Title, available rate, skills, work history, projects, reviews, invitations and Hire for eligible applicants. Hire opens the existing offer flow. |
| Other Jobs and Work screens | not touched | No redesign of search, recommendations, directories, tracker, dashboards, proposals, contracts, submissions, payments or reviews pages in this pass. Earlier report gaps outside these six pages remain. |

The hiring components live in rap_home.tsx. The standalone details live in rap_pages.tsx. Related desktop cards move below the posting form, applicants and diary to make room for their columns. Added jobs-work-2.css after section-rail.css and removed obsolete metric, table wrapper and cover rules. Updated docs/product/jobs.md and docs/product/work.md.

## Verification

From apps/web, these are the formatting and verification commands used for the integrated changes.

```sh
npx prettier --write src/app/layout.tsx src/figma/{rap_enterprise.tsx,rap_shell.tsx,screen_states.test.tsx,index.css,styles/social-shell.css,styles/jobs-work-2.css,rap_home.tsx,jobs_refine.test.tsx,codash_postjob_states.test.tsx,rap_pages.tsx,JobHeading.tsx,job_freelancer_details.test.tsx}
npx prettier --write src/figma/{rap_pages.tsx,job_freelancer_details.test.tsx,styles/jobs-work-2.css}
npx tsc --noEmit
npx eslint --quiet src/figma
npx vitest run
```

All passed on the final version. Vitest passed 609 tests across 116 files. Vite warned about future native config loading and jsdom reported unimplemented window.scrollTo. From the repository root, `git diff --check` passed. No new routes, so docs-sync and docs-check were not required.

Area checks also used `npx tsc --noEmit` and the following commands from apps/web.

```sh
npx eslint --quiet src/figma/rap_home.tsx
npx vitest run src/figma/{jobs_refine,codash_postjob_states,org_setup}.test.tsx
npx eslint --quiet src/figma/rap_pages.tsx src/figma/JobHeading.tsx
npx eslint --quiet src/figma/rap_pages.tsx src/figma/JobHeading.tsx src/figma/job_freelancer_details.test.tsx
npx vitest run src/figma/refine_jobs_work.test.tsx
npx vitest run src/figma/job_freelancer_details.test.tsx
```

Hiring passed 21 tests. Detail checks passed 13 existing and two new tests before the final invitation case. Early checks caught a JSX typo, an applicant label issue and incomplete count fixtures. The diary pass used the full commands above. Typecheck and lint passed, 603 tests passed and two failed during parallel work on count fixtures and CSS coverage. After merging CSS and correcting fixtures, 608 tests passed. Typecheck caught an extra submit-state call in the invite handler. Removed it, excluded expired jobs from invitations and added the invitation regression test before the final run.

## Bugs and follow-ups

- The diary expected a bare array but the API sends an object containing entries. Fixed the read, removed duplicate loading rows, isolated data by account and ignored outdated responses. Updated the existing fixture to the API envelope and checked the task in its table cell because it also appears in the week. Added coverage for week navigation, voided entries and other workers.
- Updated existing publish tests from three to four Continue clicks for five steps. New cases cover the preview, screening, posting tabs and counts, applicant keyboard selection, job matching, required answers, professional history, reviews, offer eligibility and invitations. No tests removed or skipped.
- Company postings and applications retain their existing 100-row request limits. Shortlist counts and offer eligibility can miss older applications. Pagination would improve coverage. No schema change needed for the delivered screens.
- Browser pass on 2026-12-19 against a local API with fictional data: all six screens at 1440, 1280, 390 and 360 pixels in both themes, with an automated accessibility scan. It fixed a one-line description field, Easy Apply on your own posting, rounded hours in the diary, the Closed tag colour, spacing and bare areas. End-to-end tests and a production build were not run.
