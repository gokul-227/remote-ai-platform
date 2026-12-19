# Technical debt register

| ID | Debt | Evidence | Impact | Suggested fix | Risk to change |
|---|---|---|---|---|---|
| TD-01 | Very large screen modules (rap_collab 1.2k after its 2026-12-19 split, rap_home 2.6k, rap_pages 2.1k, rap_office 2.1k lines) | `wc -l apps/web/src/figma/*.tsx` | Hard to review/redesign page by page | Split per screen as each page is redesigned (no behaviour change) | Low |
| TD-02 | Global stylesheet 5.9k lines + 1,003 raw slate utilities | `index.css`, grep | Inconsistent look, dark-mode overrides | Semantic token utilities; migrate per page | Low–Med |
| TD-03 | 225 `any` usages in screens | grep `: any|as any` | Type gaps hide API contract drift | Type API responses from OpenAPI (`docs/api`) | Low |
| TD-04 | Hash routing with ids mirrored into storage | `App.tsx` `ID_ROUTES` | No SSR for member screens; history quirks | Keep; consider path routing only with redirects (approval needed) | High |
| TD-05 | Two UI kits (web vs admin) | `rap_kit.tsx`, `admin/console/kit.tsx` | Duplicate effort | Shared tokens package first, components later | Med |
| TD-06 | 11 native `confirm()/alert()` calls | grep | Unstyled, inaccessible-ish, blocks thread | Replace with `Modal` confirm | Low |
| TD-07 | Ad-hoc breakpoints (560/639/760/900/1024) | `index.css` | Inconsistent responsive behaviour | Standard scale in Phase 3 | Low |
| TD-08 | 404-as-empty for missing profile/org | feature-audit.md | Console noise, ambiguous errors | Leave; document; optional additive endpoints | Med (contract) |
| TD-09 | Resume parsing inline with time budget | `CLAUDE.md` | Slow request path | Move to Celery task (additive) | Med |
| TD-10 | No staging environment; single VM | `CLAUDE.md` | Every release is straight to prod | Ephemeral local/E2E stack as gate; feature flags | — |
| TD-11 | 13 TODO/FIXME markers | grep | Minor | Triage in Phase 1 | Low |
