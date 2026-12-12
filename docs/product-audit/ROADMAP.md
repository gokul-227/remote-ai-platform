# Prioritized execution roadmap

Each unit = one branch, small reviewable commits, tests green, tracker updated, owner approval before the next major unit.
Nothing deploys automatically; production release happens only when the owner asks.

| # | Unit | Scope | Gate |
|---|---|---|---|
| 0 | Phase 0 discovery (this) | docs/product-audit | Owner approval |
| 1 | Phase 1 audit | Local stack walk of all 69 registered routes + auth/public pages + 37 console screens (desktop/phone, light/dark), axe, endpoint authz review, perf on public pages → full issue register | Implementation approved; raise actual blockers |
| 2 | Phase 2 strategy | Gap analysis vs. reference-feature-inventory | Owner picks priorities |
| 3 | Phase 3 design system | Token scale (colour, type, space, radius, elevation, breakpoints), kit upgrade (Btn/Field/Modal/Menu/Table/Empty/Skeleton/Toast), docs page. Visual direction mock first | Owner approves visual direction |
| 4 | Phase 4 global shell | Top bar, section rail, mobile nav, search, create menu, notifications, assistant dock — same routes, same catalog | Regression E2E + screenshots |
| 5 | Phase 5 pages | One section at a time: Jobs → Home → Network → Messages → Work → Workspace → Account → Public pages → Admin | Per-page checklist |
| 6 | Phase 6 features | Approved items from Phase 2 | Per feature |
| 7–9 | Backend, performance, accessibility | Additive changes only | Tests + measurements |
| 10 | Testing | Visual regression baseline, E2E per page | CI green |
| 11–12 | Release + review | Feature-flagged rollout, rollback plan | Owner go |

Recommended first implementation unit after approval: **design tokens + visual direction mock** (zero
behaviour risk, unlocks every later page).
