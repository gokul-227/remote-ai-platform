# Investor demo readiness

Phase 10 deliverable. How to show the product without real member data, and what it can prove.

## Demo environment

- **Never demo on production accounts.** Production holds real members' data.
- Use the local demo stack: `tools/local/up.sh`, then `tools/local/seed.py` (and `seed_bulk.py` for
  volume). It signs in through the mock identity provider and creates every record through the public
  API, so the data behaves exactly like real use. All people, companies and jobs it creates use
  `example.com` addresses and are fictional; say so when presenting.
- Accounts: `alice@example.com` (runs a company and hires), `ben@example.com` and `chloe@example.com`
  (professionals), `admin@example.com` (staff); sign-in code `123456` (mock provider only).
- Screenshots for slides: `SHOWCASE_OUT=<dir> npx playwright test zz-showcase` in `tests/e2e` saves
  key screens at desktop and phone size, light and dark, from the same test stack.

## Walkthrough (about 10 minutes)

1. **Public site:** landing, a job hub, a public job page (search-friendly, no sign-in needed).
2. **Professional:** sign up, upload a resume, see the filled profile, open Matches for you and one
   match's explanation (skills, experience, time zone, rate).
3. **Apply and talk:** Easy Apply on a direct job; a message thread.
4. **Same account hires:** create an organisation, post a job, see ranked applicants with reasons.
5. **Deliver:** send a contract offer, accept it as the freelancer, open the project board, docs and
   sheets in the Workspace.
6. **Trust:** data export and account deletion; staff console with role-scoped access, audit trail,
   match-quality view.

## Differentiation in one line

One account to find work, win it and deliver it: job search, hiring, contracts and the project
workspace in one place, with AI that explains every match (PRODUCT_POSITIONING.md).

## Architecture and capability overview

- FastAPI modular monolith, PostgreSQL, Redis, Celery; Next.js web app and a separate staff console.
- One Oracle VM with Docker Compose, Cloudflare in front, nightly encrypted backups off-site.
- AI through LiteLLM on free-tier providers with per-member allowances; no paid fallback.
- Release gate: lint, types, ~1,200 API tests at 80%+ coverage, web and console tests, docs drift and
  111 browser journeys before every deploy (`ops/deploy/release-gate.sh`).
- Detailed diagram: `docs/architecture/`.

## What not to claim

No customer logos, testimonials, revenue or partnership claims until they exist and are authorised.
Traction numbers only from production, on the day, with their definition (PRODUCT_METRICS.md).
