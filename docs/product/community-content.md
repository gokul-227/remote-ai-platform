# Community content: external reading and connection cold start

Decided and built November 2026. Code: `apps/api/app/domains/social/news.py` (external reading) and
`apps/api/app/domains/network/router.py` (suggestions and invite links).

## The question

The Feed (member posts) and Connections are empty on a new platform. Can they be filled from outside
sources for free, the way jobs are imported?

**Answer.** Posts and connections cannot be imported honestly: a post is something a member wrote, and a
connection is something two members agreed to. Importing either would mean fake authors or other people's
contact graphs. Instead:

1. **Feed:** a separate, clearly labelled **"From around the web"** tab with attributed links (title, short
   excerpt, link) from public sources whose terms allow it. Nothing there poses as a member post.
2. **Connections:** an honest cold start: "People you may know" from on-platform signals only, a personal
   invite link, and empty states that point to communities, companies and the member's profile.

## Rules

- No fake users, no posts attributed to people, no fake or imported connections.
- No scraping of LinkedIn, Facebook, X, Reddit or any site whose terms forbid it. Nothing from GitHub
  (owner decision: no GitHub for content or jobs).
- No contact-book uploads outside the opt-in, flag-gated Google flow
  ([google-contacts.md](../operations/google-contacts.md)). No storage of authors' names: attribution is
  to the source and the original link.
- Every external item is labelled "External", names its source and links to the original. Items are
  removable (per item by staff; per source by withdrawing permission, which purges them). They are never
  indexed (`X-Robots-Tag: noindex, nofollow`) and appear on no SEO page.

## Sources assessed (November 2026; re-check terms before enabling a source)

| Source                                     | Terms summary                                              | We store                                                                  | Decision                                                                    |
| ------------------------------------------ | ---------------------------------------------------------- | ------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| DEV Community (Forem) API, `tag=remote`    | Public read API; `description` is the author's own summary | title, description (280 chars), canonical URL, discussion URL, tags, date | Enabled by default; 4 fetches a day, 30 items                               |
| Hacker News Search (Algolia)               | Public; titles and links only, `story_text` not copied     | title, story URL, discussion URL, date                                    | Enabled by default; 4 fetches a day                                         |
| Public RSS/Atom feeds (first: GitLab blog) | Copyright stays with the publisher; terms differ           | title, summary (280 chars), link, categories, date                        | Registered **paused**; staff confirm each feed's terms in the console first |
| Stack Exchange API                         | CC BY-SA 4.0; attribution must name the author             | —                                                                         | Deferred: attribution needs author names                                    |
| Reddit                                     | Data API terms restrict commercial redistribution          | —                                                                         | Rejected                                                                    |
| LinkedIn, X, Facebook                      | Terms forbid scraping and redistribution                   | —                                                                         | Rejected (owner rule)                                                       |
| GitHub trending/discussions                | —                                                          | —                                                                         | Rejected (owner rule)                                                       |
| Medium and newsletters                     | Per-publication terms; feeds carry full text               | —                                                                         | Not added; can be added as paused feeds                                     |

## External reading

- Table `news_items` (migration `072_news_and_invites`): source, url, unique `url_hash` (sha256 of the
  canonical URL), discussion_url, title, excerpt, tags, published_at, fetched_at.
- Canonicalisation: http(s) only, lower-case host, fragment and tracking parameters (`utm_*`, `fbclid`,
  `gclid`, `ref`) and trailing slash removed, so the same article from two sources is stored once.
- Safety: robots.txt is checked before every fetch (5xx or unreachable means don't fetch). Feeds are parsed
  with lxml with entity resolution, DTD loading and network access disabled (XXE test). Bodies are capped
  at 2 MB, 50 items per run.
- Scheduling: each source is a `job_sources` row named `NEWS_*`, run on the Celery worker by
  `news.import_source`. Staff pause it, change its cron, run it now or confirm/withdraw permission in
  _Background processing → Sources_ ([job imports runbook](../operations/job-imports.md)).
- Retention: each import prunes items fetched more than 30 days ago.
- API: `GET /api/v1/social/external` (public, paginated) returns only items from enabled, permission-
  confirmed sources, with `{source: {label, homepage}}` and `external: true`. Staff remove one item with
  `DELETE /api/v1/social/external/{id}`.
- UI: the Feed has "Member posts" and "From around the web" tabs. External items carry an "External" tag,
  the source name, "Read on <source>" and an optional "Discussion" link, all through `safeHref` with
  `rel="noopener noreferrer nofollow"`; no reactions or comments.

## Connections cold start

- `GET /connections/suggestions` ("People you may know") uses: same organisation; shared **public**
  groups; two or more shared skills on **public** profiles; applications to the same role (this only
  re-orders people who already qualify and is never shown as a reason). Excluded: yourself, any existing
  connection row in any status, blocks either way, inactive accounts, staff and hidden profiles. No email
  addresses are returned.
- Personal invite links: `POST /invites` returns the token once and stores only its sha256. Links last
  30 days with 25 uses; 5 new links per member per day (429 after); listable and revocable.
  `GET /invites/resolve/{token}` is public and shows the inviter's name and headline;
  `POST /invites/accept/{token}` creates a **pending** request the inviter still approves. Blocks are
  respected; using your own link is refused.
- "Email" invites open the member's own mail app (`mailto:`); this path never collects third-party
  addresses.
- `member_invites` is in the data export by `inviter_id`, without the token hash.

## Operating it

1. To add a feed, append a `NewsSource(kind="feed", permission_default=False)` in `news.py`. After reading
   the publisher's terms, a staff member sets `permission_confirmed=true` with a reason (audited).
2. If a publisher objects, set `permission_confirmed=false`; its items are purged at once.

Follow-ups: Stack Exchange (author attribution); following companies (there is no follow model yet).

## Groups and events

Use **Groups** to search the directory or view groups you joined. Open a group
(`#group/<id>`) to read **Discussion**, browse **Members** or check **About**.
Members can post. Owners and admins have a **Manage** tab. Private groups can require approval.

In **Events**, open a title to see the full event (`#events/<id>`). Times use your device time zone.
Select **Going** or **Interested**. Select the same option again to clear it.
Attendance is shown as counts. The event API does not include guest names. Related events come
from upcoming events visible to you with the same host or group.

## Public previews

Public groups and uncancelled public events have share pages at
`/groups/{id}` and `/events/{id}`. Public profiles, companies, jobs,
groups and events have image previews at `/og/{kind}/{id}`. The server
renders text and original vector shapes. It never requests user-hosted images.
The preview API and community sitemaps share visibility filters. Private
groups retain the original app handoff. External sites may cache a preview
after a visibility change.

Signed-out visitors who open **Groups** or **Events** see what the community offers, the largest
public groups and the next public events, read from `GET /api/v1/public/community` (public groups
and upcoming public events only, the same visibility filters as the sitemaps, cached for five
minutes). Joining, posting and RSVP still need a free account.
