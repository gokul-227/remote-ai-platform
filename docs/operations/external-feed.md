# External feed ("From around the web") and the home stream

The home feed (`GET /api/v1/social/stream`, also `/social/stream/public` for visitors) is one
infinite-scroll stream that never comes back empty:

1. posts by the member and their connections (last 30 days)
2. other members' public posts (last 30 days)
3. external posts tagged with a topic the member follows (`PUT /social/topics`; falls back to profile skills)
4. trending external posts (`rank_at` = published time + a popularity boost of at most 36 h)
5. job cards, then the stream ends

A "jobs for you" card is blended in after every 8 items, and members get a "people you may know" card on
the first page. With no content at all, the first page carries a welcome card. Code:
`apps/api/app/domains/social/stream.py`.

## Ingestion

External posts come only from the Celery worker, scheduled from `job_sources` rows named `NEWS_*`
(pause, cron and permission in the console under Background, like job imports). Never from GitHub Actions.

| Source | What | Default cron | Per run |
| --- | --- | --- | --- |
| `NEWS_HN` | Hacker News official API: new stories + score refresh of the front page | hourly | 400 items |
| `NEWS_DEVTO` | DEV Community `/api/articles/latest` | every 2 h | 2000 items |
| `NEWS_FEEDS` | every feed in `news_feeds` that is due (adaptive 30 min to 12 h, ETag/If-Modified-Since) | every 10 min | 80 feeds |
| `NEWS_MASTODON` | hashtag timelines on mastodon.social, fosstodon.org, hachyderm.io | every 2 h | 150 requests |
| `NEWS_DISCOVERY` | finds RSS/Atom feeds on websites of companies with active jobs | daily | 150 sites |

The curated seed list is `apps/api/app/domains/social/data/news_feeds.json` (engineering and company
blogs, languages, AI, arXiv, tech news, security, remote work, careers, podcasts; plus the Mastodon
instances and hashtags). New seed entries are added to `news_feeds` on the next `NEWS_FEEDS` run;
removing an entry does not delete the row (disable it in the console). Feeds failing 15 times in a row,
or disallowed by robots.txt, are disabled automatically.

Rules every source follows: robots.txt (RFC 9309, wildcards included) for every host, at least 1 s
between requests to one host, dedupe by canonical URL across all sources, and per item only a title, an
excerpt of at most 280 characters, the author name the source publishes, the original link, tags, a
popularity score and an image URL only where the source itself provides one (https only; never
downloaded, the browser lazy-loads it with no referrer). Mastodon posts from bots, sensitive posts and
accounts that opted out of discovery or search indexing are skipped.

Not used: Reddit (Data API terms need registration and OAuth and do not allow keyless commercial reuse),
GitHub release feeds (github.com robots.txt disallows `*.atom`), and feeds whose robots.txt disallows us
(Lobsters, The Register, HBR, Changelog podcasts and a few others).

## Retention

External posts are deleted 30 days after publication by the nightly `news.purge_expired` task (03:40 UTC);
older items are never stored and never shown. Member posts are never deleted automatically.

## Moderation

- Members report external posts (`POST /social/external/{id}/report`); three reports hide an item until
  staff review it.
- Staff: `/admin/feed/items` (filter `reported`, `hidden`), `.../hide`, `.../unhide`, `/admin/feed/blocks`
  (blocking a domain purges its stored posts and disables its feeds), `/admin/feed/feeds`,
  `/admin/feed/stats`. Area `feed`: `ops_admin` and `moderator`.
- Slack: `/rap feed hide|unhide|reported|block|stats` (see [slack.md](slack.md)).

## Volume

`apps/api/scripts/measure_news_volume.py` fetches every source once (read-only, no database) and
estimates 30-day volume. Measured 2026-11-23:

| Source | Estimate for 30 days |
| --- | --- |
| Hacker News | ~47,000 (measured: 500 new stories per 7.6 h) |
| DEV Community | ~150,000 to 195,000 (measured: 1,000 articles per 3.7 h on a weekday) |
| arXiv (15 categories) | ~25,000 after cross-list dedup (about 1,100 new papers per announcement day; the per-feed extrapolation says 82,000 but counts cross-lists and weekends) |
| Other 243 feeds | ~16,000 |
| Mastodon | unverified; the sample extrapolation (146,000) overcounts, as the same posts federate to all three instances |

Excluding Mastodon that is about 240,000 posts available within 30 days; without DEV it is about 90,000.
Storage is about 1 KB per row plus indexes, so a full 30-day window is a few hundred MB in PostgreSQL;
lower `max_per_run` on `NEWS_DEVTO` if that is too much.

## Display names

Accounts created without a name used to show as "Member". Migration `081_feed_v2` fills empty or
"Member" names from the email local part (`jane.doe@...` -> "Jane Doe"); sign-in fills them the same way
(or from the WorkOS profile), and the nightly `auth.backfill_display_names` task replaces derived names
with the WorkOS first/last name where WorkOS has one. Names a person typed are never changed.
