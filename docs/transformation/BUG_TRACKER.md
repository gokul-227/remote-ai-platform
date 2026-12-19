# Bug tracker

Started 2026-12-18. Earlier issues: [MASTER_AUDIT](MASTER_AUDIT.md) and `docs/product-audit/ISSUE_REGISTER.md`.

| ID | Severity | Problem | Evidence | Status |
|---|---|---|---|---|
| B-01 | Critical | About half of public job page requests, and most job sitemap requests, answered 500. Page rendering shares one API rate-limit budget, and the token that exempts it was never set in production. | Six hours of edge logs: 35,998 job page errors. Web log: "API answered 429". | Fixed in production 2026-12-18. A later 12-minute window had 4,802 successful responses and no 5xx. Compose now refuses to start without the token, which is stored in Infisical `INFISICAL_VM_PATH`. |
| B-02 | High | Monitoring stayed green during B-01: checks cover health endpoints, not public pages. | Health endpoints answered 200 throughout | `ops/vm/slack-health.sh` alerts on the 5xx share in the edge log; running on the server since 2026-12-18 |
| B-03 | High | On a post with more than 20 comments, only the oldest 20 could be read. A new comment disappeared after a reload. | `rap_social.tsx`, `list_comments` | Fixed with a test, live 2026-12-18 (`6c77e839`) |
| B-04 | Medium | Comment listing accepted search and order options and ignored them. | `social/router.py` | Fixed, live 2026-12-18 (`6c77e839`) |
| B-05 | Medium | Trust endpoints did not apply the same account-status rule as profile pages. | `trust/router.py` | Fixed with a test, live 2026-12-18 (`6c77e839`) |
| B-06 | Medium | "Minified React error #441" was recorded 1,138 times, most recently during B-01. | Error tracker | Not seen since 13:23 UTC on 2026-12-18, before the B-01 fix went live. Recheck after a full day |
| B-07 | Low | "Cannot read properties of undefined (reading 'M_ID')" was recorded 701 times in a day. Not our code: the stack is `executors/200.js`, a script injected into the page by a visitor's browser tool (Chrome on Windows only). | Error tracker | Filtered from reports on the redesign branch; not deployed |
| B-08 | Low | The error tracker answered 502 to about 5% of reports. | Edge logs | Open: recheck at normal volume |
| B-09 | Low | Five moderate npm advisories through ExcelJS. | `npm audit` | Open upstream |
| B-10 | Medium | Each release causes about a minute of errors on public pages, because the web and API containers restart together. | 130 errors at 14:07 UTC on 2026-12-18, none after | Fixed on the branch: a spare container covers each swap. Local rehearsal with stand-in containers: 3,096 failed requests before, 1 after; a broken release still rolls back. Not deployed |
| B-11 | High | An account without an email carries a placeholder address that the API's own response check rejected. That member's `/auth/me` failed, and so did any staff user list containing them. | Found on the Restricted accounts screen; reproduced by test | Fixed with a test, live 2026-12-18 (`87c801bb`) |
| B-12 | Medium | If the sign-in provider's keys could not be fetched, the API answered 401, as for a bad token, and logged no reason. | `auth/supabase_auth.py`; two sign-ups failed this way in a browser run, cause not reproduced | Now answers 503 and logs the reason, live 2026-12-18 (`87c801bb`) |
