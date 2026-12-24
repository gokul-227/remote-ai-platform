# v4 redesign — progress

## Resume here
- Local stack (no Docker): scratch Postgres 18 on :45432, Redis :46379, mock Supabase :49999, API :48000,
  web dev :43000 (pristine HEAD copy for BEFORE shots on :43001). Seeded with example members
  (maya@example.com and five others, code 123456), posts, a company, 3 jobs, a project, docs, group, event.
- Done: matrix, v4 tokens (tokens.json → generated CSS), `styles/v4.css` layer, shell rail (person first),
  Workspace launcher names every app and what it is; "Boards" renamed "Projects" (Jira-like).
- Next: BEFORE screenshot sweep finishing; then public landing + auth, Home, Network, Jobs, Work, Messages,
  settings, admin console, AFTER sweep.

## Decisions taken
- Kept the existing hash-routed app and shell (it already follows the Facebook pattern); v4 is a token +
  layer refinement plus targeted screen changes, so no route, API call or permission changes.
- Dropped the self-hosted Inter download; v4 type is the system stack.
- Workspace tracker is named "Projects" (tabs Board / Backlog / Timeline), like Jira.

## Questions for owner
- None blocking yet.
