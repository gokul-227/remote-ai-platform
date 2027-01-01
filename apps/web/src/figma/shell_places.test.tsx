import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// The shell (owner decision 2027-01-01): five places as top-bar tabs, round buttons that open popovers
// (menu with a Create list, chats, notifications, account), and every old route still in one place.

const data: Record<string, unknown> = {
  "/notifications/unread-count": { count: 2 },
  "/conversations/unread-count": { count: 1 },
  "/conversations": [
    {
      id: "c1",
      unread_count: 1,
      other_participant: { id: "u2", full_name: "Jordan Sample" },
      last_message: { content: "Free for a call?", created_at: new Date().toISOString() },
    },
  ],
  "/notifications": [
    { id: "n1", kind: "message", title: "New message", body: "Jordan Sample sent you a message.", is_read: false },
  ],
};
vi.mock("@/lib/api", () => ({
  default: {
    get: vi.fn(async (path: string) => ({ data: data[path] ?? [], headers: {} })),
    post: vi.fn(async () => ({ data: {} })),
    patch: vi.fn(async () => ({ data: {} })),
  },
  extractErrorMessage: (_e: unknown, fallback: string) => fallback,
}));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({
    user: { id: "u1", email: "a@example.com", full_name: "Alex Sample", role: "ENGINEER" },
    logout: vi.fn(),
  }),
}));

import { AppShell, catalog, PLACES } from "./rap_shell";

const shell = (r = "jobs", go = vi.fn()) =>
  render(
    <AppShell r={r} go={go}>
      <p>page</p>
    </AppShell>,
  );

describe("shell places", () => {
  it("shows the five places as tabs and marks the current one", () => {
    shell("jobs");
    const nav = screen.getByRole("navigation", { name: "Main navigation" });
    const names = within(nav)
      .getAllByRole("button")
      .map((b) => b.getAttribute("title"));
    expect(names).toEqual(["Home", "People", "Jobs", "Freelance", "Workplace"]);
    expect(within(nav).getByRole("button", { name: "Jobs" })).toHaveAttribute("aria-current", "page");
    expect(PLACES).toEqual(["Home", "People", "Jobs", "Freelance", "Workplace"]);
  });

  it("keeps every old screen in exactly one place", () => {
    const routes = Object.values(catalog).flatMap((a) => a.groups.flatMap((g) => g.items.map(([r]) => r)));
    expect(new Set(routes).size).toBe(routes.length);
    for (const r of ["feed", "jobs", "applications", "cojobs", "candidates", "pools", "workspace", "projects", "docs"])
      expect(routes).toContain(r);
    for (const r of [
      "network",
      "companies",
      "groups",
      "events",
      "messenger",
      "channels",
      "meetings",
      "calls",
      "notifications",
    ])
      expect(routes).toContain(r);
    expect(catalog.Inbox.groups.flatMap((g) => g.items.map(([r]) => r))).toContain("notifications");
    expect(catalog.Inbox.groups.flatMap((g) => g.items.map(([r]) => r))).toEqual(
      expect.arrayContaining(["messenger", "channels", "meetings", "calls"]),
    );
    expect(catalog.Freelance.groups.flatMap((g) => g.items.map(([r]) => r))).toContain("contracts");
    expect(catalog.People.groups.flatMap((g) => g.items.map(([r]) => r))).toContain("companies");
  });

  it("opens chats and notifications as popovers, with a way to the full page", async () => {
    const go = vi.fn();
    shell("jobs", go);
    fireEvent.click(screen.getByRole("button", { name: /^Inbox/ }));
    const chats = screen.getByRole("dialog", { name: "Inbox" });
    expect(await within(chats).findByText("Jordan Sample")).toBeInTheDocument();
    fireEvent.click(within(chats).getByRole("button", { name: "See all in Messages" }));
    expect(go).toHaveBeenCalledWith("messenger");
  });

  it("lists notifications with All and Unread and marks unread ones", async () => {
    shell("jobs");
    fireEvent.click(screen.getByRole("button", { name: /^Notifications/ }));
    const box = screen.getByRole("dialog", { name: "Notifications" });
    expect(await within(box).findByText("New message")).toBeInTheDocument();
    expect(within(box).getByText("Unread", { selector: ".sr-only" })).toBeInTheDocument();
    expect(within(box).getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true");
  });

  it("has one menu with every place and a Create list", () => {
    shell("jobs");
    fireEvent.click(within(screen.getByRole("banner")).getByRole("button", { name: "Menu" }));
    const menu = screen.getByRole("dialog", { name: "Menu" });
    const create = within(menu).getByRole("region", { name: "Create" });
    for (const label of ["Post", "Job", "Event", "Group", "Document", "Project board"])
      expect(within(create).getByRole("button", { name: label })).toBeInTheDocument();
    for (const place of ["People", "Jobs", "Freelance", "Workplace", "Inbox"])
      expect(within(menu).getByRole("region", { name: place })).toBeInTheDocument();
  });

  it("puts profile, settings, help, display and log out in the account menu", () => {
    shell("jobs");
    fireEvent.click(screen.getByRole("button", { name: "Your account" }));
    const box = screen.getByRole("dialog", { name: "Your account" });
    expect(within(box).getByText("See your profile")).toBeInTheDocument();
    for (const name of ["Settings and privacy", "Help and support", "Log out"])
      expect(within(box).getByRole("button", { name })).toBeInTheDocument();
    expect(within(box).getByRole("radiogroup", { name: "Display" })).toBeInTheDocument();
  });
});

it("keeps posting a freelance project in Freelance, and posting a job in Jobs", () => {
  const current = () =>
    within(screen.getByRole("navigation", { name: "Main navigation" }))
      .getAllByRole("button")
      .find((b) => b.getAttribute("aria-current") === "page")
      ?.getAttribute("title");
  window.location.hash = "#postjob/project";
  const view = shell("postjob");
  expect(current()).toBe("Freelance");
  view.unmount();
  window.location.hash = "#postjob";
  shell("postjob");
  expect(current()).toBe("Jobs");
  window.location.hash = "";
});
