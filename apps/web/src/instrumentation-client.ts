// Sentry browser (client-side) initialization. Next.js auto-loads this file
// on the client for every route.
//
// Only when NEXT_PUBLIC_SENTRY_DSN is set, and loaded after the page rather
// than in the first bundle: the SDK is ~140 KB gzipped, the largest piece of
// JavaScript on the site. (Errors in the first moments of a page load are the
// trade-off.) Events carry the deploy environment and the commit being run.
// Never for known crawlers (F005): they would fetch the SDK and find the error host.
import { isCrawler } from "./lib/crawler";

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

if (dsn && !isCrawler(typeof navigator === "undefined" ? "" : navigator.userAgent)) {
  void import("@sentry/nextjs").then((Sentry) =>
    Sentry.init({
      dsn,
      environment: process.env.NEXT_PUBLIC_DEPLOY_ENV || "unknown",
      release: process.env.NEXT_PUBLIC_BUILD_SHA,
      tracesSampleRate: 0.01, // Traces fill the free quota fast; keep it for errors, which are always sent.
      // Never attach PII (IP address, cookies) to events.
      sendDefaultPii: false,
      // Scripts that browser extensions and automation tools inject. They are not ours, and one
      // visitor's tool sent 701 reports in a day.
      denyUrls: [/\/executors\/\d+\.js/, /^(chrome|moz|safari-web)-extension:\/\//],
    }),
  );
}
