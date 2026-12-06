# Baseline (unmodified tree, `prod` @ 3287aa6, 2026-12-06, local macOS)

| Check | Result |
|---|---|
| API `pytest` | **1438 passed, 21 skipped** (3m53s, SQLite). One harmless "I/O operation on closed file" logging message at teardown |
| API `ruff check` | passed |
| Web `tsc --noEmit` | passed |
| Web `vitest` | **74 files, 383 tests passed** |
| Web `eslint src` | 0 errors, 353 warnings (mostly `no-explicit-any`) |
| Web `npm run lint` | **fails locally** (1,354 errors): it also lints untracked build output in `apps/web/.open-next/` and `.wrangler/`. CI is unaffected (clean checkout). Fix: add both folders to ESLint ignores |
| Admin `tsc` + `build` | passed |
| mypy, web `next build`, Playwright E2E | not run in Phase 0 (E2E needs the Docker stack; run in Phase 1) |
