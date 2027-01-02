import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

// Regressions found in the in-browser audit of every console page (December 2026).

const { api, publicGet, getSession, signOut } = vi.hoisted(() => ({
  api: vi.fn(),
  publicGet: vi.fn(),
  getSession: vi.fn(),
  signOut: vi.fn(),
}));
vi.mock("@/lib/client", () => ({ api, publicGet, ApiError: class extends Error {} }));
vi.mock("@/lib/session", () => ({
  getSession,
  signOut,
  onSessionChange: () => () => {},
  sendCode: vi.fn(),
  verifyCode: vi.fn(),
}));

import Console, { AREAS, DESCRIPTIONS } from "./Console";
import { Trends } from "./dashboard";
import { Incidents } from "./incidents";
import { OperationsInventory } from "./inventory";
import { AuditPayload, Jobs, Moderation, People, Support, announcementState } from "./modules";

const now = "2026-12-01T12:00:00Z";
beforeEach(() => {
  api.mockReset();
  localStorage.clear();
  getSession.mockResolvedValue({ access_token: "t" });
  publicGet.mockResolvedValue({ environment: "local", git_sha: "test", version: "test" });
});
afterEach(cleanup);

/** Answer each path by its longest matching prefix; unknown paths get an empty list. */
function serve(routes: Record<string, unknown>) {
  api.mockImplementation(async (path: string) => {
    const hit = Object.keys(routes)
      .filter((k) => path.startsWith(k))
      .sort((a, b) => b.length - a.length)[0];
    const data = hit ? routes[hit] : [];
    return { data, total: Array.isArray(data) ? data.length : null };
  });
}
const staff = { "/auth/me": { id: "s", email: "s@example.test", role: "ADMIN" } };

it("maps every screen to the API area that serves it", () => {
  expect(Object.keys(AREAS).sort()).toEqual(Object.keys(DESCRIPTIONS).sort());
});

it("shows a limited role only the screens it covers and asks for nothing else", async () => {
  window.location.hash = "overview";
  serve({
    ...staff,
    "/auth/mfa/status": { enabled: false, session_verified: false },
    "/admin/me/permissions": {
      roles: ["support"],
      implicit_super_admin: false,
      read_areas: ["dashboard", "me", "stats", "support", "users", "companies", "feature-flags", "slack"],
    },
    "/admin/stats": {},
  });
  render(<Console />);
  await screen.findByText("Open support tickets");
  const nav = screen.getByRole("navigation", { name: "Main navigation" });
  expect(within(nav).getByRole("button", { name: /Customer Support/ })).toBeTruthy();
  expect(within(nav).queryByRole("button", { name: /Billing & Revenue/ })).toBeNull();
  const paths = api.mock.calls.map(([path]) => String(path));
  for (const area of ["/moderation", "/trust", "/admin/kpis", "/admin/background", "/admin/health", "/admin/deploy"])
    expect(paths.some((p) => p.startsWith(area))).toBe(false);
  window.location.hash = "revenue";
  await screen.findByText("Your staff role does not cover this screen");
  expect(api.mock.calls.some(([path]) => String(path).startsWith("/admin/billing"))).toBe(false);
});

it("returns to sign-in with an explanation when the session ends", async () => {
  serve(staff);
  signOut.mockResolvedValue(undefined);
  window.location.hash = "overview";
  const { unmount } = render(<Console />);
  await screen.findByRole("heading", { level: 1 });
  window.dispatchEvent(new Event("rap-session-ended"));
  expect(signOut).toHaveBeenCalledOnce();
  unmount();
  getSession.mockResolvedValue(null);
  render(<Console />);
  await screen.findByText("Staff sign in");
  window.dispatchEvent(new Event("rap-session-ended"));
  await screen.findByText("Your session ended. Sign in again to continue.");
});

it("says who reported what, and who decided it and why", async () => {
  const report = {
    id: "r",
    target_type: "JOB",
    target_id: "job-1",
    target_label: "Data analyst",
    target_detail: "Northwind",
    reason: "Spam",
    reporter_name: "Pat Doe",
    created_at: now,
  };
  serve({
    "/moderation/reports": [
      { ...report, status: "OPEN", decision: null },
      {
        ...report,
        id: "r2",
        status: "DISMISSED",
        decision: "NO_ACTION",
        decision_note: "Genuine listing",
        reviewed_by_name: "Casey Lee",
        resolved_at: now,
      },
    ],
  });
  render(<Moderation writable history />);
  await screen.findByText("Casey Lee");
  expect(screen.getByText("“Genuine listing”")).toBeTruthy();
  expect(screen.getByText("Data analyst")).toBeTruthy();
  expect(screen.getByText("Pat Doe")).toBeTruthy();
});

it("explains role changes recorded by the API and shows the reason", () => {
  render(<AuditPayload payload={{ previous_role: "ENGINEER", new_role: "ADMIN", reason: "Joined operations" }} />);
  expect(screen.getByText(/Role: Member → Staff/)).toBeTruthy();
  expect(screen.getByText("“Joined operations”")).toBeTruthy();
});

it("shows only what changed between the recorded before and after", () => {
  render(
    <AuditPayload payload={{ before: { name: "Plus", price_cents: 900 }, after: { name: "Plus", price_cents: 950 } }} />,
  );
  expect(screen.getByText("Price cents: 900 → 950")).toBeTruthy();
  expect(screen.queryByText(/^Name:/)).toBeNull();
});

it("sends the recorded reason when a job is deleted", async () => {
  serve({ "/admin/jobs": [{ id: "j", title: "Role", company_name: "Co", is_active: true }] });
  render(<Jobs writable />);
  fireEvent.click(await screen.findByRole("button", { name: "Actions for Role" }));
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  fireEvent.change(screen.getByLabelText("Reason (recorded in the audit log)"), { target: { value: "Fake & unsafe" } });
  fireEvent.change(screen.getByLabelText(/Type/), { target: { value: "DELETE" } });
  fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith("/admin/jobs/j?reason=Fake%20%26%20unsafe", { method: "DELETE" }),
  );
});

it("updates the open account panel after a suspension", async () => {
  let active = true;
  api.mockImplementation(async (path: string, init?: { method?: string }) => {
    if (init?.method === "PATCH") active = false;
    if (path.includes("/overview")) return { data: { projects: 3, contracts: 0, posts: 0, open_tickets: 0, tickets: 0, reports_about: 0, verified_badges: 0, ai_calls_30d: 0, company_name: "Co", has_professional_profile: true } };
    return {
      data: [{ id: "u", email: "u@example.test", full_name: "Una", role: "ENGINEER", is_active: active, created_at: now }],
      total: 1,
    };
  });
  render(<People writable meId="s" />);
  fireEvent.click(await screen.findByRole("button", { name: "Details for u@example.test" }));
  const panel = screen.getByRole("dialog", { name: "Una" });
  await within(panel).findByText("Professional profile");
  fireEvent.click(within(panel).getByRole("button", { name: "Suspend" }));
  fireEvent.change(screen.getByLabelText("Reason (recorded in the audit log)"), { target: { value: "Abuse" } });
  fireEvent.change(screen.getByLabelText(/Type/), { target: { value: "u@example.test" } });
  fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
  await within(panel).findByRole("button", { name: "Reactivate" });
  expect(within(panel).getByText("Suspended")).toBeTruthy();
});

it("assigns a ticket to a colleague picked by name", async () => {
  const ticket = { id: "t", subject: "Help", category: "ACCOUNT", severity: "NORMAL", status: "OPEN", assignee_id: null, version: 2, overdue: false, requester_email: "m@example.test", requester_name: "Mo", sla_due_at: now, created_at: now };
  serve({
    "/admin/support/tickets/t": { ticket, messages: [] },
    "/admin/support/tickets": [ticket],
    "/admin/staff-directory": [{ id: "c", name: "Casey Lee", email: "c@example.test" }],
  });
  render(<Support writable meId="s" />);
  fireEvent.click(await screen.findByRole("button", { name: "Help" }));
  await screen.findByRole("option", { name: "Casey Lee (c@example.test)" });
  fireEvent.change(screen.getByLabelText("Assign to someone else"), { target: { value: "c" } });
  const dialog = screen.getByRole("dialog", { name: "Assign ticket to Casey Lee (c@example.test)?" });
  fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: "Knows billing" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Confirm" }));
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith("/admin/support/tickets/t", {
      method: "PATCH",
      json: { assignee_id: "c", expected_version: 2, reason: "Knows billing" },
    }),
  );
});

it("keeps an incident's assignee selected by name", async () => {
  const incident = { id: "i", title: "Imports delayed", description: "d", service: "imports", severity: "SEV2", status: "OPEN", assignee_id: "c", assignee_name: "Casey Lee", version: 1, created_at: now, resolved_at: null };
  serve({
    "/admin/incidents/i/activity": [],
    "/admin/incidents/i": incident,
    "/admin/incidents": [incident],
    "/admin/staff-directory": [{ id: "c", name: "Casey Lee", email: "c@example.test" }],
  });
  render(<Incidents writable />);
  fireEvent.click(await screen.findByRole("button", { name: "Imports delayed" }));
  await screen.findByRole("option", { name: "Casey Lee (c@example.test)" });
  expect((screen.getByLabelText("Assignee") as HTMLSelectElement).value).toBe("c");
});

it("names the state of an announcement from its schedule", () => {
  const at = Date.parse(now);
  const a = { id: "a", title: "t", body: "b", severity: "INFO", active: true, created_at: now };
  expect(announcementState(a, at)[0]).toBe("Live");
  expect(announcementState({ ...a, ends_at: "2026-11-30T00:00:00Z" }, at)[0]).toBe("Ended");
  expect(announcementState({ ...a, starts_at: "2026-12-02T00:00:00Z" }, at)[0]).toBe("Scheduled");
  expect(announcementState({ ...a, active: false }, at)[0]).toBe("Off");
});

it("reports current backup evidence as current", async () => {
  serve({
    "/admin/operations/inventory": {
      measured_at: now,
      services: [],
      read_views: [],
      backup: { status: "ok", last_backup_at: now, last_restore_verified_at: now, reason: "", runbook: "r", includes: [], excludes: [], required_evidence: [] },
    },
  });
  render(<OperationsInventory />);
  await screen.findByText("Backup evidence is current");
});

it("draws the daily trends from the API's counts", async () => {
  serve({ "/admin/trends": [{ day: "2026-12-01", signups: 2, jobs: 0, posts: 1, ai_calls: 4 }] });
  render(<Trends />);
  expect((await screen.findByRole("img", { name: /Sign-ups per day/ })).getAttribute("aria-label")).toMatch(/: 2$/);
});

