# v4 redesign — progress

## Resume here
- Local stack (no Docker): scratch Postgres on :45432, Redis :46379, mock Supabase :49999, API :48000,
  web dev :43000, staff console dev :43002. Seeded with example members (maya@example.com and five others,
  staff lena@example.com, code 123456), posts, a company, 3 jobs, a project, docs, group, event.
- Browser rule (2026-12-24): screenshots only through a tab of the owner's Chrome
  (portfolio-program/tools/chrome-tab.cjs); the connection waits for the owner's "Allow" click.
- Done: matrix, v4 tokens, `styles/v4.css` layer, shell rail (person first), Workspace launcher names
  every app; staff console v4 layer (`apps/admin/src/app/v4.css`: flat cards, no illustrations, quick
  links instead of the welcome banner); landing places use the globe icon (no emoji flags); filter chips
  wrap on tablet and up; Search start tiles in one calm tone.
- BEFORE screenshots: all static routes at 390 and 1440 in evidence/rap/before.
- Next: AFTER sweep (7 widths) of every route through the Chrome tab, review each, fix, mark done in
  ROUTE_MATRIX.md; then admin AFTER sweep; final report.

## Decisions taken
- Kept the existing hash-routed app and shell (it already follows the Facebook pattern); v4 is a token +
  layer refinement plus targeted screen changes, so no route, API call or permission changes.
- Dropped the self-hosted Inter download; v4 type is the system stack.
- Staff console keeps its ten existing rail groups (they map onto Overview, People, Moderation, Money,
  Operations, Security, Settings); renaming them would churn tests for no user gain.
- Workspace tracker is named "Projects" (tabs Board / Backlog / Timeline), like Jira.

## Questions for owner
- None blocking yet.
