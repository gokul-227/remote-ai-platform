# Phase 8 performance baseline — 2026-12-12

Read-only measurements of the already-running isolated web `http://localhost:13000` and API `:18000`. Repository `CLAUDE.md` and web guidance were read. No build, test suite, seed, deployment, account login, code/config/test edit or production request was performed.

## Method and limits

Installed Node Playwright, headless Chromium, fresh unauthenticated browser context per navigation, service workers blocked, desktop 1440×900 and phone 390×844, device scale factor 1. Phone uses mobile viewport behavior, **not** CPU/network throttling or physical phone hardware. Navigation waits for load, then observes another 3 seconds. Two passes per route/device initially; desktop / and /remote-jobs each received one final pass, never more than three navigations per combination.

Host is macOS with Docker containers and mock authentication. The full E2E suite was running concurrently throughout: shared CPU, API/database traffic and changing fixtures limit timing reproducibility. Browser contexts are fresh but server caches are warm/unspecified. These are local samples, not Lighthouse scores, production Core Web Vitals, or load-test/scalability evidence.

Timing values below are milliseconds from navigation start: TTFB = responseStart, DCL = domContentLoadedEventEnd, load = loadEventEnd. Bytes sum navigation plus resource performance entries through the observation window. Requests count Playwright request events, including prefetch and failed/aborted attempts. Resource entries are completed/observable entries, so counts need not match. TransferSize includes browser-estimated headers; decodedBodySize is the exposed decoded body size. Cross-origin API entries expose zero sizes without timing permission: totals are observable lower bounds, not packet capture totals.

## Concrete measurements

All retained document responses returned HTTP 200. Each row is an individual pass, not an average.

| Device | Route | Pass | TTFB | DCL | Load | Requests | Resource entries | Transfer bytes | Decoded bytes | Long tasks |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Desktop | / | 1 | 21.8 | 41.6 | 66.2 | 40 | 39 | 916,988 | 904,988 | 0 |
| Desktop | / | 3 | 32.3 | 53.1 | 77.0 | 40 | 39 | 916,988 | 904,988 | 0 |
| Desktop | /remote-jobs | 3 | 37.3 | 68.5 | 93.1 | 65 | 64 | 1,085,143 | 1,065,643 | 0 |
| Desktop | /#jobs | 1 | 19.5 | 38.6 | 62.1 | 26 | 25 | 1,513,482 | 1,506,582 | 0 |
| Desktop | /#jobs | 2 | 23.7 | 47.5 | 70.7 | 26 | 25 | 1,513,482 | 1,506,582 | 0 |
| Phone | / | 1 | 23.5 | 44.8 | 69.1 | 33 | 32 | 879,739 | 869,839 | 0 |
| Phone | / | 2 | 20.5 | 41.8 | 65.6 | 33 | 32 | 879,739 | 869,839 | 0 |
| Phone | /remote-jobs | 1 | 25.4 | 54.1 | 78.7 | 23 | 22 | 946,210 | 939,310 | 0 |
| Phone | /remote-jobs | 2 | 37.4 | 64.7 | 89.1 | 23 | 22 | 946,210 | 939,310 | 0 |
| Phone | /#jobs | 1 | 19.1 | 42.1 | 67.8 | 26 | 25 | 1,513,482 | 1,506,582 | 0 |
| Phone | /#jobs | 2 | 30.9 | 52.7 | 77.0 | 26 | 25 | 1,513,482 | 1,506,582 | 0 |

Long-task observation was supported; no entries were observed in these windows. This does not establish absence of later blocking or performance on slower CPUs. Load occurs before hash-app hydration finishes and is not a jobs-ready metric.

Desktop / pass 2 is excluded: initial navigation was / but final URL became /remote-jobs and heading changed; its entries mix route activity. Cause was not established. Desktop /remote-jobs initial two pass outputs were lost to tool-output truncation; the table uses the retained third pass only. No extra repeats were run. Public-page aborted RSC prefetch requests occurred on /; no HTTP >=400 responses were recorded in retained initial passes. Expected headings were “Find your next remote job.”, “Remote jobs and freelance work”, and “Explore”/“Jobs” respectively.

First retained pass decoded JavaScript totals: desktop / 524,762 bytes; phone / 518,775; /remote-jobs 514,607 (both devices, desktop final pass); /#jobs 1,176,350 (both devices). The hash route observed three API reads: /api/v1/billing/placements/jobs, /api/v1/jobs?skip=0&limit=25, /api/v1/jobs/facets. First-pass desktop resource durations were 15.4/14.2/16.9 ms; phone 22.8/21.7/51.3 ms. Their exposed transfer sizes were zero and are not evidence of empty payloads. Server-side public-page API fetches are not visible as browser requests.

## Built chunks and bounded opportunities

Read directly from the running container's /app/apps/web/.next/static/chunks, build ID `XNEZzNnpjQYvitpTkOJw-`; no rebuild. Inventory: **98 JS files, 5,742,099 raw bytes**, independently gzip-compressed sum **1,777,654 bytes**. Gzip values are offline estimates, not evidence that the local server negotiated compression. The inventory includes chunks not requested by these routes.

| Chunk | Raw bytes | Offline gzip bytes | Observed on sampled routes |
| --- | ---: | ---: | --- |
| 2e9fb43f.5dc16d0c685da806.js | 932,211 | 255,623 | Not observed |
| bab075d6.8bc343507d5630a6.js | 465,088 | 133,832 | Not observed |
| 1935.cc5050de0d2f3837.js | 424,107 | 139,582 | Not observed |
| 4304.f4cf4423ede6d027.js | 385,399 | 128,323 | Not observed |
| 753.b94e3a86e9f746a7.js | 301,837 | 80,774 | /#jobs |
| d1452a95.9be4daeadba68627.js | 272,796 | 95,513 | Not observed |
| 1968-50c74ae69a2e5f29.js | 242,316 | 68,310 | All three |
| 5634-d7bb5d12900ac2f9.js | 228,901 | 67,777 | /#jobs |

Only three scoped follow-ups are supported:

- **Hash-app entry payload:** /#jobs loads about 0.65 MB more decoded JS than the public landing page. AppEntry.tsx dynamically imports the hash app, but App.tsx eagerly imports Jobs/Profile/Network/Company together from rap_jobs.tsx; that module imports social, billing and contacts features. Inspect splitting those named screens/dependencies before changing architecture. Existing lazy boundaries should be preserved. Savings require module-level attribution and remeasurement, not an assumed whole-chunk removal.
- **Public-page speculative fetches:** desktop /remote-jobs had 50 fetch resource entries versus phone's 8; / had 24 desktop versus 18 phone. Source uses many Next Link category/location links. Evaluate bounded prefetch policy for those public link lists; confirm actual navigation latency before adopting it. Counts include RSC prefetch and depend on viewport; they do not represent that many user/API actions.
- **Transport verification:** observed common chunks have transfer sizes near raw size (242,616 transferred for a 242,316-byte body), while offline gzip for that chunk is 68,310 bytes. Verify compression for this serving path in a separate task; this baseline does not inspect or recommend changes to production configuration.

The largest built chunk was not loaded by these pages; total build weight alone does not justify optimizing it for this baseline. No release blocker or broad performance conclusion is inferred from this small concurrent local sample.

## Reproduction

Run from the repository root with installed Playwright and the existing isolated stack. This command prints compact JSON to stdout only, avoiding shared test output. It does not seed data or run the E2E runner. It issues ordinary public GETs; page hydration/prefetch may issue further reads.

```bash
node <<'NODE'
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ headless: true });
  for (const [device, viewport, isMobile] of [
    ['desktop', {width:1440,height:900}, false],
    ['phone', {width:390,height:844}, true],
  ]) for (const route of ['/', '/remote-jobs', '/#jobs'])
  for (let pass = 1; pass <= 2; pass++) {
    const c = await b.newContext({
      viewport, isMobile, deviceScaleFactor:1, serviceWorkers:'block'
    });
    const p = await c.newPage();
    let requests = 0;
    const failed = [], httpErrors = [];
    p.on('request', () => requests++);
    p.on('requestfailed', r => failed.push({
      url:r.url(), error:r.failure()?.errorText
    }));
    p.on('response', r => {
      if (r.status() >= 400) httpErrors.push({url:r.url(),status:r.status()});
    });
    await p.addInitScript(() => {
      window.lt = [];
      if (PerformanceObserver.supportedEntryTypes.includes('longtask'))
        new PerformanceObserver(l => window.lt.push(
          ...l.getEntries().map(e => ({start:e.startTime,duration:e.duration}))
        )).observe({type:'longtask',buffered:true});
    });
    const response = await p.goto('http://localhost:13000'+route,
      {waitUntil:'load',timeout:60000});
    await p.waitForTimeout(3000);
    const metrics = await p.evaluate(() => {
      const n = performance.getEntriesByType('navigation')[0];
      const r = performance.getEntriesByType('resource');
      return {
        finalUrl:location.href, navigationUrl:n.name,
        ttfb:n.responseStart, dcl:n.domContentLoadedEventEnd,
        load:n.loadEventEnd, resources:r.length,
        transfer:[n,...r].reduce((s,e)=>s+e.transferSize,0),
        decoded:[n,...r].reduce((s,e)=>s+e.decodedBodySize,0),
        longTaskSupported:PerformanceObserver.supportedEntryTypes.includes('longtask'),
        longTasks:window.lt,
        entries:r.map(e=>({name:e.name,type:e.initiatorType,
          duration:e.duration,transfer:e.transferSize,decoded:e.decodedBodySize}))
      };
    });
    console.log(JSON.stringify({device,route,pass,status:response.status(),
      requests,failed,httpErrors,...metrics}));
    await c.close();
  }
  await b.close();
})().catch(e => { console.error(e); process.exitCode = 1; });
NODE
```

For chunk sizes, use read-only `docker exec rap-e2e-web node` to recursively read `/app/apps/web/.next/static/chunks/**/*.js`, sum Buffer.length, and calculate each file's `require('zlib').gzipSync(buffer).length`. Do not rebuild during the concurrent release gate.

