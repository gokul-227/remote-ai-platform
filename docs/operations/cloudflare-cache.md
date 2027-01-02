# Cloudflare edge cache for public pages (F064)

Signed-out public pages are the same HTML for every visitor (the web host sets no cookies;
sessions live in the browser's storage), so Cloudflare may keep a copy for a few minutes
instead of asking the VM on every visit. What may be cached is decided by the origin headers;
Cloudflare only has to respect them.

## What the origin sends

Caddy's `(edge_cache)` snippet (`infra/docker/Caddyfile`) replaces Next's
`private, no-store` with

    Cache-Control: public, max-age=0, s-maxage=300, stale-while-revalidate=60
    Vary: Cookie, Authorization   (added to Next's own Vary)

The short `stale-while-revalidate` is deliberate: with a day, the first visitor after a quiet hour saw the
page from before the last release. Now a release reaches everyone within six minutes.

only when all of these hold:

- the request is GET or HEAD and carries **no** `Cookie`, **no** `Authorization` and no `RSC`
  header (so any signed-in or app request keeps `private, no-store`);
- the path is not a member, staff or app path (`/api`, `/_next`, `/auth`, `/admin`, `/invite`,
  `/contacts`, `/settings`, `/messages`, `/payments`, `/contracts`, `/projects`,
  `/notifications`, `/search`, ... see the snippet);
- the answer is a `200` with `Content-Type: text/html`, or the `304` of a page Next built in advance
  (it says `s-maxage=31536000`; passed on, the edge would keep an old page for a year). Errors, redirects, JSON, RSC data and
  410 pages for closed jobs keep their own headers.

Browsers always revalidate (`max-age=0`); only the edge keeps the copy (`s-maxage`, 5 minutes),
and it may serve it for up to a day while it refetches in the background.
Sitemaps already send `public, max-age=900, s-maxage=3600, stale-while-revalidate=86400`
from Next (`apps/web/src/lib/sitemaps.ts`). The API host is unchanged: its public reads stay
`private, no-store` (they answer differently for members).

Checks: `tools/tests/test_edge_cache.py` pins the guards; `ops/deploy/edge-cache-check.sh` runs
the snippet in a stock Caddy container and proves that a request with a session cookie, any
cookie or a bearer token, a member path, a server error or JSON is never marked public.

## Chunks after a deploy

The reason edge HTML caching was switched off in November 2026: a cached page referenced
`/_next/static` chunks that the next release no longer had, so it rendered blank. Now every web
container copies its chunks to the `next_static` volume when it starts (chunks no release wrote
for 30 days are removed) and Caddy's `(kept_chunks)` snippet serves any chunk found there,
before asking Next. A page cached before a deploy therefore keeps working after it; no purge
is needed for that. Purge the cache (Caching → Configuration → Purge Everything) only when a
page must change at once, for example after removing content for legal reasons.
Also purge after a release that renames or removes files in `apps/web/public` (logos, icons): unlike chunks
those are not kept, so a page cached before the release would show a broken image.

## Cloudflare rule the coordinator has to add

Dashboard → remoteaiplatform.com → Caching → Cache Rules → Create rule:

- **Name:** `Public pages: origin cache headers`
- **When incoming requests match** (custom filter expression):

      (http.host eq "remoteaiplatform.com" and http.request.method in {"GET" "HEAD"}
       and not starts_with(http.request.uri.path, "/api/")
       and not starts_with(http.request.uri.path, "/_next/data/")
       and not any(http.request.headers.names[*] in {"authorization" "rsc"})
       and not http.request.uri.query contains "_rsc="
       and not http.cookie contains "=")

- **Then:** Cache eligibility **Eligible for cache**;
  Edge TTL **Use cache-control header if present, bypass cache if not**;
  Browser TTL **Respect origin TTL**;
  Serve stale content while revalidating: **on** (default);
  Cache key: keep the query string (default), so `?page=2` is its own entry.
- Header names are lower case in Cloudflare expressions. The `rsc` / `_rsc=` guards keep in-app
  navigation data and page HTML from ever answering for each other.
- Status: enabled on 2027-01-01.
- Leave the existing rules for `/_next/static/*` and images as they are.
- Deploy order: roll out this release first (so the origin sends the headers and keeps chunks),
  then enable the rule. To turn edge caching off again, disable the rule; nothing else changes.

After enabling: `curl -sI https://remoteaiplatform.com/remote-jobs | grep -i -E 'cf-cache-status|cache-control'`
twice should show `cf-cache-status: HIT` on the second call, and the same with
`-H 'Cookie: x=1'` must show `DYNAMIC` or `BYPASS`.
