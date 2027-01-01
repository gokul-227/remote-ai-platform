# Search visibility (SEO) operations

What the platform does to be crawled, indexed and ranked, how to watch it in Google Search
Console, and what to check every week. No one can guarantee rankings. Everything below is
what search engines document as helping a site get discovered and understood. Do not add copy that
promises a ranking.

## What exists

### Public, server-rendered pages (`apps/web/src/app`)

| Page | Path | Notes |
| --- | --- | --- |
| Home | `/` | Organization + WebSite JSON-LD (with `SearchAction` → `/remote-jobs?q=`) |
| Job index | `/remote-jobs` | Categories, places, companies link, search form, paginated latest jobs (`?page=N`); `?q=` results are `noindex,follow` |
| Category | `/remote-jobs/<topic>` | Role, skill and work type topics (`lib/seo.ts` `TOPICS`) |
| Location | `/remote-jobs/in/<place>` | Places in `PLACES`: countries, regions, worldwide |
| Country hub | `/remote-jobs/in` | Live counts grouped into countries and regions |
| Remote work hubs | `/remote-work`, `/work-from-home-jobs` | Latest jobs, live role/place links, guides and visible FAQs |
| Role × location | `/remote-jobs/<topic>/in/<place>` | every topic × place |
| Role × skill | `/remote-jobs/<role>/<skill>` | Roles and skills (`lib/landing.ts` `ROLES`, `SKILLS`) |
| Salaries | `/remote-salaries`, `/remote-salaries/<role>` | Pay by role, currency, period and experience, with employer medians and recent jobs |
| Salary by place | `/remote-salaries/<role>/in/<place>` | Median stated pay per currency and period with the number of ads behind it, from the snapshot's `explorer` (≥ 5 ads a band); indexed and in the sitemap when one band has ≥ 10 ads |
| Visa sponsorship | `/remote-jobs/visa-sponsorship` | Remote jobs whose ad mentions visa sponsorship (`visa_sponsorship=true`). Copy says "the ad mentions it", never a promise |
| Working hours | `/remote-jobs/hours`, `/remote-jobs/hours/<hours>/<country>` | Remote jobs whose ad names hours inside a region's window (`hours=europe|north-america`) and that are open to the country (`open_to`: located there, region-wide or worldwide). Pairs live in `work_hours.py` and `lib/workHours.ts` (a test compares them). Each pair is chosen so a band guessed from a location never matches: only hours the ad names count |
| Scam checklist | `/tools/job-scam-check` | Browser-only checklist of warning signs from the FTC and Canadian Anti-Fraud Centre advice (linked on the page) |
| Companies hiring | `/remote-jobs/at` | employers with ≥ 5 live remote jobs |
| Employer | `/remote-jobs/at/<employer-slug>` | one employer's live remote jobs |
| Job | `/jobs/<id>` | JobPosting JSON-LD, breadcrumbs, more jobs at the employer, related jobs, category/place links |
| Company / person / post | `/companies/<id>`, `/people/<id>`, `/posts/<id>` | Organization / ProfilePage / post JSON-LD + breadcrumbs |
| Trust, legal | `/trust`, `/privacy`, `/terms`, `/impressum` | `/status` is `noindex` |
| Guides | `/guides`, `/guides/<slug>` | evergreen guides (`lib/guides.ts`): finding a remote job, salary by role/seniority, location/time-zone/visa rules. Author = the site (Article JSON-LD, `Organization` author); every figure is read live from `landing-stats` |
| HTML site map | `/sitemap` | every category, location, role × skill, the first 12 places × every category, employers, guides; linked from every footer |

Hub and spoke: home and the footer → `/remote-jobs` → categories / locations / employers → combinations
→ jobs; job pages link back up (breadcrumb includes the job's main category) and sideways (same
employer, related jobs, category/place chips). Guides link into the hubs.

`/remote-jobs?q=<term>` where the term is exactly a keyword category (slug, name or query, e.g.
`?q=Python`) answers **308 → `/remote-jobs/<slug>`**, so a search never competes with its landing page.
Other searches stay `noindex,follow` with canonical `/remote-jobs`. No `hreflang`: the site is English only.

All landing pages share `app/remote-jobs/Landing.tsx`:

- **Intro text comes from real data only**: `GET /api/v1/jobs/landing-stats` (total live roles, new in
  the last 7 days, top 5 employers, published pay in the most common currency/period: p10, median
  and p90 of the midpoints, shown only with ≥ 5 samples). No numbers are invented.
- **At a glance** (page 1, `LandingInsights.tsx`): published pay by seniority (same currency/period,
  ≥ 5 listings per level), the 10 skills most often listed (linked to their category when one
  exists), employers with most openings (linked to their employer page), and new listings per week
  for the last four weeks. Sections without enough data are omitted. The API caches each
  `landing-stats` answer in Redis for 30 minutes (`SEO_CACHE_TTL`; keyword aggregates can take tens of seconds cold).
- **Thin pages**: a *known* count below `MIN_INDEXABLE_JOBS` (5) → `noindex,follow`, and the page is left
  out of the sitemap. When `landing-stats` times out, the job list's `X-Total-Count` is used; if both
  fail the page requests noindex until inventory is confirmed. Out-of-range or malformed `?page=` → 404.
- **Pagination**: real `<a href rel="prev/next">` links, 50 jobs a page; each page is self-canonical.
- **Breadcrumbs**: visible trail + `BreadcrumbList` JSON-LD; `ItemList` of the jobs on the page.
- **Related links**: sibling categories, the same role in other places, role × skill pairs, other employers.

### Job structured data (`lib/site.ts` `jobPostingJsonLd`)

`title`, `description`, `identifier`, `datePosted`, `validThrough` (posted + 90 days),
`hiringOrganization` (+ `sameAs` for companies with a page), `employmentType`, `directApply`
(true only for jobs posted on the platform), `baseSalary` only when amount, currency **and**
period are known, `skills`. Remote jobs: `jobLocationType: TELECOMMUTE` plus
`applicantLocationRequirements` **only** for countries the posting names (`inferCountries`); no
worldwide eligibility is invented. On-site jobs: `jobLocation` with `addressCountry` when unambiguous.
JobPosting is emitted only for sources that allow Google for Jobs (`lib/jobSources.ts`, mirrors
`apps/api/app/domains/jobs/source_policy.py`); other sources' job pages are `noindex,follow`.

### Status codes

- Unknown pages and unknown job ids: 404.
- Expired, removed, hidden or older than 120 days — **410 Gone** with live alternatives from
  `apps/web/src/proxy.ts` via `GET /api/v1/jobs/{id}/availability`. It fails open (normal page) if the
  API is slow.
- `www.` → apex and `http` → `https`: 301 at Cloudflare. Hash URLs (`/#jobdetail/<id>`) are app
  routes; crawlers never see them, since every public link is a real path.

### Landing and salary snapshot

Celery Beat schedules `jobs.refresh_landing_snapshot` every six hours. The worker groups remote
jobs by location per topic and applies the same location aliases as the pages. Role and skill
queries use the combined search terms. Counts are uncapped. Related links show the largest
categories first. Keep `apps/api/app/domains/jobs/seo_catalogue.json` in sync with the web
catalogue. The salary page tests compare all filters, roles and skills. The same run counts the visa page and
every working-hours pair (remote jobs only); those pages are in the landing sitemap and linked from
`/remote-jobs` only with at least 5 jobs.

`GET /api/v1/jobs/landing-snapshot` reads one Redis value in the SEO namespace with a 24-hour
expiry. No request rebuilds it. Before the first successful refresh or on a cache miss the API
returns 503. The landing sitemap keeps legacy hubs and omits unconfirmed combinations and
salary URLs. Salary pages show an unavailable message and request noindex. Check Beat, the jobs
worker queue, Redis and the response date if data goes missing. The existing Redis helper only
caches in staging and production. Web reads revalidate every 15 minutes.

Salary samples come from live remote listings posted in the previous 90 days at refresh time.
Each job contributes its midpoint or sole published amount. Invalid bounds and unsupported units
are excluded. Hour, month and year stay separate within each currency. Quartiles use inclusive
linear interpolation. Each group, experience level and employer needs 20 samples. The top five
eligible employers rank by median within their group. A role needs one qualifying group to be
indexed. The directory needs one qualifying role. Role pages include Occupation salary distributions
and breadcrumbs. Recent jobs can close between refreshes.

### Sitemaps and robots

- `robots.txt`: allow all in production only, with `Sitemap: https://remoteaiplatform.com/sitemap.xml`.
- `sitemap.xml` is an index: `sitemaps/static/0.xml` (home, index, legal, trust, companies hiring,
  guides, `/sitemap`) and `sitemaps/landing/0.xml` (new hubs with at least five jobs, legacy hubs unless known thin,
  combinations with at least five jobs, and salary pages with publishable data).
- `sitemaps/employers/<n>.xml` starts at zero. Each file holds up to 5,000 employers with at
  least five jobs, ordered by slug. The latest posting supplies `lastmod`. The index reads the
  count from `GET /api/v1/jobs/employer-sitemap?limit=0`. Shards use the same endpoint with
  `skip` and `limit`. Both read `job_employer_stats`, refreshed by `jobs.refresh_catalogue_stats`.
  Monitor refresh age and ensure the existing `JOB_EMPLOYER_STATS_MAX` covers eligible employers.
- Shards use ISR with 900 seconds between regenerations. A thrown error during regeneration
  preserves the previous copy. The first generation can fail if the API is unavailable.
- People, companies, groups, events and posts use chunks of 5,000. Jobs use 256 UUID buckets.
  The jobs sitemap covers every
  live, syndication-eligible job posted in the last `SITEMAP_JOB_MAX_AGE_DAYS` (30), seen within seven days and capped at the newest 50,000 distinct jobs (`SITEMAP_JOB_CAP`), with `lastmod` = the job's `updated_at`, which moves only when its content changes (a routine "still listed" refresh does not).

### Indexing notifications (`apps/api/app/services/search/indexing.py`)

After each import run:

- **Google Indexing API** (`GOOGLE_INDEXING_CREDENTIALS_B64`): `URL_UPDATED` for new jobs, then
  `URL_DELETED` for expired ones. It uses one shared daily budget (`GOOGLE_INDEXING_DAILY_QUOTA`, counted in Redis)
  and a per-run cap (`GOOGLE_INDEXING_PER_RUN`). New jobs are filtered to **indexable** ones (allowed source,
  inside the sitemap window) and sorted **newest posting first** (`JobRepository.indexable_newest_first`),
  so the budget goes to the freshest pages and none is spent on noindex pages. Deletions are sent only
  for syndicated sources.
- **IndexNow** (Bing, Yandex, Seznam, Naver): every new and removed URL; the key is served at `/indexnow.txt`.
- **Catch-up sweep** (`seo.indexing_sweep`, Beat every 4 h at :25, `SEO_INDEXING_SWEEP_ENABLED`): indexable
  jobs posted in the last 48 h that no run has announced (per-run cap or quota hit) go to Google, newest
  first, within the same daily budget. Google-accepted URLs are remembered for 7 days in a Redis sorted
  set (`indexing:google:announced`); without Redis the sweep sends nothing.

Production only (`APP_ENV=production`); failures are logged and never break an import.

## Google Search Console

The domain property `remoteaiplatform.com` is verified and `https://remoteaiplatform.com/sitemap.xml`
is submitted. The Indexing API service account must be an **Owner** of the property.

The staff console shows a Search Console summary (`search_console_report`: sitemaps, clicks,
impressions, average position, top queries/pages).

### Weekly Slack summary

`ops.seo_weekly_report` (Beat, Mondays 07:30 UTC) posts last week's clicks and impressions (with the
change against the week before), average position, top 5 queries, top 3 pages and sitemap
submitted URLs and errors to `#seo` (`SLACK_CHANNEL_SEO`), or `#signups` when that is empty. Off until
`SEO_WEEKLY_REPORT_ENABLED=true` (Infisical). Google retired the per-sitemap "indexed" count (it reads 0 for
most sites), so neither the report nor the console shows it: the indexed figure is in Search Console →
Pages. Search Console data lags about 3 days, so the window ends 3
days ago. A failed call posts one warning a week.

**Granting access** (owner, once): it reuses `GOOGLE_INDEXING_CREDENTIALS_B64` with the read-only
`webmasters.readonly` scope. In Search Console → Settings → Users and permissions, the service account's
`client_email` must be a user of the `remoteaiplatform.com` domain property (Owner is already required
for the Indexing API; "Full" or "Restricted" is enough for reading). In Google Cloud, enable the
**Google Search Console API** for the service account's project. Then set
`SEO_WEEKLY_REPORT_ENABLED=true` and, optionally, create `#seo`, invite the bot and set `SLACK_CHANNEL_SEO`.

## Speed and caching

Measured with Lighthouse 12 (mobile, simulated throttling). The biggest problem was TTFB: keyword
landing pages waited up to 45 s for `landing-stats`.

- **Edge HTML caching, signed-out only** (F064, Jan 2027; was switched off in Nov 2026 because cached
  pages kept pointing at `_next/static` chunks that the next deploy deleted). Earlier releases' chunks
  now stay on the `next_static` volume and Caddy sends `public, s-maxage=300, stale-while-revalidate`
  only for cookie-less, token-less 200 HTML answers on public paths; see
  [cloudflare-cache.md](cloudflare-cache.md) for the rule and the Cloudflare setting.
- **What keeps pages fast instead**: public pages are dynamic but not `force-dynamic` (that disables the
  fetch cache), so every API read uses Next's fetch cache (`next.revalidate`, minutes to hours); the API
  caches SEO aggregates in Redis; hub pages issue bounded, count-only requests. Sitemap shards are ISR.
  Sitemaps still send `s-maxage=3600` (XML only, no chunk references).
- **Client JS**: public pages render the auth provider from the root layout; it now loads the Supabase
  client and axios only on sign-out, cutting gzipped JS on every public page from ~257 KB to ~176 KB.

## Weekly checks (about 15 minutes)

1. **Sitemaps** (Indexing → Sitemaps): `sitemap.xml` status "Success", read in the last few days;
   the submitted count is in line with the site (indexed counts are on the Pages report, not here). Fetch `https://remoteaiplatform.com/sitemap.xml` and confirm
   `sitemaps/landing/0.xml` and the jobs chunks answer 200.
2. **Pages** (Indexing → Pages): look at the "Why pages aren't indexed" reasons. Expect "Excluded by
   noindex" (thin landing pages, restricted sources, search results) and "Not found (404)/410" for
   removed jobs. Investigate any rise in "Server error (5xx)", "Soft 404", "Duplicate without
   user-selected canonical" or "Crawled – currently not indexed" on landing pages.
3. **Job postings** (Enhancements → Job postings): errors must be 0. Warnings for missing
   `baseSalary` or `applicantLocationRequirements` are expected where the source doesn't publish them;
   we do not fill them with guesses.
4. **Breadcrumbs / Sitelinks search box**: no errors.
5. **Core Web Vitals** (Experience): no "Poor" URL groups on mobile. Run Lighthouse on `/remote-jobs/python`
   and a job page after big UI changes.
6. **Performance**: compare clicks, impressions and average position with the previous 28 days; note
   new top queries/pages. If a landing type gets impressions but few clicks, improve its title/intro
   from real data. Don't add keyword lists.
7. **Indexing API**: in the API logs, `Search engines notified:` lines appear after imports; Google quota
   errors (429) mean the daily budget was reached (the sitemap still covers everything).
8. **URL Inspection** on one new job page: "URL is on Google" or "Discovered", with JobPosting detected.
9. **Landing pages are indexable**: `curl -s https://remoteaiplatform.com/remote-jobs/python | grep -o
   '<meta name="robots"[^>]*>'` prints nothing, and the title has a real count. Titles and descriptions that carry a month
   ("Remote Python jobs (240) · Jan 2027") use the current UTC month when the page renders or revalidates
   (`titleMonth` in `apps/web/src/lib/seoContent.ts`; hub pages revalidate hourly), never the newest job's date. Fetch
   `sitemaps/landing/0.xml` and compare eligible paths with the snapshot. Check the first and last employer shards.
10. **Speed**: a repeated landing-page request answers in well under a second (`curl -s -o /dev/null -w
    '%{time_total}'`); HTML stays `cf-cache-status: DYNAMIC` by design.

### Slack-ready weekly checklist (paste into #seo)

```text
SEO weekly check – <date>
[ ] Weekly Search Console summary arrived (clicks/impressions vs last week)
[ ] Sitemaps: Success, read in last few days, landing sitemap answers
[ ] Pages report: no rise in 5xx / soft 404 / duplicate canonical
[ ] Job postings enhancement: 0 errors
[ ] Core Web Vitals: no Poor URL groups on mobile
[ ] /remote-jobs/python not noindex, title count > 0
[ ] Landing page answers in < 1 s on a repeat request
[ ] One new job page inspected: on Google / JobPosting detected
```

### Google for Jobs eligibility (per job page)

JobPosting JSON-LD is emitted only when all hold: the source allows syndication (`lib/jobSources.ts` ↔
`source_policy.py`), the job is live (not expired), and the page is indexable. Required fields (`title`,
`description`, `datePosted`, `hiringOrganization.name`, and `jobLocation` or `jobLocationType:
TELECOMMUTE`) are always present; `validThrough`, `employmentType`, `baseSalary` and
`applicantLocationRequirements` only when the listing states them. `src/lib/structuredData.test.ts`
validates every JSON-LD type the site emits (JobPosting, BreadcrumbList, Article, Organization, WebSite).
Expired jobs drop the JSON-LD at once, answer 410 immediately, and are sent to Google as `URL_DELETED`.

## Changing things safely

- New landing type: add a spec in `app/remote-jobs/specs.ts`, a route, and a candidate in
  `landingCandidates` (so the sitemap picks it up). Keep the intro data-driven and the thin-page rule.
- New job source: classify it in both `source_policy.py` and `lib/jobSources.ts`.
- New guide: add it to `GUIDES` in `lib/guides.ts` and a body in `app/guides/[slug]/page.tsx`; use only
  live aggregates for figures and keep the author the site.
- Tests: `apps/web/src/lib/landing.test.ts`, `jobPostingJsonLd.test.ts`, `sitemaps.test.ts`,
  `structuredData.test.ts`, `seoRank.test.ts`,
  `apps/api/tests/test_seo_landing.py`, `test_search_indexing.py`, `test_sitemap_entries.py`, `test_seo_rank.py`,
  `tests/e2e/tests/seo-ssr.spec.ts`.

### Public hub FAQs and location aliases

Home and the broad hubs link to role/place pages with at least five known live jobs,
ordered by count. If all aggregates fail, uncounted navigation links remain; they must
not be described as a ranking. FAQs omit salary and employer claims without enough
data, and FAQPage JSON-LD mirrors the visible answers. Aggregate counts may be cached;
these are listing counts, not a promise of unique vacancies or hiring eligibility.

The jobs list and landing-stats accept the same `location` filter (maximum 120
characters). Up to five pipe-separated substrings match any spelling, ignoring case;
empty alternatives and SQL wildcard characters are stripped. This is free-text
matching, not country eligibility verification. Job-page place links use the same
aliases. Preserve these semantics when integrating jobs repository/router performance
changes, including list totals, expiration/deletion filtering and aggregate cache keys.
Public job lists reserve three of 30 slots for featured placements. The HTML site map links through skills, locations and employers in groups of 100.
