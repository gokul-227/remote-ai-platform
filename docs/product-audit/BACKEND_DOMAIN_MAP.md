# Backend domain map

Source: `apps/api/app/domains/*` (one bounded context each; routers mounted under `/api/v1` in `apps/api/app/main.py`). Counts are decorator/class counts from source, 2026-12-06.

| Domain | Endpoints | ORM models/classes | Files |
|---|---|---|---|
| `admin` | 48 | 33 | announcement_models.py, backup_router.py, flag_models.py, incident_models.py, incident_router.py, inventory_router.py, models.py, moderation_router.py, operations_router.py, portfolio_router.py, repository.py, router.py, schemas.py, service.py, staff.py, staff_router.py |
| `analytics` | 2 | 5 | models.py, repository.py, router.py, schemas.py, service.py |
| `applications` | 11 | 6 | models.py, router.py |
| `assistant` | 4 | 6 | models.py, router.py, tools.py |
| `auth` | 15 | 13 | dependencies.py, display.py, erasure.py, export.py, models.py, names.py, repository.py, retention.py, router.py, schemas.py, service.py, supabase_admin.py, supabase_auth.py, workos_client.py, workos_router.py |
| `billing` | 35 | 37 | admin_router.py, applications.py, catalog.py, entitlements.py, grants.py, models.py, placements.py, router.py, service.py, team.py |
| `browser` | 13 | 10 | library.py, models.py, router.py |
| `channels` | 20 | 16 | models.py, router.py |
| `companies` | 17 | 11 | access.py, members_router.py, models.py, repository.py, router.py, schemas.py, service.py |
| `contracts` | 9 | 9 | engagement.py, lifecycle.py, models.py, router.py, schemas.py |
| `deliverables` | 8 | 6 | github.py, models.py, router.py, schemas.py, validation.py |
| `documents` | 20 | 16 | models.py, router.py |
| `endorsements` | 3 | 3 | models.py, router.py |
| `engineers` | 8 | 8 | models.py, repository.py, resume_extraction.py, router.py, schemas.py, service.py |
| `events` | 5 | 5 | models.py, router.py |
| `files` | 28 | 18 | access.py, attachments.py, models.py, office_preview.py, router.py |
| `github` | 6 | 2 | crypto.py, models.py, router.py |
| `groups` | 17 | 14 | models.py, router.py, schemas.py |
| `jobs` | 21 | 22 | backfill.py, board_discovery.py, board_validation.py, derive.py, list_cache.py, models.py, preferences_router.py, repository.py, router.py, saved_searches.py, schemas.py, service.py, source_policy.py |
| `marketplace` | 0 | 6 | models.py |
| `matching` | 4 | 3 | models.py, repository.py, router.py, schemas.py, service.py |
| `meetings` | 18 | 17 | models.py, router.py, schemas.py |
| `network` | 25 | 16 | contacts.py, models.py, router.py |
| `notifications` | 9 | 9 | models.py, preferences.py, push.py, router.py |
| `payments` | 6 | 6 | models.py, router.py, schemas.py |
| `projects` | 59 | 37 | demos.py, models.py, planning.py, router.py, workspace.py |
| `quality` | 5 | 10 | router.py, schemas.py |
| `saved_jobs` | 3 | 1 | models.py, router.py |
| `search` | 1 | 2 | models.py, router.py |
| `seo` | 3 | 4 | router.py |
| `slack` | 2 | 4 | api.py, commands.py, identity.py, models.py, router.py, security.py, service.py |
| `social` | 32 | 23 | admin_router.py, images.py, models.py, news.py, router.py, schemas.py, stream.py |
| `support` | 5 | 9 | models.py, router.py, schemas.py |
| `tasks` | 10 | 14 | models.py, router.py, service.py |
| `trust` | 7 | 10 | models.py, router.py, schemas.py, service.py |

## Cross-cutting

- `app/agents/` — LLM agents (resume parser, job enricher, quality engine) via `llm_client.py` (LiteLLM, free-tier chain).
- `app/services/` — ai (metering: reserve→settle), billing, email (Brevo outbox), notifications, payments (gated by `MARKETPLACE_PAYMENTS_ENABLED`), search, slack alerts.
- `app/worker/` — Celery worker + Beat (PG advisory lock), runs/retries/dead letters recorded in `tasks` domain tables.
- `app/core/` — config, health, security.
