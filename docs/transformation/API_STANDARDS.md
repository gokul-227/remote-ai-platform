# API standards

Rules for new endpoints and for any endpoint being changed. They are derived from the existing code; the evidence is in [BACKEND_AUDIT.md](BACKEND_AUDIT.md). They apply to `apps/api` routes mounted under `/api/v1`. Existing endpoints migrate gradually. A rule never justifies a breaking change to a live client.

## 1. Structure

- One package per domain in `app/domains/<domain>/`: `models.py`, `schemas.py`, `router.py`. Add a `service.py` once a handler holds a state transition, a quota or money rule, or a read across domains. `contracts/lifecycle.py` is the model to follow.
- Routers parse input, resolve the caller, call the domain logic and shape the response. A handler must not import another domain's models in order to change them. It calls that domain's function instead.
- Mount new routers in `app/main.py` under `prefix="/api/v1"`.
- A new screen also needs the items CLAUDE.md lists (route, catalog entry, `product.yaml` feature and, where relevant, the assistant `SCREENS` entry).
- Membership: `ENGINEER` and `COMPANY` are the same member account. Use `require_role` for the gate and an explicit ownership check for each object.

## 2. Transactions

- Use the request session from `get_db` (`core/database.py:89-128`). It commits once, before the response is sent, and rolls back on any exception. Raising is the way to abort.
- **Do not call `db.commit()` in a request handler.** If a write must survive a failing request, such as an MFA failure counter, either:
  - write it on a separate `AsyncSessionFactory()` session, as `services/ai/metering.py:164` does; or
  - commit with a comment stating why.

  Code reviews reject uncommented commits.
- Use `db.flush()` when you need generated ids within the request, and `db.refresh(row)` before returning a row whose server-set columns were expired. Alternatively, return it through `OrmOut`.
- **Uniqueness under concurrency:** a unique constraint, plus `async with db.begin_nested():` and `except IntegrityError` mapped to 409 (`applications/router.py:240-245`). Never check-then-insert without the constraint.
- **State transitions:** load the row with `.with_for_update()` and validate it against the domain state rules (`contracts/router.py:284`).
- **Counters:** atomic `UPDATE ... SET n = n + 1` (`applications/router.py:247-252`), never read-modify-write.
- **Quota or limit checks:** reserve, then settle (`services/ai/metering.py`), serialised by an advisory lock on PostgreSQL.
- Any new concurrency rule needs a test in `tests/test_postgres_concurrency.py`. SQLite does not prove it.
- Retry safety: a create that a client may retry must be protected by a natural unique key or an idempotency key stored with the row.

## 3. Errors

### Target envelope

```json
{
  "success": false,
  "error": "Human-readable message, safe to show",
  "code": "NOT_FOUND",
  "details": [{ "field": "body.title", "message": "Field required", "code": "VALIDATION_ERROR" }],
  "request_id": "same value as the X-Request-ID header",
  "detail": "Same as error (kept for existing clients)"
}
```

- `error` and `detail` always carry the same string. Clients match exact `detail` values today (`"mfa_required"` in `apps/web/src/lib/api.ts:98`, WorkOS messages in `lib/workos.ts:54`), so existing `detail` strings must not change.
- `code` is stable, upper snake case and machine-readable. Clients branch on `code`, never on message text.
- `details` is present only for field-level problems.
- Never send provider error text, stack traces, SQL or another member's data in an error body. The 500 handler (`core/exceptions.py:147-153`) already enforces this for unhandled errors.

### Codes

Codes in use (keep these): `VALIDATION_ERROR`, `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `AI_UNAVAILABLE`, `PAYMENT_REQUIRED`, and the upgrade codes `APPLICATION_LIMIT`, `AI_ALLOWANCE_USED`, `HIRE_REQUIRED`, `HIRE_PRO_REQUIRED`, `NO_SEAT` (`lib/api.ts:153`).

Proposed additions: `RATE_LIMITED` (middleware 429), `AI_DAILY_LIMIT` (AI 429), `INTERNAL_ERROR` (500). Add others only with a client need.

### Raising

- In service code, raise `PlatformException` subclasses (`NotFoundException`, `ForbiddenException`, `ConflictException`, `UnauthorizedException`, `PaymentRequired`).
- In routers, `HTTPException` remains acceptable until migration step 2 has landed. After that, use the subclasses or pass a code.
- A 402 must use `PaymentRequired`, with a `code` and an `upgrade_url`. A bare `HTTPException(402)` does not trigger the upgrade prompt. Payment and billing paths are currently on hold, so changing them requires owner approval.

### Status codes

| Status | Use |
|---|---|
| 400 | Malformed but schema-valid input, such as an invalid cursor |
| 401 | Missing or invalid token |
| 402 | An allowance is used up (`PaymentRequired` only) |
| 403 | The caller can see the object but may not perform this action |
| 404 | The object does not exist, **or** the caller may not know it exists. Prefer 404 over 403 for objects the caller has no relation to, so existence is not revealed. |
| 409 | Duplicate, or a state conflict (wrong contract state, stale document version) |
| 422 | Validation, including combinations of fields (`jobs/router.py:156-168`) |
| 429 | Rate or quota limit, with `Retry-After` where it is known |
| 503 | Dependency unavailable (AI providers) |

### Migration (additive, in order)

1. Add `code` to `ErrorResponse` and fill `request_id` from the request context. The `PlatformException` handler serialises `exc.code`.
2. Register an `HTTPException` handler that returns the envelope with `detail` unchanged and a `code` derived from the status. Do the same for the rate-limit 429.
3. The web client reads `code` and `details[].message` (fixes BACKEND_AUDIT B-06).
4. Remove `detail` only after no client reads it. There is no date yet; the admin app and the E2E tests must be checked first.

## 4. Pagination

Standard for new list endpoints. It extends the jobs pattern, which is the largest existing user.

- Query parameters:
  - `limit`: default 20, `ge=1`, maximum 100 unless there is a documented reason.
  - `after`: an opaque keyset cursor, bounded with `max_length`.
- Response body: a JSON array of the item schema, unchanged from today.
- Response headers:
  - `X-Next-Cursor`: present only when another page may exist. In practice, send it when the page is full.
  - `X-Total-Count`: only when the value is the real total of matches, never the page length. Add `X-Total-Count-Capped: true` when the count is capped.
- Order by a stable unique key (timestamp, then id). Cursors encode that key, so offset scans do not grow with depth.
- An invalid or tampered cursor returns 400 with code `VALIDATION_ERROR`.
- `skip`/offset is allowed only for small or capped result sets, and needs an explicit maximum (`JOB_LIST_MAX_SKIP` in `jobs/router.py:146-148`).
- Any header a browser must read is added to `expose_headers` in `main.py:305`.
- Every list route has a maximum size, including "my items" lists.
- Do not use `PaginatedResponse` or `APIResponse` from `core/schemas.py`. Nothing uses them, and adopting them would create a second contract. Delete them when that is convenient.
- Existing alternatives stay until their screens are next changed: the social cursor query, the meetings cursor in the body, and the channels cursor pair. Each is then moved to this standard with a matching client change.

## 5. Requests and responses

- Every route declares `response_model` (or a return annotation FastAPI uses as one). Never return a bare ORM row or an untyped dict from a new route.
- For ORM rows, subclass `OrmOut` (`core/schemas.py:113-128`). It reads only loaded attributes, so there is no lazy load after commit.
- When the response contains data about someone other than the caller, list the exposed fields explicitly. Do not reuse the full table schema. This is the SEC-01 / A-04 lesson.
- Input validation:
  - Bound all strings (`max_length`), numbers (`ge`/`le`) and lists.
  - Links supplied by users use `HttpUrlIn` (http or https only) and are input-only. Response schemas must not re-validate stored values.
  - Skill lists go through `unique_skills`.
- Creates return `201` with the created resource. Deletes return `204` with no body. Updates return `200` with the updated resource.
- Times are ISO 8601 in UTC. Ids are serialised as strings (UUIDs).
- Responses that depend on the caller and could be cached set `Cache-Control: private, no-store` and `Vary: Authorization, Cookie` (`jobs/router.py:230-233`).
- New user-linked tables must be classified in `auth/export.py`, or a test fails.

## 6. Compatibility and documentation

- `/api/v1` changes are additive: new optional fields, new endpoints, new codes. Removing or renaming a field, a `detail` string or a header needs a matching client change in the same release, plus a decision entry.
- After a route change, run `make docs-sync` and commit the generated OpenAPI. CI runs `make docs-check`. Never edit `docs/api` by hand.
- Update the matching doc in `docs/` in the same change as the behaviour change (CLAUDE.md).

## 7. Checklist for a new or changed endpoint

- [ ] The router lives in its domain and is mounted under `/api/v1`. Rules about state, money, quota or other domains are in a service, not the handler.
- [ ] The caller is resolved; `require_role` is in place; ownership or membership is checked for every object id in the path or body.
- [ ] There is no `db.commit()` in the handler, or it has a comment giving the reason. Uniqueness uses a constraint plus `begin_nested`. Transitions use `with_for_update`.
- [ ] Concurrency-sensitive behaviour has a PostgreSQL test.
- [ ] Inputs are bounded; links use `HttpUrlIn`.
- [ ] A `response_model` is declared, with explicit fields for data about other parties.
- [ ] Errors use the envelope and a stable `code`. 402 goes through `PaymentRequired` only (billing on hold).
- [ ] Lists have `limit` and `after` and a maximum size. `X-Total-Count` is the real total or absent.
- [ ] The status code follows §3.
- [ ] Tests cover success, 401/403/404 for a non-owner, validation, and the response contract. Backend coverage stays at or above 80%.
- [ ] `make docs-sync` has been run and the matching doc in `docs/` is updated.
