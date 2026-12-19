# Agent Report — Public SEO Page Quality

**Date:** 2026-12-19  
**Branch:** `work/seo-quality-1219` (uncommitted; ready for review)

## Summary

Upgraded RAP's public SEO landing pages, hub pages, salary pages, employer index, HTML site map, job detail metadata, footer navigation, and API landing aggregates so every indexable page carries unique, real data within SEO length limits, thin pages (`< 3` live jobs) stay `noindex,follow` with clear paths up to parent hubs, and no indexable landing page is orphaned. No fake data, counts, salaries, reviews, testimonials, or ratings were added; no dependencies were added; no commits, pushes, or deployments were performed.

## What Changed

### 1. API Landing Aggregates (`apps/api`)
- **`apps/api/app/domains/jobs/schemas.py`**: Added backward-compatible optional fields to `JobLandingStats` (with safe defaults so cached payloads validate):
  - `latest_posted_at: datetime | None = None`
  - `top_locations: list[LandingFacet] = []`
  - `top_timezones: list[LandingFacet] = []`
  - `salary_listed_count: int = 0`
  - `salary_sample_size: int = 0`
- **`apps/api/app/domains/jobs/repository.py`**: Extended the existing single newest-2000 query inside `JobRepository.landing_stats` (zero extra DB queries) to project `location`, `tz_min`, `tz_max`, `salary_min`, `salary_max`, `currency`, and `salary_period`. Added pure helpers `top_locations`, `top_timezones`, and `salary_coverage`.
- **`apps/api/app/domains/jobs/router.py`**: Bumped the landing-stats Redis cache key from `landing:v3:` to `landing:v4:` so fresh responses populate the new fields immediately.
- **`apps/api/tests/test_seo_rank.py`**: Added unit tests for `top_locations`, `top_timezones`, and `salary_coverage`, and asserted the new fields exist on the empty-result API response.

### 2. Shared Pure SEO Content Helpers (`apps/web/src/lib`)
- **`apps/web/src/lib/seoContent.ts`** (new):
  - `TITLE_MAX = 65`, `DESCRIPTION_MAX = 158`.
  - `monthYear`, `shortMonthYear`, `formatPostingDate` (UTC, deterministic).
  - `fitText`, `buildTitle` (keeps count, month/year, and page suffix intact while trimming long headings at word boundaries), and `buildDescription` (joins factual clauses within `DESCRIPTION_MAX`).
  - `salaryCoverage` (computes real `%` with positive pay + currency + period and flags partial/capped samples explicitly).
  - `enrichStats` (fallback real-data extractor from rendered page-1 job rows only when API `landing-stats` omits newer optional fields).
  - `filterRelatedGroups` (removes sibling role/skill/location links with `< MIN_INDEXABLE_JOBS` in the snapshot and empty `/remote-salaries/<role>` links; sorts remaining links by live count; preserves unknown entries when snapshot lacks them).
  - `isIndexableInSnapshot` (shared hub/sitemap threshold rule, `MIN_INDEXABLE_JOBS = 3`).
- **`apps/web/src/lib/landing.ts`**: Extended `LandingStats` type with optional fields and enriched `landingIntro` with newest posting date, top locations, top time zones, and `%` of listings publishing pay (explicitly distinguishing full totals vs newest-N sample, and showing median/range only when `salary.count >= MIN_INDEXABLE_JOBS`).
- **`apps/web/src/lib/hubs.ts`**: Enriched `landingFaq` with newest posting date, top locations/time zones, and `%` with salary listed (matching visible page copy and only emitted when data supports each answer). `FAQPage` JSON-LD continues to render only alongside the visible `<FaqSection>` `<dl>`.

### 3. Landing Pages, Hubs, Salaries, Jobs & Footer (`apps/web/src/app`)
- **`apps/web/src/app/remote-jobs/Landing.tsx`**:
  - Updated `landingMetadata` to use `buildTitle` and `buildDescription` with count, month/year, page suffix (when `page > 1`), `%` listing pay, top employers, canonical URL, OG/Twitter tags, and `robots: { index: false, follow: true }` for thin (`< 3`) or out-of-range pages.
  - Merged `enrichStats(stats, jobs)` on page 1 so intro, insights, and FAQ share one real dataset.
  - Added an explicit thin-page notice linking directly up to the parent hub (`spec.trail.at(-2)`) and `/remote-jobs`.
  - Grouped internal links under a semantic `<h2>Related searches</h2>` section and filtered links via `filterRelatedGroups` against the snapshot.
- **`apps/web/src/app/remote-jobs/LandingInsights.tsx`**: Added summary metrics (`Open listings`, `Newest listing`, `With pay listed` with exact denominator), `Top locations` (linked to matching `/remote-jobs/in/<slug>` pages), and `Common time zones`.
- **`apps/web/src/app/remote-jobs/page.tsx`**:
  - Added count + month/year, length bounds, and `socialMetadata` (OG/Twitter) to `generateMetadata`.
  - Replaced plain category links with complete snapshot-backed hub sections linking every indexable landing page so nothing is orphaned: **Browse by role**, **Browse by skill**, **Ways of working**, **Browse by location**, **Companies hiring remotely** (direct `/remote-jobs/at/<slug>` links + `/remote-jobs/at`), **Roles by skill**, **Roles by location**, and **Remote salaries** (published `/remote-salaries/<role>` pages + `/remote-salaries`).
  - Switched inline BreadcrumbList `<script>` to `<Breadcrumbs>` + `<JsonLd data={breadcrumbJsonLd(...)} />`.
- **`apps/web/src/app/PublicChrome.tsx`**: Added **Remote salaries** (`/remote-salaries`) link to `PublicFooter`.
- **`apps/web/src/app/sitemap/page.tsx`**: Aligned the HTML site map with the snapshot so it links every indexable topic, place, published salary role, role×skill, topic×place, and employer page while omitting confirmed thin (`< 3`) combinations.
- **`apps/web/src/app/RemoteHub.tsx`**: Updated `hubMetadata` (`/remote-work`, `/work-from-home-jobs`, `/remote-jobs/in`) to use `buildTitle` / `buildDescription` with count + month/year within length limits; removed unused `HUBS[*].title` property; passed `enrichStats` to intro and FAQ.
- **`apps/web/src/app/remote-jobs/at/page.tsx`**: Converted static `metadata` to `generateMetadata` with employer count, month/year, length limits, and `socialMetadata` (OG/Twitter).
- **`apps/web/src/app/remote-salaries/Salary.tsx`**: Updated `salaryMetadata` to include published sample count and month/year (from snapshot `updated` date) within length limits, retaining OG/Twitter tags and `noindex,follow` for thin pages.
- **`apps/web/src/app/jobs/[id]/page.tsx`**:
  - Bounded `generateMetadata` title and description via `buildTitle` / `TITLE_MAX` and `summary(..., DESCRIPTION_MAX)` while preserving role + company + location uniqueness, canonical URL, and OG/Twitter tags.
  - Added a direct link to the job's primary topic hub (or `/remote-jobs`) inside the expired-job status banner, alongside the existing `noindex,follow` metadata, suppressed `JobPosting` JSON-LD, and live similar-job sections.
  - Preserved existing `src/proxy.ts` 410 Gone behavior for long-gone jobs and existing `jobPostingJsonLd` rules (including omitting `validThrough` because `JobPost` has no employer deadline column).

### 4. Performance
- All updated SEO pages remain strictly Server Components; no client-only rendering was introduced for main content.
- No new `<img>` elements were added; existing brand images keep explicit `width` and `height`.
- Summary metrics and grids render deterministically in SSR HTML to avoid layout shift.

## Files Changed / Added

**Added:**
- `apps/web/src/lib/seoContent.ts`
- `apps/web/src/lib/seoContent.test.ts`
- `docs/transformation/AGENT_REPORT_SEO_QUALITY.md`

**Modified:**
- `apps/api/app/domains/jobs/repository.py`
- `apps/api/app/domains/jobs/router.py`
- `apps/api/app/domains/jobs/schemas.py`
- `apps/api/tests/test_seo_rank.py`
- `apps/web/src/app/PublicChrome.tsx`
- `apps/web/src/app/RemoteHub.tsx`
- `apps/web/src/app/jobs/[id]/page.tsx`
- `apps/web/src/app/public_refinement.test.tsx`
- `apps/web/src/app/remote-jobs/Landing.tsx`
- `apps/web/src/app/remote-jobs/LandingInsights.tsx`
- `apps/web/src/app/remote-jobs/at/page.tsx`
- `apps/web/src/app/remote-jobs/page.tsx`
- `apps/web/src/app/remote-salaries/Salary.test.tsx`
- `apps/web/src/app/remote-salaries/Salary.tsx`
- `apps/web/src/app/sitemap/page.tsx`
- `apps/web/src/lib/hubs.test.ts`
- `apps/web/src/lib/hubs.ts`
- `apps/web/src/lib/landing.test.ts`
- `apps/web/src/lib/landing.ts`

## Tests & Verification

- `apps/web`:
  - `npx tsc --noEmit` — **passed** (0 errors).
  - `npm run lint` — **passed** (0 errors, 356 pre-existing warnings).
  - `npm test` — **passed** (126/126 test files, 657/657 tests, including `claims.test.ts`, `seoContent.test.ts`, `landing.test.ts`, `hubs.test.ts`, `sitemaps.test.ts`, `seoRank.test.ts`, `jobPostingJsonLd.test.ts`, `structuredData.test.ts`, `Salary.test.tsx`, `public_refinement.test.tsx`).
  - `npx prettier --check` on all 17 changed/added web files — **passed** (formatted 7 files with Prettier, then re-checked clean).
- `apps/api`:
  - `PYTHONPATH=. /Users/gokulr/Developer/GitHub/rap-w-jira/apps/api/.venv/bin/pytest -q -p no:cacheprovider -p no:logging` — **1,669 passed, 30 skipped, 3 failed**. All SEO tests passed (`test_seo_landing.py`, `test_seo_rank.py`, `test_seo_counts.py`, etc.). The 3 failures were all in `tests/test_resume_upload_ai_parsing.py` (`test_resume_upload_succeeds_and_stores_url`, `test_resume_upload_still_succeeds_when_ai_parsing_fails`, `test_resume_parsing_is_bounded_by_a_total_budget`) trying to reach S3/MinIO via `client.head_bucket` inside the offline sandbox.
  - `/Users/gokulr/Developer/GitHub/rap-w-jira/apps/api/.venv/bin/ruff check .` — **passed** (`All checks passed!`).

## What Could Not Be Verified / Notes for Reviewer

1. **`validThrough` on `JobPosting` JSON-LD**: `JobPost` has no real employer application-deadline column (only `posted_at` and retention `expired_at`). Per existing repo contract and `jobPostingJsonLd.test.ts`, `validThrough` remains intentionally omitted rather than invented.
2. **Production build / Lighthouse / Core Web Vitals**: Did not run `next build` or live browser LCP/CLS measurements against a running API.
3. **Live database / Redis / Search Console**: Did not test against live PostgreSQL, Redis, or production snapshots (API landing-stats query projection changes were tested on SQLite; reviewer should verify the Postgres query plan on production-scale `job_posts` if desired).
4. **3 sandbox-blocked API tests**: Re-running `tests/test_resume_upload_ai_parsing.py` outside the sandbox (with MinIO/local storage reachable) was not performed; those tests are unrelated to SEO.
5. **Prettier-only edit after web suite**: Prettier reformatted 7 web files after `npm test` ran; whitespace-only formatting changes were checked with `npx prettier --check`, and tests were not re-run a second time.
6. **Employers > 500 on `/remote-jobs`**: `/remote-jobs` fetches up to 500 employers (matching `/remote-jobs/at` and `/sitemap`) and links to `/remote-jobs/at` for the full directory. If more than 500 indexable employers exist in production, `/remote-jobs/at` itself is paginated/limited at 500 as before; consider raising or paginating `/remote-jobs/at` in a follow-up if needed.
