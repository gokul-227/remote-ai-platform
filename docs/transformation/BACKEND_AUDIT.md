# Backend audit (Phase 3)

Written 2026-12-13, offline, from the code on `transformation/platform-quality`. No production data, credentials or external services were used. Counts come from text searches over `apps/api/app`. They are approximate, so re-run them before using any as a target. Rules for new and changed endpoints are in [API_STANDARDS.md](API_STANDARDS.md). Related findings: MASTER_AUDIT A-07, A-13, A-15.

Billing, payments, production and deployment are on hold under owner instruction (D-31 and the billing pause). Findings that touch those areas are recorded here but must not be implemented until the owner lifts the hold.

## 1. Boundaries

| Area | Evidence | Assessment |
|---|---|---|
| App factory | `app/main.py:273-391`. 57 `include_router` calls under `/api/v1`. The health router is also mounted at the root for load balancers (`main.py:330`). | One version prefix. No second version is needed yet. |
| Domain layering | Only 11 domains have a `service.py` or `repository.py`: admin, analytics, auth, billing, companies, engineers, jobs, matching, slack, tasks, trust. | The other domains keep queries and business rules in router handlers. These include projects, channels, meetings, files, documents, groups, social, network, contracts and applications. |
| Router size and coupling | `projects/router.py` has 46 route decorators. It imports from 9 other domains: analytics, auth, billing, companies, contracts, engineers, marketplace, network, projects. | Cross-domain rules sit in HTTP handlers, so they can only be tested through HTTP. |
| Rules already outside routers | `contracts/lifecycle.py` (contract and milestone state), `services/ai/metering.py` (AI quota), `auth/export.py` and `auth/retention.py`, `billing/placements.py`. | This is the right pattern, and tests enforce these rules (CLAUDE.md). |
| Surface | Count mounted routes using `tools/transformation/route_audit.py`. Nested routers make decorator counts approximate. | Refresh the inventory when routes change. |

**B-01 (P2): business rules in routers.** Move rules out of handlers only when a domain is next changed. Start with state transitions and quota paths, then cross-domain reads. Do not move code for its own sake.

## 2. Transaction behaviour

**Default: one transaction per request, committed before the response is sent.**

- `core/database.py:89-125` (`session_dependency`) registers commit or rollback on FastAPI's per-call exit stack. That stack closes after the response is serialised but before it is sent.
- A failed commit therefore becomes a 500, never a false 2xx, and the client can read its own write straight away. Test: `tests/test_commit_before_response.py`.
- Sessions use `expire_on_commit=False` and `autoflush=False` (`database.py:80-86`).
- Server-set columns such as `updated_at` are expired after a write. Handlers either refresh the row or return `OrmOut`, which reads only loaded attributes (`core/schemas.py:113-128`). Example: `applications/router.py:256-257`.

Any exception, including `HTTPException`, rolls back the whole request. For example, the duplicate-application 409 (`applications/router.py:240-245`) also undoes the allowance spent earlier in the same request, unless the spend function commits on its own session.

**Concurrency controls in use**

| Mechanism | Where |
|---|---|
| Savepoint plus unique constraint (`begin_nested` / `IntegrityError`) | Duplicate apply (`applications/router.py:242-245`), payments webhook replay (`payments/router.py:375-383`) |
| Row locks (`with_for_update`) | Contracts (`contracts/router.py:284, 332, 460`; `contracts/engagement.py:16`), plus channels, meetings, social, events, endorsements, groups, files and companies. Together with the other mechanisms in this table, there are 61 uses across 25 files. |
| Advisory locks | AI reservation (`services/ai/metering.py:166`, PostgreSQL only); single Celery Beat instance (CLAUDE.md) |
| Separate session on purpose | AI reserve and settle open their own session (`metering.py:164`), so a reservation is recorded even if the request rolls back |
| PostgreSQL tests | `tests/test_postgres_concurrency.py`, 12 tests: MFA backup code used once, MFA lockout, duplicate applies, likes, AI allowance, email dispatch, assistant confirm, bulk job upsert, document save conflict and restore |

**B-02 (P2): explicit commits inside requests.**

- There are 111 `await db.commit()` calls in 33 domain files. Some are outside request handlers: `tasks/service.py` (14), job import code and `social/news.py`.
- Request-path examples: `groups/router.py` (10), `admin/router.py` (7), `auth/mfa.py` (7), `payments/router.py` (5), `social/admin_router.py` (5), `auth/router.py` (5).
- Each commit inside a request splits it into several transactions. A failure after that commit leaves partial state, and the commit-before-response guarantee then covers only the final part.
- Some commits are intended. For example, an MFA failure counter must persist even when the request fails.
- Standard: each such commit is either removed or carries a comment giving its reason.
- Review order: auth/mfa, groups, admin, social admin. Payments waits for the billing hold to lift.

**B-03 (P3): no shared idempotency mechanism.** Idempotency handling is implemented per domain: payments, the email outbox and service, task runs and the worker, and Stripe Connect. The term also appears in the channels, notifications, projects and network-contacts models, which were not reviewed in detail. Member writes otherwise rely on unique constraints, where they exist, to survive client retries.

## 3. Pagination

There is no shared contract. `PaginatedResponse` and `APIResponse` are defined in `core/schemas.py:14-50`, but nothing imports either. Patterns found:

| Pattern | Where | Note |
|---|---|---|
| `skip`/`limit` plus `X-Total-Count` header (and `X-Total-Count-Capped`) | jobs (`router.py:146-149, 262-265`), support (`router.py:194`), admin portfolio (`portfolio_router.py:104`) | Headers are exposed through CORS (`main.py:305`) |
| Keyset cursor: `after` query in, `X-Next-Cursor` header out | jobs, `sort=recent` only (`router.py:150-154, 266-267`); test `test_jobs_pagination.py` | Best existing pattern. `skip` is capped at `JOB_LIST_MAX_SKIP`. |
| Opaque `cursor` query parameter; an invalid cursor returns 400 | social stream (`social/router.py:814-847`) | |
| Cursor in the response body | meetings (`meetings/router.py:729`) | Differs from the jobs header approach |
| Message-id plus timestamp cursor pair | channels (`channels/router.py:301`) | Returns 422 when only half is supplied |
| `X-Total-Count = len(returned list)` | documents (`router.py:253`), projects (`router.py:788`) | Correct only if the route is unpaginated. Not verified. |

There are about 80 `limit`, `offset` or `page` query parameters in 34 files, against about 505 routes.

**B-04 (P2): list routes without a limit.** Many list endpoints return everything the caller owns. This is cheap at today's volume but unbounded as usage grows. Use `route_audit.py` to inventory GET routes that return lists, then give each one a maximum page size.

**B-05 (P3): misleading totals.** Verify the two `X-Total-Count = len(...)` routes. If either is ever paginated, it must send the real total or drop the header.

## 4. Error shapes

At least five body shapes reach clients:

| Source | Body | Volume / where |
|---|---|---|
| `raise HTTPException(...)`; no custom handler is registered | `{"detail": "<str>"}` | About 670 raises in 63 files. This is the dominant shape. |
| `PlatformException` subclasses (`core/exceptions.py:15-63`) | `{"success": false, "error": "<str>", "details": null, "request_id": null}` | 15 raises, all in services: jobs, matching, engineers, companies, analytics |
| Request validation (`exceptions.py:129-145`) | `{"success": false, "error": "Validation failed", "details": [{"field", "message", "code"}]}` | Every 422 generated by FastAPI |
| `PaymentRequired` and the AI allowance (`exceptions.py:73-93, 104-105`) | `{"success": false, "error", "detail", "code", "upgrade_url"}` | Billing gates (on hold) |
| Rate limiter (`core/middleware.py:98-103`) | `{"detail": "..."}` plus a `Retry-After` header | 429 |
| AI daily cap or provider failure (`exceptions.py:106-117`) | `{"success": false, "error": ...}` with no code | 429 / 503 |
| Unhandled exception (`exceptions.py:147-153`) | `{"success": false, "error": "Internal server error"}` | 500 |

The web client copes through `extractErrorMessage` (`apps/web/src/lib/api.ts:155-173`), which reads `detail` first and then `error`. Clients also depend on exact `detail` strings: `"mfa_required"` (`lib/api.ts:98`) and the WorkOS errors (`lib/workos.ts:54`).

**B-06 (implemented).** The web client now reads validation messages and labels from `details[]` and preserves legacy `detail` responses. See `apps/web/src/lib/api.test.ts`.

**B-07 (P2, billing hold): a 402 without a code.** `applications/router.py:218-223` raises a plain `HTTPException(402)` for the proposal allowance, with no `code` or `upgrade_url`. The client's upgrade prompt keys on `code` (`lib/api.ts:139-153`), so it does not open. Other gates use `PaymentRequired`. Fix this when billing work resumes.

**B-08 (P3): `code` and `request_id` never reach clients.**

- `PlatformException.code` exists, but the handler drops it (`exceptions.py:124-127`; `ErrorResponse` has no `code` field).
- `ErrorResponse.request_id` exists, but it is never filled in, although every response already carries `X-Request-ID` (`middleware.py:31-45`).
- As a result, support cannot ask users for the request id from the error text.

## 5. Response contracts

There are about 305 `response_model=` declarations against about 505 routes. A-15 typed applications, 36 projects endpoints, moderation, saved jobs and blocks. About 45 routes remain. They build dicts field by field or stream files, and the A-15 review found no leak in them. `OrmOut` (`core/schemas.py:113-128`) is the tool for typing ORM rows without a lazy load after commit.

About 122 routes declare `status_code=201` or `204`. Other creates return the default 200.

## 6. Other observations

- **B-09 (P2, verify in Phase 4).** Review proxy configuration and rate limiting together in an isolated environment.
- Resume parsing runs on the Celery worker (A-07, 2026-12-13): token-guarded against out-of-order runs, reported failed after 10 minutes without a result; inline parsing remains as a setting.
- OpenAPI, `/docs` and `/redoc` are disabled in production (`main.py:283-295`). Generated API docs come from `make docs-sync`.

## Remaining Phase 3 work

1. B-06 follow-up. Check form-specific focus and field association in browser journeys.
2. B-08: add `code` to `ErrorResponse`, serialise `exc.code`, and fill `request_id` from the request context. This is additive and non-breaking. Add an API test.
3. Add an `HTTPException` handler that returns the standard envelope and keeps `detail` unchanged (API_STANDARDS §3, migration step 2).
4. B-02: commit review in the order auth/mfa, groups, admin, social admin. Payments waits for the hold to lift.
5. B-04: inventory list routes and apply limits; then B-05.
6. Finish A-15 typing for the routes that build dicts.
7. B-01: move rules out of routers when each domain is next changed.
8. On hold: B-07 and any change to 402 or payment paths.
9. Phase 4: B-09.
