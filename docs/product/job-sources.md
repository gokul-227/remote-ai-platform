# Job sources: coverage, cadence and capacity

Imported jobs come only from legal, free (or free-key) sources, are kept only
while they were **posted in the last 180 days** (`JOB_RETENTION_DAYS`), and always
link to the original posting. No GitHub-hosted job lists are used; GitHub
Actions only deploys. Everything is operated from the staff console
(`/admin/background/sources`): enable/disable, cron cadence, per-run cap,
rate limit, permission, company boards and board validation.

## Sources

| Source (`job_sources.name`) | Kind | Key / setting | Default cron (UTC) | Incremental | Notes |
|---|---|---|---|---|---|
| GREENHOUSE, LEVER, ASHBY, WORKABLE | ATS company boards | none | `7/27/47 * * * *` (new rows), existing rows keep theirs | board rotation checkpoint | bundled lists in `aggregators/boards/*.txt` |
| SMARTRECRUITERS | ATS | none | 3-hourly | rotation | `api.smartrecruiters.com/robots.txt` disallows all agents but LinkedInBot, so the robots check keeps it off |
| RECRUITEE, PERSONIO, TEAMTAILOR, BAMBOOHR, BREEZY, RIPPLING | ATS (new) | none | 3-hourly | rotation | per-company subdomains, robots.txt checked per company |
| WORKDAY | ATS (new) | `WORKDAY_SITES` (+ list) | `30 4 * * *` | rotation | **starts paused** (`permission_confirmed=false`): no published third-party terms |
| BUNDESAGENTUR | Germany, Bundesagentur für Arbeit Jobsuche | `BUNDESAGENTUR_API_KEY` (public client id, defaulted) | `40 */2 * * *` | checkpointed full sweep in facet partitions | a query reaches 10,000 results; the ~780k catalogue is split by occupational field, working time, contract, temp agency |
| JOBTECH | Sweden, Arbetsförmedlingen open data (CC0) | none | `25 * * * *` | full sweep in publication-date windows each run | offset ≤ 2000 per query, so busy windows are halved |
| NAV | Norway, arbeidsplassen.no feed | `NAV_FEED_TOKEN` optional (public token endpoint otherwise) | `10 * * * *` | feed page id | walks the whole feed from its first page, then forward; restarts every `NAV_REWALK_DAYS` (7); INACTIVE entries expire ads |
| FRANCETRAVAIL | France Travail Offres d'emploi v2 | `FRANCE_TRAVAIL_CLIENT_ID`, `FRANCE_TRAVAIL_CLIENT_SECRET` | `50 */3 * * *` | `minCreationDate` | free partner account |
| ADZUNA | 19 countries (`ADZUNA_COUNTRIES`) | `ADZUNA_APP_ID`, `ADZUNA_APP_KEY`, `ADZUNA_LICENSE_CONFIRMED=true` | `5 */6 * * *` | `max_days_old` | needs a commercial licence for production |
| JOOBLE | aggregator | `JOOBLE_API_KEY` | `0 6 * * *` | — | small lifetime request budget per key |
| CAREERJET | aggregator, 10 locales | `CAREERJET_API_KEY` (affiliate) | `35 */6 * * *` | date-sorted pages | keep Careerjet tracking URL as the apply link |
| USAJOBS | US federal | `USAJOBS_AUTH_KEY` + `USAJOBS_USER_AGENT` (key email) | `15 */6 * * *` | — | every open announcement (500 per page) |
| GETONBOARD | Latin America tech board API | none | `45 */6 * * *` | newest-first pages | |
| LEVER_EU | ATS: Lever's EU region (`api.eu.lever.co`, same public postings API) | none | 3-hourly | rotation | EU-hosted Lever boards answer 404 on `api.lever.co`; list `boards/lever_eu.txt` |
| GEM | ATS: Gem Job Board API (`api.gem.com/job_board/v0/<board>/job_posts/`, offered by Gem for custom career pages) | none | 3-hourly | rotation | `location_type` (remote/hybrid/in office) is the employer's own field; list `boards/gem.txt` |
| TAIWANJOBS | Taiwan, Taiwan Jobs (Ministry of Labor) open data, data.gov.tw 44062, Open Government Data License v1 | `TAIWANJOBS_ENABLED` (on), `TAIWANJOBS_MAX_REQUESTS_PER_RUN` (100), `TAIWANJOBS_MAX_JOBS_PER_RUN` (5,000) | `5 */3 * * *` | queue of 3-digit postcodes | 1,000 vacancies per query, so one postcode per request (368, list from Chunghwa Post open data); no posting date, the update date is used |
| UPCR | Czech Republic, Úřad práce ČR vacancies (MPSV open data, free reuse) | `UPCR_ENABLED` (on), `UPCR_MAX_JOBS_PER_RUN` (5,000) | `20 */2 * * *` | position in the daily file (same ETag); 304 when unchanged | ~37k vacancies (Jan 2027), streamed gzip JSON; contact people are never stored; remote only when the text says fully remote |
| REMOTE_RSS | NoDesk, Real Work From Anywhere, Remote First Jobs RSS (`REMOTE_RSS_FEEDS`) | none | `55 */4 * * *` | — | **starts paused** until each board's terms are confirmed |
| REMOTIVE, REMOTEOK, ARBEITNOW, JOBICY, HIMALAYAS, WEWORKREMOTELY, THEMUSE, HACKERNEWS, WORKINGNOMADS | remote boards (existing) | as before | as before | — | unchanged |

Considered and **not** added: JazzHR (public XML export retired, HTTP 410),
Landing.jobs (robots.txt disallows `/api/`), Authentic Jobs (robots.txt
disallows `/feed/`), Jobspresso (robots.txt disallows the query URL its job
feed needs), Job Bank Canada open data (monthly UTF-16 CSV with no employer
name and no posting URL, so a listing could not link to the job), EURES (no
public API without a partner agreement), Switzerland's job-room.ch (robots.txt:
"Do not crawl Job Adverts"), the Netherlands' UWV/werk.nl (no public jobs API), Finland's
Työmarkkinatori (robots.txt disallows `/api/`), Pinpoint career sites (each
company subdomain's robots.txt disallows everything), Latvia's NVA open data
(CC0, but ~800 public-sector vacancies with no employer name), the DevITjobs
boards' XML feeds (no terms found that allow reuse).

## Coverage by region and language (from the code, Jan 2027)

Worked out from the adapters, not measured in production. "Remote" says how
the remote flag is proven: a structured field of the posting, or the
posting's own wording.

| Region | Sources | Languages of postings | Remote proven by |
|---|---|---|---|
| Global, remote-first | HIMALAYAS, REMOTIVE, REMOTEOK, JOBICY, WEWORKREMOTELY, HACKERNEWS (REMOTE_RSS, WORKINGNOMADS off) | English | the board itself is remote-only, or wording |
| Global, employer boards | GREENHOUSE, LEVER, LEVER_EU, ASHBY, GEM, WORKABLE, RECRUITEE, PERSONIO, TEAMTAILOR, BAMBOOHR, BREEZY, RIPPLING (WORKDAY paused, SMARTRECRUITERS blocked by robots.txt) | mostly English; German (Personio), Dutch (Recruitee), Nordic (Teamtailor) | structured field (Lever/Ashby `workplaceType`, Gem `location_type`, Workable `telecommuting`, Teamtailor `remoteStatus`, Recruitee/Breezy/BambooHR flags) else "remote" in location/title |
| United States | USAJOBS (key), THEMUSE, ATS boards | English | wording |
| Germany | BUNDESAGENTUR, ARBEITNOW, PERSONIO | German, English | wording (Bundesagentur's home-office flag only rules remote out) |
| Sweden | JOBTECH (CC0) | Swedish | structured `workplace_model` |
| Norway | NAV | Norwegian | wording |
| France | FRANCETRAVAIL (free key, not set) | French | — until a key exists |
| Czech Republic | UPCR (new) | Czech | wording ("100% home office") |
| Taiwan | TAIWANJOBS (new) | Chinese (Traditional) | wording ("完全遠距") |
| Latin America | GETONBOARD | Spanish, Portuguese, English | structured `remote_modality` |
| Many countries, keyed | ADZUNA (licence), JOOBLE, CAREERJET (keys) | local | wording |

**Gaps.** Before this change, one remote board (HIMALAYAS) supplied most remote
jobs; employer boards are the way to depend less on it, because every board
found there brings the employer's jobs straight from the source. Regions still
without a public source we may use: the United Kingdom and Ireland (no open
public-service API), Spain, Italy, Portugal, Poland, Belgium and the Netherlands
(no open API, or one that needs a partner agreement), Denmark and Finland
(Finland's robots.txt forbids its API), Canada (Job Bank open data lacks
employer and link), Australia and New Zealand, India, Japan and Korea (Korea's
WorkNet API needs a free key we do not have), Africa and the Middle East.
Languages missing: Spanish and Portuguese outside Get on Board, Italian,
Polish, Dutch (beyond Recruitee boards), Japanese, Korean.

## Company boards

* Bundled lists: `apps/api/app/domains/jobs/aggregators/boards/<ats>.txt`, one
  token per line, built from employer career links in the public Hacker News
  "Who is hiring?" threads (Algolia HN API, 2016–2026) plus the lists that were
  in settings, then checked once (one polite GET per board, robots.txt
  respected) when the list was built. On 2027-01-01, 175 more boards were
  added (Greenhouse 59, Ashby 51, Lever 40, Recruitee 17, Gem 6, Lever EU 2;
  ~12,000 jobs, ~4,200 of them remote) out of ~11,000 candidates: links in
  HN "Who is hiring?" comments since June 2025 and board names guessed from
  employer names in the public remote feeds we import. A board was kept only
  when its public API answered and at least one posting was remote by its own
  field or wording. Of 209 Workable candidates, about half could be checked
  before Workable answered 429 even at one request per 20 seconds; 3 were
  kept (SAP Fioneer, Intetics, Weekday AI). Workable boards grow mainly
  through links found in imported jobs (`board_discovery.py`). Extra tokens can be added with the
  matching setting (`GREENHOUSE_BOARDS`, `RECRUITEE_COMPANIES`, …).
* The lists are loaded into `job_source_boards` (migration 075) when staff open
  the sources page. Imports fetch enabled boards whose status is not
  `not_found` or `robots_blocked`.
* **Validation** is staff-run only ("Validate boards" in the console →
  `jobs.validate_boards` task, or `python -m app.domains.jobs.board_validation
  GREENHOUSE 200`). It checks unchecked boards first, one at a time, pausing
  `60 / rate_limit_per_minute` seconds between boards, and records
  `ok / empty / not_found / robots_blocked / error` and the job count. It never
  runs during an import.
* Long lists rotate: each run takes up to `ATS_BOARDS_PER_RUN` (6,000) boards
  from the offset stored in the import checkpoint and stops starting boards when
  `JOB_IMPORT_FETCH_BUDGET_SECONDS` (1,500 s) is spent; the offset moves only
  past the boards it reached. A board answering 404/410 in
  `JOB_BOARD_DEAD_AFTER_404S` (3) runs in a row is marked `not_found`.
* **Discovery** (`jobs.discover_boards`, every 6 h at :50, see
  `docs/operations/job-imports.md`) adds boards found in outbound links of
  imported postings and optional public lists (`JOB_BOARD_SEED_URLS`), after one
  validating request each (`job_board_candidates`, migration 077).

## Politeness

* User agent `JOB_SOURCE_USER_AGENT`; robots.txt read per host and cached for
  24 h (`JOB_SOURCE_RESPECT_ROBOTS`): 4xx = no rules, 5xx/unreachable = treat as
  disallowed. A source whose every board is disallowed reports DISABLED.
* `ATS_BOARD_CONCURRENCY` (4) requests at once per source, and at most one
  request per `JOB_SOURCE_REQUEST_DELAY_SECONDS` (0.25 s) per ATS (all company
  subdomains of one ATS share the limit); a robots.txt `Crawl-delay` (Lever's
  API asks for 1 s) wins when larger. Discovery validation uses 1 s per ATS.
* Workable answers 429 at one request a second, so its boards are read one per
  `WORKABLE_REQUEST_INTERVAL_SECONDS` (5 s); ~200 boards take ~17 minutes.
* Government APIs are read sequentially, page by page, within each run's time budget.

## Retention and listings

* Imported jobs posted more than 180 days ago are excluded from listings and
  search at once (repository filter) and deleted by the nightly
  `jobs.maintain_catalogue` task (hidden instead when someone applied/saved).
* Sitemaps list only jobs posted within `SITEMAP_JOB_MAX_AGE_DAYS` (30), seen within seven days and capped at the newest 50,000 distinct jobs (`SITEMAP_JOB_CAP`) and
  never sources blocked from syndication.
* Jobs older than the window are dropped before storage, so back-fills do not
  churn the database.

## Throughput and capacity (one VM: 2 processors, 12 GB RAM, ~180 GB disk)

* Worker: `--concurrency 4` on `default,imports` (2 CPUs / 2 GB limit); imports
  are I/O bound. PostgreSQL bulk upsert writes 500 jobs per statement.
* `DATABASE_SIZE_BUDGET_MB` is set to 60000 for the VM in
  `docker-compose.prod.yml` (the 420 MB default was for the free hosted
  database and would trim the catalogue to ~100k jobs).
* Row size with descriptions capped at 5,000 characters plus indexes is
  ~4–6 KB, so 1M jobs ≈ 5–6 GB and 3M ≈ 15–18 GB.

### Reachable volume (180-day window)

Measured with single polite requests on 2026-11-16 unless marked estimate.

| Group | Active jobs reachable | Basis |
|---|---|---|
| Bundesagentur (keyless) | ~780k listed (measured: 777,016); after the 90-day posting filter an estimated 450k–650k | full partitioned sweep, ~7.8k requests of 100 at ~1.2 s, i.e. ~2–3 runs per sweep |
| JobTech (keyless) | 42k (measured: 42,253) | whole catalogue every run, ~450 requests |
| NAV (keyless) | 27k (measured on arbeidsplassen.no: 27,073) | full feed walk, 1,000 entries per page at ~0.13 s |
| ATS boards, bundled lists (~1.5k boards) | 40k–70k (estimate) | current live: Greenhouse 23k, Ashby 8.7k, Lever 3.5k |
| ATS boards, discovered | grows with discovery; ~30 jobs per board on average (estimate) | |
| Remote boards (existing) | ~30k (current live: Himalayas 18k, Arbeitnow 5.8k, Jobicy 2k, others) | |
| **Keyless total** | **~0.6M–0.85M** (estimate) | |
| France Travail (free key) | +500k–900k (estimate) | API limits one query to 3,150 results; partitioning needed once a key exists |
| Adzuna, Careerjet, Jooble, USAJobs (keys/licence) | +100k–300k (estimate) | page caps per run |

The database budget (60 GB) and worker settings leave headroom for ~3M jobs.
