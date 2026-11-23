import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DeployStatus, KpiCards } from "./dashboard";

const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("@/lib/client", () => ({ api, ApiError: class extends Error {} }));
afterEach(() => {
  cleanup();
  api.mockReset();
});

it("shows every KPI card with thousands separators", async () => {
  api.mockResolvedValue({
    data: {
      users: 1200,
      signups_24h: 3,
      signups_7d: 20,
      jobs_live: 277025,
      imports_ok_24h: 40,
      imports_failed_24h: 2,
      revenue_30d_cents: 123456,
      subscriptions_active: 5,
      posts: 99,
      posts_24h: 1,
      ai_tokens_24h: 5000,
      ai_calls_24h: 12,
    },
  });
  render(<KpiCards />);
  await screen.findByText((277025).toLocaleString());
  for (const label of [
    "Users",
    "Sign-ups (24 h)",
    "Live jobs",
    "Imports OK / failed (24 h)",
    "Revenue (30 days)",
    "Active subscriptions",
    "Posts",
    "AI usage (24 h)",
  ])
    expect(screen.getByText(label)).toBeTruthy();
});

it("lists the VM containers with their SHA, read-only", async () => {
  api.mockResolvedValue({
    data: {
      environment: "production",
      healthy: false,
      checked_at: "2026-11-23T10:00:00Z",
      containers: [
        { name: "api", status: "healthy", git_sha: "da360a3abcdef" },
        { name: "worker", status: "unhealthy", detail: "0/1 fresh heartbeats" },
      ],
    },
  });
  render(<DeployStatus />);
  await screen.findByText("Attention needed");
  expect(screen.getByText("da360a3")).toBeTruthy();
  expect(screen.getByText("0/1 fresh heartbeats")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /deploy|restart/i })).toBeNull();
});
