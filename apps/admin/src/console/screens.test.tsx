import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

// Loading, error, empty and populated states for staff screens that had no test (PAGE_LEDGER.md):
// #overview, #companies, #sources, #subscriptions, #entitlements, #ai, #assistant, #status, #catalogue,
// #usage, #google.

const { api, ApiError } = vi.hoisted(() => {
  class ApiError extends Error {
    constructor(
      public status: number,
      message: string,
    ) {
      super(message);
    }
  }
  return { api: vi.fn(), ApiError };
});
vi.mock("@/lib/client", () => ({ api, ApiError }));

import {
  AiUsage,
  AssistantActivity,
  Funnel,
  GoogleSearch,
  JobSources,
  Organisations,
  Overview,
  SystemStatus,
  UsageLimits,
} from "./modules";
import { BillingEntitlements, BillingSubscriptions } from "./billing";
import { ServiceCatalogue } from "./catalogue";

afterEach(() => {
  cleanup();
  api.mockReset();
});

/** Answer each path by its prefix; unknown paths get an empty list. */
function serve(routes: Record<string, unknown>) {
  api.mockImplementation(async (path: string) => {
    const hit = Object.keys(routes).find((k) => path.startsWith(k));
    const value = hit ? routes[hit] : [];
    if (value instanceof Error) throw value;
    return { data: value, total: Array.isArray(value) ? value.length : null };
  });
}

const never = () => api.mockImplementation(() => new Promise(() => {}));
const broken = () => api.mockRejectedValue(new ApiError(500, "Server exploded"));

type Case = {
  name: string;
  el: () => ReactElement;
  empty?: { routes: Record<string, unknown>; text: string | RegExp };
  full: { routes: Record<string, unknown>; text: string | RegExp };
};

const health = {
  overall_status: "OPERATIONAL",
  services: [{ service: "PostgreSQL Database Pool", status: "OPERATIONAL", latency_ms: 4, details: null }],
};

const CASES: Case[] = [
  {
    name: "#companies",
    el: () => <Organisations />,
    empty: { routes: { "/admin/companies": [] }, text: "No companies yet" },
    full: { routes: {
        "/admin/companies": [
          {
            id: "o1",
            name: "Northwind",
            industry: "Retail",
            website: "javascript:alert(1)",
            is_verified: true,
            owner_id: "u1",
            owner_name: "Pat Doe",
            owner_email: "pat@example.com",
            live_jobs: 2,
            projects: 1,
            followers: 0,
            created_at: "2026-12-01T10:00:00Z",
          },
        ],
      }, text: "Northwind" },
  },
  {
    name: "#sources",
    el: () => <JobSources />,
    empty: { routes: { "/admin/sync-logs": [] }, text: "No import runs recorded yet" },
    full: {
      routes: {
        "/admin/sync-logs": [
          {
            id: "s1",
            source: "REMOTEOK",
            status: "SUCCESS",
            jobs_fetched: 10,
            jobs_inserted: 4,
            jobs_updated: 6,
            error_message: null,
            duration_ms: 1200,
            created_at: "2026-12-01T10:00:00Z",
          },
        ],
      },
      text: "REMOTEOK",
    },
  },
  {
    name: "#subscriptions",
    el: () => <BillingSubscriptions />,
    empty: { routes: { "/admin/billing/subscriptions": [] }, text: "No subscriptions yet" },
    full: {
      routes: {
        "/admin/billing/subscriptions": [
          {
            id: "b1",
            user_id: "user-123",
            status: "active",
            current_period_end: "2027-01-01T00:00:00Z",
            cancel_at_period_end: false,
            stripe_subscription_id: "sub_1",
          },
        ],
      },
      text: "user-123",
    },
  },
  {
    name: "#entitlements",
    el: () => <BillingEntitlements writable={false} />,
    empty: { routes: { "/admin/billing/entitlements": [] }, text: "No entitlements granted" },
    full: {
      routes: {
        "/admin/billing/entitlements": [
          {
            id: "e1",
            user_id: "user-9",
            key: "ai_calls_monthly",
            quantity: 50,
            source: "manual",
            expires_at: null,
            revoked_at: null,
          },
        ],
      },
      text: "ai_calls_monthly",
    },
  },
  {
    name: "#ai",
    el: () => <AiUsage />,
    full: {
      routes: {
        "/admin/ai-usage": {
          total_calls: 1234,
          total_tokens: 98765,
          estimated_cost_usd: 1.5,
          model_breakdown: { "groq/llama": 1000 },
          feature_breakdown: { assistant: 234 },
        },
      },
      text: (1234).toLocaleString(),
    },
  },
  {
    name: "#assistant",
    el: () => <AssistantActivity />,
    empty: { routes: { "/admin/assistant-actions": [] }, text: "No assistant actions yet" },
    full: {
      routes: {
        "/admin/assistant-actions": [
          {
            id: "a1",
            user_email: "pat@example.com",
            tool: "create_task",
            summary: "Create work item",
            status: "EXECUTED",
            created_at: "2026-12-01T10:00:00Z",
          },
        ],
      },
      text: "pat@example.com",
    },
  },
  {
    name: "#status",
    el: () => <SystemStatus />,
    full: { routes: { "/admin/health/details": health }, text: "PostgreSQL Database Pool" },
  },
  {
    name: "#catalogue",
    el: () => <ServiceCatalogue />,
    full: {
      routes: {
        "/admin/catalogue": {
          measured_at: "2026-12-01T10:00:00Z",
          components: [
            {
              id: "api",
              name: "API service",
              kind: "service",
              host: "VM",
              owner: "platform",
              depends_on: ["postgres"],
              runbook: "docs/operations/deploy.md",
              status: "HEALTHY",
            },
          ],
          backup: {
            status: "ok",
            last_backup_at: "2026-12-01T02:00:00Z",
            last_backup_archive: "nightly.tar",
            last_restore_verified_at: null,
            last_restore_target: null,
          },
        },
        "/admin/backups": [],
      },
      text: "API service",
    },
  },
  {
    name: "#usage",
    el: () => <UsageLimits />,
    full: {
      routes: {
        "/admin/usage": {
          measured_at: "2026-12-01T10:00:00Z",
          limits: {
            database_bytes: 1024 * 1024 * 1024,
            monthly_active_users: 50000,
            emails_per_day: 300,
            emails_per_month: 9000,
          },
          database_bytes: 100 * 1024 * 1024,
          users_total: 250,
          users_new_this_month: 20,
          jobs_live: 15,
          jobs_by_source: { REMOTEOK: 15 },
          posts_total: 22,
          emails_sent_today: 3,
          emails_sent_this_month: 40,
          ai_calls_this_month: 18,
          last_import: [],
          dashboards: {},
        },
      },
      text: "Database size (PostgreSQL on the VM)",
    },
  },
  {
    name: "#google",
    el: () => <GoogleSearch />,
    empty: { routes: { "/admin/search-status": { configured: false } }, text: /Search Console is not connected yet/ },
    full: {
      routes: {
        "/admin/search-status": {
          configured: true,
          period_days: 28,
          clicks: 12,
          impressions: 340,
          average_position: 8.2,
          sitemaps: [],
          top_queries: [],
          top_pages: [],
        },
      },
      text: "Searches that showed the site (impressions)",
    },
  },
];

describe.each(CASES)("$name", ({ el, empty, full }) => {
  it("shows a busy state while loading", () => {
    never();
    render(el());
    expect(document.querySelector('[aria-busy="true"]')).not.toBeNull();
  });

  it("shows the error with a retry that loads again", async () => {
    broken();
    render(el());
    expect((await screen.findAllByText("Server exploded")).length).toBeGreaterThan(0);
    const calls = api.mock.calls.length;
    fireEvent.click(screen.getAllByRole("button", { name: "Retry" })[0]);
    await vi.waitFor(() => expect(api.mock.calls.length).toBeGreaterThan(calls));
  });

  if (empty)
    it("explains an empty result", async () => {
      serve(empty.routes);
      render(el());
      expect(await screen.findByText(empty.text)).toBeTruthy();
    });

  it("shows the data", async () => {
    serve(full.routes);
    render(el());
    expect((await screen.findAllByText(full.text)).length).toBeGreaterThan(0);
  });
});

describe("#google sitemaps", () => {
  it("shows pages in the sitemap without the retired indexed count (F089)", async () => {
    serve({
      "/admin/search-status": {
        configured: true,
        period_days: 28,
        clicks: 1,
        impressions: 2,
        average_position: 3,
        // An older API may still send the retired field: it is never shown.
        sitemaps: [{ path: "/sitemap.xml", last_read: "", submitted: 1234, indexed: 0, errors: 0 }],
        top_queries: [],
        top_pages: [],
      },
    });
    render(<GoogleSearch />);
    expect(await screen.findByText("Pages in sitemap")).toBeTruthy();
    expect(screen.getByText("1,234")).toBeTruthy();
    expect(screen.queryByText(/Pages indexed/)).toBeNull();
    expect(screen.queryByText(/0 \/ 1,234/)).toBeNull();
    expect(screen.getByText(/How many are indexed: Search Console → Pages/)).toBeTruthy();
  });
});

describe("#overview", () => {
  it("shows queues, service health and figures", async () => {
    serve({
      "/admin/stats": { total_matches: 15 },
      "/admin/health/details": health,
      "/admin/support/tickets": [],
      "/moderation/reports": [{ status: "OPEN" }],
      "/admin/deploy": {
        environment: "production",
        healthy: true,
        checked_at: "2026-12-01T10:00:00Z",
        containers: [{ name: "api", status: "healthy", git_sha: "abc1234def" }],
      },
      "/admin/kpis": {
        users: 61,
        signups_24h: 2,
        signups_7d: 9,
        jobs_live: 15,
        imports_ok_24h: 1,
        imports_failed_24h: 0,
        revenue_30d_cents: 0,
        subscriptions_active: 0,
        posts: 22,
        posts_24h: 1,
        ai_tokens_24h: 70,
        ai_calls_24h: 18,
      },
    });
    render(<Overview />);
    expect(await screen.findByText(/Matches computed/)).toBeTruthy();
    expect(await screen.findByText("PostgreSQL Database Pool")).toBeTruthy();
    expect(screen.getByText("Open content reports")).toBeTruthy();
  });

  it("leads with the next decision: the oldest open report, else all clear", async () => {
    serve({
      "/admin/stats": {},
      "/admin/health/details": health,
      "/admin/support/tickets": [],
      "/moderation/reports": [
        { id: "r2", status: "OPEN", target_type: "POST", target_label: "Newer post", reason: "Spam", created_at: "2026-12-02T10:00:00Z" },
        { id: "r1", status: "OPEN", target_type: "POST", target_label: "Send me your bank login", reason: "Scam", created_at: "2026-12-01T10:00:00Z" },
      ],
    });
    const view = render(<Overview />);
    const next = await screen.findByRole("link", { name: /Report to decide/ });
    expect(next.getAttribute("href")).toBe("#reports");
    expect(next.textContent).toContain("Send me your bank login");
    view.unmount();
    serve({ "/admin/stats": {}, "/admin/health/details": health, "/admin/support/tickets": [], "/moderation/reports": [] });
    render(<Overview />);
    expect(await screen.findByText("All queues are clear")).toBeTruthy();
  });

  it("keeps the page usable when a source fails", async () => {
    api.mockImplementation(async (path: string) => {
      if (path.startsWith("/admin/health")) throw new ApiError(500, "Health check down");
      return { data: path.startsWith("/admin/stats") || path.startsWith("/admin/kpis") ? {} : [], total: 0 };
    });
    render(<Overview />);
    expect(await screen.findByText("Open support tickets")).toBeTruthy();
    expect(await screen.findByText("Container status is unavailable.")).toBeTruthy();
  });
});

describe("#sources partial runs", () => {
  it("lists a rate-limited run that resumes later as clean, not failed", async () => {
    const run = (id: string, error_message: string | null, status = "SUCCESS") => ({
      id, source: "HIMALAYAS", status, jobs_fetched: 40, jobs_inserted: 2, jobs_updated: 38,
      error_message, duration_ms: 900, created_at: "2026-12-01T10:00:00Z",
    });
    serve({
      "/admin/sync-logs": [
        run("p1", "partial run: HTTP 429 (rate limited); resumes at job 41 on the next run"),
        run("f1", "HTTP 503", "FAILED"),
      ],
    });
    render(<JobSources />);
    const note = await screen.findByText(/resumes at job 41 on the next run/);
    expect(note.className).toBe("muted");
    expect(screen.getByRole("button", { name: /^Failed/ }).textContent).toBe("Failed1");
    expect(screen.getByRole("button", { name: /^Clean/ }).textContent).toBe("Clean1");
  });
});

describe("#analytics funnel", () => {
  it("shows people next to events and says crawlers are left out", async () => {
    const day = new Date().toISOString().slice(0, 10);
    serve({
      "/analytics/events/summary": {
        rows: [{ event_name: "signup_completed", day, count: 7, people: 4 }],
        people_30_days: { signup_completed: 4 },
        origins: [],
      },
    });
    render(<Funnel />);
    const row = (await screen.findByText("Signed up")).closest("li")!;
    expect(row.querySelector(".funnel-figure")!.textContent).toBe("4 people · 7 events");
    expect(screen.getByText(/known crawlers left out/)).toBeTruthy();
  });
});
