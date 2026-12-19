/** Local static-export smoke check. Every API request is intercepted; no live mutations. */
import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve, extname } from "node:path";
import assert from "node:assert/strict";
const out = resolve(import.meta.dirname, "../out");
const artifacts = process.env.ADMIN_VERIFY_OUTPUT || "/tmp/admin-refinement-verification";
await mkdir(artifacts, { recursive: true });
const server = createServer(async (req, res) => {
  try {
    const path = resolve(
      out,
      `.${new URL(req.url, "http://localhost").pathname === "/" ? "/index.html" : new URL(req.url, "http://localhost").pathname}`,
    );
    assert(path.startsWith(`${out}/`));
    const body = await readFile(path);
    res.setHeader(
      "Content-Type",
      {
        ".html": "text/html",
        ".js": "text/javascript",
        ".css": "text/css",
        ".svg": "image/svg+xml",
        ".woff2": "font/woff2",
      }[extname(path)] || "application/octet-stream",
    );
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const url = `http://127.0.0.1:${server.address().port}`;
const now = "2026-11-24T12:00:00Z";
const user = {
  id: "staff",
  email: "staff@example.test",
  full_name: "Test Staff",
  role: "ADMIN",
  is_active: true,
  created_at: now,
};
const backup = {
  status: "no_evidence",
  last_backup_at: null,
  last_restore_verified_at: null,
  reason: "No published evidence.",
  runbook: "ops/backup/README.md",
  includes: ["Database"],
  excludes: ["Sessions"],
  required_evidence: ["Restore verification"],
};
const kpis = Object.fromEntries(
  [
    "users",
    "signups_24h",
    "signups_7d",
    "jobs_live",
    "imports_ok_24h",
    "imports_failed_24h",
    "revenue_30d_cents",
    "subscriptions_active",
    "posts",
    "posts_24h",
    "ai_tokens_24h",
    "ai_calls_24h",
  ].map((k) => [k, 7]),
);
const health = {
  overall_status: "DEGRADED",
  services: [{ service: "Worker", status: "DEGRADED", latency_ms: 10, details: "Heartbeat stale" }],
};
const fixtures = {
  "/auth/me": user,
  "/auth/mfa/status": { enabled: false, session_verified: false },
  "/admin/kpis": kpis,
  "/admin/stats": { total_matches: 25 },
  "/admin/health/details": health,
  "/admin/deploy/status": {
    environment: "local",
    containers: [{ name: "api", status: "healthy", git_sha: "ad7d8b8" }],
    healthy: true,
    checked_at: now,
  },
  "/admin/me/permissions": { roles: ["super_admin"], implicit_super_admin: false },
  "/admin/staff-roles": [
    {
      user_id: "staff",
      email: user.email,
      full_name: user.full_name,
      is_active: true,
      roles: ["super_admin"],
      implicit: false,
    },
  ],
  "/admin/users": [user],
  "/admin/jobs": [
    {
      id: "job",
      title: "Remote professional",
      company_name: "Example",
      source: "direct",
      is_active: true,
      posted_at: now,
    },
  ],
  "/admin/operations/summary": {
    measured_at: now,
    projects_by_status: { ACTIVE: 2 },
    documents_by_kind: { DOC: 3 },
    open_tasks: 5,
    overdue_tasks: 1,
    upcoming_meetings: 2,
    support_active: 2,
    email_pending: 0,
    email_dead: 0,
  },
  "/admin/operations/projects": [
    {
      id: "project",
      title: "Launch project",
      organisation: "Example",
      status: "ACTIVE",
      contract_id: null,
      task_count: 4,
      created_at: now,
    },
  ],
  "/admin/operations/inventory": {
    measured_at: now,
    services: [{ id: "admin", route_count: 20, status: "mounted" }],
    read_views: [{ name: "Usage", path: "/admin/usage", screen: "usage" }],
    backup,
  },
  "/admin/catalogue": {
    measured_at: now,
    components: [
      {
        id: "api",
        name: "API",
        kind: "service",
        host: "VM",
        owner: "Owner",
        depends_on: ["postgres"],
        runbook: "docs/operations/deploy.md",
        status: "HEALTHY",
      },
    ],
    backup,
  },
  "/admin/backups": { summary: backup, runs: [] },
  "/admin/background/overview": {
    runs_by_status: { SUCCEEDED: 3 },
    dead_letters_open: 0,
    undispatched_outbox: 0,
    liveness: { worker: { count: 1, fresh: 1, newest_age_seconds: 5 } },
    dispatch_disabled: true,
  },
  "/admin/background/sources": [
    {
      name: "example",
      enabled: false,
      cron: "0 * * * *",
      max_per_run: 100,
      rate_limit_per_minute: 10,
      permission_confirmed: false,
      last_enqueued_at: null,
      last_success_at: null,
      last_error: null,
      consecutive_failures: 0,
    },
  ],
  "/admin/billing/revenue": {
    mrr_cents: 9900,
    active_subscriptions: 1,
    trialing_subscriptions: 0,
    churned_30d: 0,
    churn_rate_30d: 0,
    one_off_revenue_cents_30d: 4900,
    one_off_revenue_cents_total: 4900,
    subscription_invoices_cents_30d: 9900,
    ad_spend_cents_30d: 150,
    billing_enabled: false,
  },
  "/admin/billing/plans": [
    { slug: "hire", name: "Hire", price_cents: 9900, billing_interval: "month", is_active: true },
  ],
  "/admin/feature-flags/state": [
    { name: "TEST_FLAG", env_default: false, override: null, effective: false, reason: null, updated_at: null },
  ],
  "/admin/ai-usage": {
    total_calls: 4,
    total_tokens: 1000,
    estimated_cost_usd: 0.1,
    model_breakdown: { "test-model": 4 },
    feature_breakdown: { assistant: 4 },
  },
  "/analytics/events/summary": { rows: [{ event_name: "search_performed", day: now.slice(0, 10), count: 3 }] },
  "/admin/matching/quality": [{ band: "80-100", shown: 10, positive: 3, dismissed: 1 }],
  "/admin/search-status": { configured: false },
  "/admin/usage": {
    limits: { database_bytes: 1e9, monthly_active_users: 50000, emails_per_day: 300, emails_per_month: 9000 },
    database_bytes: 10000,
    users_total: 3,
    users_new_this_month: 1,
    jobs_live: 2,
    jobs_by_source: { direct: 2 },
    posts_total: 4,
    emails_sent_today: 2,
    emails_sent_this_month: 5,
    ai_calls_this_month: 4,
    last_import: [],
    dashboards: {},
  },
};
const ticket = {
  id: "ticket",
  subject: "Need assistance",
  category: "ACCOUNT",
  severity: "NORMAL",
  status: "OPEN",
  assignee_id: null,
  version: 1,
  overdue: false,
  requester_email: "member@example.test",
  sla_due_at: now,
  created_at: now,
};
Object.assign(fixtures, {
  "/admin/support/tickets": [ticket],
  "/admin/support/tickets/ticket": {
    ticket,
    messages: [
      { id: "message", author_id: "member", body: "Please help", internal: false, from_staff: false, created_at: now },
    ],
  },
  "/companies/public": [{ id: "company", name: "Example", industry: "Software", location: "Remote" }],
  "/trust/verifications": [
    { id: "verification", user_id: "member", verification_type: "IDENTITY", status: "PENDING", created_at: now },
  ],
  "/moderation/reports": [
    {
      id: "report",
      target_type: "POST",
      target_id: "post",
      reason: "Spam",
      status: "OPEN",
      decision: null,
      created_at: now,
    },
    {
      id: "closed",
      target_type: "POST",
      target_id: "old",
      reason: "Reviewed",
      status: "DISMISSED",
      decision: "NO_ACTION",
      created_at: now,
    },
  ],
  "/admin/contracts": [
    {
      id: "contract",
      title: "Example contract",
      status: "ACTIVE",
      rate_type: "HOURLY",
      rate_amount: 50,
      currency: "EUR",
      client: { name: "Client" },
      worker: { name: "Professional" },
      created_at: now,
    },
  ],
  "/admin/assistant-actions": [
    {
      id: "action",
      user_email: "member@example.test",
      tool: "search",
      summary: "Search requested",
      status: "EXECUTED",
      created_at: now,
    },
  ],
  "/admin/announcements": [
    {
      id: "announcement",
      title: "Maintenance",
      body: "Scheduled maintenance",
      severity: "INFO",
      active: true,
      created_at: now,
    },
  ],
  "/admin/sync-logs": [
    {
      id: "sync",
      source: "direct",
      status: "SUCCESS",
      jobs_fetched: 5,
      jobs_inserted: 4,
      jobs_updated: 1,
      error_message: null,
      duration_ms: 1000,
      created_at: now,
    },
  ],
  "/admin/audit-events": [
    {
      id: "audit",
      actor_id: "staff",
      actor_role: "ADMIN",
      action: "auth.login",
      resource_type: "user",
      resource_id: "staff",
      payload: {},
      created_at: now,
    },
  ],
  "/admin/billing/purchases": [
    {
      id: "purchase",
      user_id: "member",
      plan_slug: "hire",
      status: "paid",
      amount_total: 9900,
      amount_refunded: 0,
      currency: "eur",
      fulfilment_status: "done",
      subject_id: "job",
      created_at: now,
    },
  ],
  "/admin/billing/subscriptions": [
    {
      id: "sub",
      user_id: "member",
      status: "active",
      current_period_end: now,
      cancel_at_period_end: false,
      stripe_subscription_id: "sub_test",
    },
  ],
  "/admin/billing/entitlements": [
    { id: "ent", user_id: "member", key: "hire", quantity: 1, source: "purchase", expires_at: null, revoked_at: null },
  ],
  "/admin/slack/identities": [],
  "/admin/background/runs": [
    {
      id: "run",
      task_name: "import",
      status: "SUCCEEDED",
      attempts: 1,
      max_attempts: 3,
      args: {},
      started_at: now,
      finished_at: now,
      next_retry_at: null,
      worker_id: "worker",
      error: null,
      created_at: now,
    },
  ],
  "/admin/background/dead-letters": [{ id: "dead", task_name: "import", args: {}, error: "Timeout", created_at: now }],
  "/admin/incidents": [
    {
      id: "incident",
      title: "Import delay",
      service: "imports",
      description: "Queue delayed",
      severity: "SEV3",
      status: "OPEN",
      version: 1,
      created_at: now,
      assignee_id: null,
      resolved_at: null,
    },
  ],
});
const routes = [
  "overview",
  "users",
  "staff",
  "companies",
  "verifications",
  "reports",
  "decisions",
  "restricted",
  "jobs",
  "sources",
  "background",
  "contracts",
  "portfolio",
  "operations",
  "revenue",
  "purchases",
  "subscriptions",
  "entitlements",
  "prices",
  "tickets",
  "mytickets",
  "resolved",
  "ai",
  "assistant",
  "flags",
  "integrations",
  "announcements",
  "status",
  "deploy",
  "incidents",
  "inventory",
  "catalogue",
  "backups",
  "usage",
  "google",
  "audit",
  "security",
];
const browser = await chromium.launch({ headless: true });
const errors = [],
  checks = [],
  requests = new Set();
try {
  const page = await browser.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    const enc = (x) => btoa(JSON.stringify(x));
    localStorage.setItem(
      "rap-admin-auth",
      JSON.stringify({
        access_token: `${enc({ alg: "HS256" })}.${enc({ exp: Math.floor(Date.now() / 1000) + 3600, sub: "staff" })}.test`,
        refresh_token: "test",
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        expires_in: 3600,
        token_type: "bearer",
        user: { id: "staff" },
      }),
    );
  });
  await page.route("http://localhost:8000/**", async (route) => {
    assert.equal(route.request().method(), "GET", "Smoke checks must never mutate");
    const pathname = new URL(route.request().url()).pathname;
    requests.add(pathname);
    const key = pathname.replace(/^\/api\/v1/, "");
    assert(pathname === "/health/version" || key in fixtures, `Unspecified fixture: ${key}`);
    await route.fulfill({
      json:
        pathname === "/health/version"
          ? { environment: "local", git_sha: "ad7d8b8", version: "test" }
          : (fixtures[key] ?? []),
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Expose-Headers": "x-total-count",
        "x-total-count": Array.isArray(fixtures[key]) ? String(fixtures[key].length) : "0",
      },
    });
  });
  await page.goto(url);
  await page.getByRole("heading", { level: 1 }).waitFor();
  for (const width of [1440, 1280, 768, 390, 360]) {
    await page.setViewportSize({ width, height: 900 });
    for (const theme of ["light", "dark"]) {
      await page.evaluate((theme) => {
        document.documentElement.dataset.theme = theme;
      }, theme);
      for (const route of routes) {
        await page.evaluate((route) => {
          location.hash = route;
        }, route);
        await page.locator(`.page[data-screen="${route}"] > section`).waitFor();
        await page.waitForFunction(() => !document.querySelector('.page [role="status"][aria-busy="true"]'));
        await page.locator(".page > section").waitFor();
        const result = await page.evaluate(() => ({
          overflow:
            document.documentElement.scrollWidth > innerWidth ||
            document.querySelector("main").scrollWidth > document.querySelector("main").clientWidth,
          title: document.querySelector("h1")?.textContent,
          unnamed: Array.from(document.querySelectorAll("main button, main input, main select, main textarea"))
            .filter(
              (el) =>
                !el.textContent?.trim() &&
                !el.getAttribute("aria-label") &&
                !el.labels?.length &&
                !["hidden", "submit"].includes(el.type),
            )
            .map((el) => el.outerHTML),
          background: getComputedStyle(document.body).backgroundColor,
          foreground: getComputedStyle(document.body).color,
        }));
        assert(!result.overflow, `${route} overflows at ${width} ${theme}`);
        assert.equal(result.unnamed.length, 0, `${route}: unnamed controls ${result.unnamed}`);
        const actions = page.locator("main .row-menu > button");
        if (await actions.count()) {
          await actions.first().click();
          const popup = page.locator(".row-menu-pop");
          await popup.waitFor();
          const box = await popup.boundingBox();
          assert(box.x >= 0 && box.x + box.width <= width + 1, `${route}: clipped actions`);
          await page.keyboard.press("Escape");
          assert(await actions.first().evaluate((el) => el === document.activeElement), `${route}: focus not restored`);
        }
        checks.push({ route, width, theme, ...result });
        await page.evaluate(() => {
          document.querySelectorAll(".card").forEach((el) => {
            el.scrollLeft = 0;
          });
          window.scrollTo(0, 0);
        });
        if (width !== 320)
          await page.screenshot({ path: `${artifacts}/${route}-${width}-${theme}.png`, fullPage: true });
      }
    }
  }
  assert.deepEqual(errors, []);
  await writeFile(`${artifacts}/results.json`, JSON.stringify({ checks, requests: [...requests], errors }, null, 2));
  console.log(
    `Passed ${checks.length} route/theme/viewport checks; ${requests.size} mocked endpoints. Evidence: ${artifacts}`,
  );
} finally {
  await browser.close();
  server.close();
}
