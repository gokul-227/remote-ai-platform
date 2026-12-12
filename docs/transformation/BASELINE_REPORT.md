# Baseline report

Phase 0 deliverable, 2026-12-12. Every number below was measured in this session or is quoted
with its source. Where something could not be measured, the gap is stated instead of estimated.

## Architecture (verified from code)

| Area | Fact | Source |
|---|---|---|
| Backend | FastAPI modular monolith, 35 domain packages, **509 endpoints** (method + path): 350 signed-in, 91 staff-only, 18 optional sign-in, 50 anonymous | `tools/transformation/route_audit.py` |
| Data | PostgreSQL 17; 135 mapped tables; 96 Alembic migrations (latest `096_analytics_mfa_rls`) | `grep __tablename__`; `alembic/versions` |
| Frontend | Next.js 16 / React 19; public pages server-rendered; member app is a hash-routed client app with **73 registered routes** in 95 `.tsx` modules (~33k lines; largest 3,401) | `apps/web/src/figma` |
| Staff console | Separate static Next.js export, role-scoped by 6 staff roles on the backend | `apps/admin`, `admin/staff.py` |
| Background work | Celery worker + Beat on Redis; runs, retries and dead letters recorded in PostgreSQL | `app/worker`, `domains/tasks` |
| Production | One Oracle VM, Docker Compose, Caddy (zstd/gzip), Cloudflare DNS/proxy; every app container has a memory limit and a restart policy | `infra/docker/docker-compose.prod.yml`, `Caddyfile` |
| Live version | Web and API both `f228c42` at 2026-12-12 21:31 UTC | `/health/version`, `/api/version` |

## Tests (measured 2026-12-12, branch `transformation/end-to-end` @ `4abdc13`)

| Suite | Result | Time |
|---|---|---|
| API (pytest, SQLite) | **1,477 passed**, 23 skipped, 17 subtests passed | 421 s |
| API coverage | **91%** of 24,540 statements (CI floor 80%) | — |
| API lint / types | ruff clean; mypy clean | 2 s |
| Web unit (Vitest) | **442 passed** in 85 files | 7 s |
| Web types / lint | tsc clean; ESLint 0 errors (warnings remain) | 9 s |
| Staff console | **93 passed** in 13 files; tsc clean | 3 s |
| Generated docs drift | clean | 6 s |
| E2E (Playwright, Chromium) on `origin/prod` `c63dc2a` | `files`, `platform`, `workspace-navigation`: **11 passed** | 22 s |

The full E2E suite (29 specs) has not been run in this session; the last recorded full run was
101 passed / 9 skipped on 2026-12-12 (`docs/product-audit/CONTINUATION_2026-12-12.md`).

## Frontend performance

Local samples only, from `docs/product-audit/PERFORMANCE_BASELINE_2026-12-12.md` (not production
Web Vitals): landing page ~0.9 MB transferred, ~0.52 MB decoded JS; the member app `/#jobs` ~1.5 MB
transferred, ~1.18 MB decoded JS; no long tasks observed on a fast machine. Built JS totals 5.7 MB
raw / 1.8 MB gzip across 98 chunks.

## Infrastructure snapshot (read-only, 2026-12-12 ~21:47 UTC)

| Metric | Value |
|---|---|
| VM uptime | 27 days |
| Load average (1/5/15 min) | 1.82 / 1.43 / 1.61 |
| Root disk | 97 GB of 183 GB used (53%) |
| Memory | 22 GB total, ~9 GB available |
| Nightly encrypted backup | Succeeded 02:33 UTC; 14 offsite copies retained; extra run before deploy 22:03 UTC succeeded |

## Not measured (gaps, no estimates)

- **Production API latency and error rates.** Sentry and Prometheus `/metrics` exist; no export was
  taken in this session. Needed for Phase 5.
- **Production Core Web Vitals.** No real-user measurement is collected yet.
- **Database query performance.** No `pg_stat_statements` sample taken; slow-query review is a Phase 3 task.
- **Backup restore.** Backups run; a timed restore drill has not been observed in this session
  (see `docs/operations/backups-restore.md` for the documented procedure).
- **Infrastructure cost.** Runs on free tiers by policy (D-02); no billing export reviewed.
- **Accessibility.** Automated axe checks run in the `responsive` E2E spec; no manual
  assistive-technology review has been done (A-11 fixed one known defect).
- **Build time.** Not timed reliably while other suites shared the machine.
