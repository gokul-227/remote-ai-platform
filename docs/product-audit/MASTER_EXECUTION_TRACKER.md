# Master execution tracker

Plan: `remote-ai-platform-redesign.md` (owner's master prompt). Branch: `redesign/phase-0-discovery` (from `prod` 3287aa6, local only).
Statuses: Not started · In progress · Blocked · Ready for review · Completed.

| Phase | Status | Evidence | Tests | Risks |
|---|---|---|---|---|
| 0 Product discovery | Completed | This folder (11 discovery docs + issue register + roadmap + baseline) | Baseline recorded in BASELINE.md | Source-based only; no live signed-in walk yet |
| 1 Bug audit | Completed | ISSUE_REGISTER.md (ISS-12…26), screen audit of 53 routes ×4 | E2E baseline 71/16 → green after fixes | Actions disabled: local E2E is the only gate |
| 2 Product strategy | Not started | — | N/A | |
| 3 Design system | Not started | — | Component tests | Visual direction needs owner approval |
| 4 Global shell | In progress | Shared PageHeader, phone assistant tuck | Full E2E green | Touches every screen |
| 5 Page redesign | Not started | — | E2E | |
| 6 Feature improvements | In progress | Feed search restored; Jobs/Work LinkedIn-style filters | Unit + E2E | |
| 7 Backend | Not started | — | Integration | Additive only |
| 8 Performance | Not started | — | Measurements | |
| 9 Accessibility | Not started | — | axe | |
| 10 Testing | Not started | — | CI | |
| 11 Production readiness | Not started | — | Full regression | Single VM, no staging |
| 12 Final review | Not started | — | — | |

Completion criteria for Phase 0: every route, console screen and domain inventoried from source (done);
baseline recorded (done); owner approves findings and roadmap (pending).
