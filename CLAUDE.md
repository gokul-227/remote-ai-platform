# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project overview

Remote AI Platform is a remote-work platform: it aggregates remote jobs from external boards, builds
profiles (optionally AI-assisted from a resume), computes explainable matches, and supports applications,
hiring, freelancing contracts, messaging, channels, communities, meetings and calls, project boards,
documents/sheets/slides, GitHub, an in-app browser and an AI assistant. There is **one member account**:
roles `ENGINEER` and `COMPANY` both mean "member" and pass the same gates (`require_role` treats them
alike); ownership checks (`!= ADMIN`, `require_project_owner`) decide who may act on a resource. Staff
(`ADMIN`) use the separate console in `apps/admin`. User-facing copy says "professional", never "engineer".

Monorepo layout: npm workspaces (`apps/*`, `tests/*`) orchestrated by Turborepo.
- `apps/api` — FastAPI backend (Python 3.11, async SQLAlchemy 2, Alembic, LiteLLM)
- `apps/web` — Next.js 16 / React 19 frontend; the product UI lives in `apps/web/src/figma`
- `apps/admin` — staff console (static Next.js export, deployed to admin.remoteaiplatform.com)
- `tests/e2e` — Playwright journeys against an isolated stack + mock Supabase Auth
- `infra/docker/docker-compose.yml` — local infra (Postgres, Redis, MinIO, API, web)

**apps/web has its own `CLAUDE.md`/`AGENTS.md`** warning that this repo pins recent Next.js/React
versions with breaking API/convention changes — check `node_modules/next/dist/docs/` before writing
frontend code rather than relying on memorized conventions.

## Commands

```bash
# Backend (apps/api)
cd apps/api
python3.11 -m venv .venv && .venv/bin/pip install -e ".[dev]"
.venv/bin/uvicorn app.main:app --reload     # API on :8000
.venv/bin/alembic upgrade head              # apply migrations
.venv/bin/pytest                            # tests (SQLite, Supabase-style test tokens)
.venv/bin/celery -A app.worker.celery_app worker -Q default,imports   # background worker
.venv/bin/celery -A app.worker.celery_app beat                       # scheduler (one instance; PG advisory lock)
.venv/bin/ruff check . && .venv/bin/mypy app

# Frontend (apps/web)
cd apps/web
npm run dev / npm run build / npm run lint / npx tsc --noEmit / npm test

# E2E (see README): mock Supabase + docker-compose.e2e.yml, then
cd tests/e2e && npx playwright test

# Generated docs (never hand-edit docs/architecture, docs/api)
make docs-sync      # architecture diagram + OpenAPI
make docs-check     # CI's drift check
make postman-sync DRY_RUN=1   # OpenAPI -> Postman collection; CI pushes it to the Postman cloud from prod
```

## Architecture, in one paragraph

`apps/api/app/domains/` holds one subpackage per bounded context (`models.py` / `schemas.py` /
`router.py`, plus `repository.py` / `service.py` where they exist); all routers mount under `/api/v1` in
`apps/api/app/main.py`. **Identity is Supabase Auth, moving to WorkOS AuthKit** (`AUTH_PRIMARY_PROVIDER`, `NEXT_PUBLIC_AUTH_PROVIDER`; `AUTH_ACCEPT_SUPABASE=false` turns Supabase off): the API verifies access
tokens (JWKS) in `app/domains/auth/supabase_auth.py`, links WorkOS users by verified email through `user_identities`, proxies WorkOS sign-in in `auth/workos_router.py` and never mints tokens; role lives in the app's own
`users` table. AI calls go through LiteLLM only (`app/agents/*` → `app/services/ai/service.py` →
`app/agents/llm_client.py`), using the free-tier chain in `AI_FREE_TIER_CHAIN` with per-user token
allowances (`app/services/ai/metering.py`). Background work runs on Celery (`app/worker/`: worker +
Beat scheduler, Redis as broker only) with every run, retry, dead letter, import checkpoint and heartbeat
recorded in PostgreSQL (`app/domains/tasks/`); job imports are scheduled from the `job_sources` table and
operated from the staff console (`/admin/background/*`). Imports run only on the Celery worker on the
production VM; GitHub Actions is for CI and deployments only. Production is one Oracle VM
(`infra/docker/docker-compose.prod.yml`, deployed by `.github/workflows/deploy-vm.yml`); Cloudflare is
DNS/proxy only (no Workers), and there is no dev environment. The VM runs PostgreSQL 17 and Redis in
compose, Oracle Object Storage holds files and nightly encrypted backups (`ops/backup`), email goes
through Brevo, every alert goes to Slack, and `/opt/rap/.env` is rendered from Infisical by
`ops/vm/render-env.sh`. Resume parsing runs on the worker (`engineers.parse_resume`, A-07): the upload answers "processing", the app polls the profile's `resume_parse_status`, and a per-upload token stops an older parse from overwriting a newer one (`RESUME_PARSE_IN_WORKER=false` parses inline). Money movement is gated off
(`MARKETPLACE_PAYMENTS_ENABLED`); contract/milestone state rules live in `app/domains/contracts/lifecycle.py`.
The frontend is a hash-routed client app in `apps/web/src/figma` (routes in `App.tsx`; the navigation
catalog — five places (Home, People, Jobs, Freelance, Workplace), the Inbox behind the message icon, plus Account, with their groups — and the shell live in `rap_shell.tsx`, shell styles in `styles/fb-shell.css`), styled via its own
CSS/Tailwind utilities — not a component library. A new screen needs a route in `App.tsx`, an entry in the
catalog, a feature in `tools/architecture/product.yaml`, and (if the assistant should open it) an entry in
`SCREENS` in `apps/api/app/domains/assistant/tools.py`.

Conventions that tests enforce: AI calls reserve then settle quota (`services/ai/metering.py`); the data
export is an explicit list (`auth/export.py`, a test fails for unclassified user-linked tables); deleting an
account is refused while signed contracts/payments exist (`auth/retention.py`); links from users must be
http(s) (`HttpUrlIn`, `safeHref`); migration ids fit VARCHAR(32); product copy may not claim escrow, personal
picks or unverified numbers (`claims.test.ts`); CI fails below 80% backend coverage. Concurrency is tested on
PostgreSQL (`tests/test_postgres_concurrency.py`), not SQLite.

## Documentation

All documentation lives in `docs/` (index: `docs/README.md`): architecture, operations runbooks
(deploy, rollback, backups, incidents, monitoring, secrets, free-tier limits), development, product and the
decision log. The repo is public: docs name Infisical secrets, never values, account ids, IPs or personal
data. Update the matching doc in the same change as the behaviour.
