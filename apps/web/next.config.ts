import path from "node:path";
import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs";
import { connectSrc } from "./src/lib/connectSrc";
import { deployEnvProblems, isIndexable } from "./src/lib/deployEnv";

// A deployed build with a missing or local public env would
// otherwise ship pointing at localhost or a placeholder Supabase project.
const envProblems = deployEnvProblems(process.env);
if (envProblems.length) {
  throw new Error(`Refusing to build for ${process.env.NEXT_PUBLIC_DEPLOY_ENV}: ${envProblems.join("; ")}`);
}

// unsafe-inline on script-src is a known, deliberate relaxation: Next.js's
// own inline hydration scripts need it. The app itself renders no inline
// scripts or HTML strings (no dangerouslySetInnerHTML), and user-supplied
// links pass through safeHref. A nonce-based CSP would remove this but needs
// per-request middleware -- worth doing if the app ever renders rich user HTML.
const csp = [
  "default-src 'self'",
  // Web Push needs no extra origin: the browser talks to its push service itself.
  connectSrc(process.env),
  "worker-src 'self'",
  // Organisations link logos hosted anywhere; images can't run code, so any
  // HTTPS source is allowed (plain HTTP and other schemes are not).
  "img-src 'self' data: blob: https:",
  // React's development build needs eval() for its debugging features; production never uses it.
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  // The demo viewer embeds professionals' live demos in a sandboxed frame;
  // HTTPS only. Our own pages still refuse to be framed (frame-ancestors).
  "frame-src https:",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Our own pages may use camera, microphone and screen capture (in-app calls);
  // embedded demo frames get none of them. Location stays off.
  { key: "Permissions-Policy", value: "camera=(self), microphone=(self), display-capture=(self), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  // Everything except the production site is kept out of search engines.
  ...(isIndexable(process.env) ? [] : [{ key: "X-Robots-Tag", value: "noindex, nofollow" }]),
];

const nextConfig: NextConfig = {
  // Self-contained Node server (.next/standalone/apps/web/server.js) for the
  // VM's Docker image.
  output: "standalone",
  // Trace from the monorepo root so hoisted workspace dependencies are copied.
  outputFileTracingRoot: path.join(__dirname, "../.."),
  poweredByHeader: false,
  // The edge proxy (Caddy) compresses with zstd/gzip; compressing again in
  // Node would only spend server CPU.
  compress: false,
  // Allow clearbit image domains
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "logo.clearbit.com",
      },
    ],
  },
  // The slide exporter (pptxgenjs) imports "node:fs"/"node:https" for its Node
  // build. Its package.json already maps those to `false` for browsers; webpack
  // just doesn't understand the "node:" prefix, so strip it in client bundles.
  webpack(config, { isServer, webpack }) {
    // XLSX import/export runs in the browser. Pin ExcelJS to its published
    // browser build in both compilation passes, so the SSR graph cannot pull
    // in the Node streaming reader (and unzipper's optional AWS SDK support).
    config.resolve.alias = {
      ...config.resolve.alias,
      "exceljs$": require.resolve("exceljs/dist/exceljs.min.js"),
    };
    if (!isServer) {
      config.plugins.push(
        new webpack.NormalModuleReplacementPlugin(/^node:/, (resource: { request: string }) => {
          resource.request = resource.request.replace(/^node:/, "");
        }),
      );
      config.resolve.fallback = { ...config.resolve.fallback, fs: false, https: false, os: false, path: false };
    }
    return config;
  },
  // Addresses people guess or remember from other sites.
  async redirects() {
    const to = (words: string, destination: string) => ({ source: `/:word(${words})`, destination, permanent: true });
    return [
      to("signin|sign-in|log-in", "/login"),
      to("sign-up|join-free", "/register"),
      to("forgot-password", "/auth/forgot-password"),
      to("reset-password", "/auth/reset-password"),
      to("plans|premium", "/pricing"),
      to("about-us|features", "/about"),
      to("contact-us|support", "/contact"),
      to("faq|docs", "/help"),
      to("blog|resources", "/guides"),
      to("privacy-policy", "/privacy"),
      to("terms-of-service|terms-and-conditions", "/terms"),
      to("imprint|legal-notice", "/impressum"),
      to("careers", "/jobs"),
      // Public events are listed on the community page.
      to("events", "/groups"),
      to("home|index.html", "/"),
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
      ...["jobs", "people", "companies", "groups"].map((route) => ({
        source: "/" + route,
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      })),
      ...[
        "admin", "staff", "api", "docs", "redoc", "openapi.json", "auth", "app", "dashboard",
        "login", "signup", "register", "contacts", "invite", "upgrade", "saved", "engineer", "profile",
        "workspace", "company", "messages", "payments", "contracts", "projects", "feed", "network",
        "notifications", "engineers", "professionals", "freelancers", "quality", "settings", "search", "onboarding", "jobs/new",
      ].map((route) => ({
        source: "/" + route + "/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      })),
    ];
  },
};

// Only wrap with Sentry's build plugin when a DSN is actually configured.
// Left unwrapped otherwise, so a DSN-less build (every build until the
// user's Sentry projects exist, and every build in this repo's CI today)
// gets zero Sentry-related build behavior -- no source-map processing, no
// attempt to talk to Sentry's API, no extra webpack plugin at all.
export default process.env.NEXT_PUBLIC_SENTRY_DSN
  ? withSentryConfig(nextConfig, {
      org: process.env.SENTRY_ORG,
      project: process.env.SENTRY_PROJECT,
      // No SENTRY_AUTH_TOKEN exists yet either -- disable source map upload
      // rather than let the plugin fail/warn trying to authenticate.
      sourcemaps: { disable: !process.env.SENTRY_AUTH_TOKEN },
      silent: !process.env.CI,
      widenClientFileUpload: true,
      disableLogger: true,
    })
  : nextConfig;
