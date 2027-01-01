import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import Console from "./Console";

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
const routes = [
  ["overview", "Dashboard"],
  ["users", "User directory"],
  ["staff", "Staff & roles"],
  ["companies", "Company directory"],
  ["verifications", "Identity verification"],
  ["reports", "Review queue"],
  ["decisions", "Moderation history"],
  ["restricted", "Restricted accounts"],
  ["jobs", "Job listings"],
  ["sources", "Job sources"],
  ["background", "Background processing"],
  ["contracts", "Contracts"],
  ["portfolio", "Project portfolio"],
  ["operations", "Platform operations"],
  ["revenue", "Revenue"],
  ["purchases", "Purchases & refunds"],
  ["subscriptions", "Subscriptions"],
  ["entitlements", "Entitlements"],
  ["prices", "Prices"],
  ["tickets", "Ticket queue"],
  ["mytickets", "My assigned tickets"],
  ["resolved", "Resolved tickets"],
  ["ai", "AI usage & allowances"],
  ["assistant", "Assistant activity"],
  ["flags", "Feature flags"],
  ["integrations", "Integrations"],
  ["announcements", "Announcements"],
  ["status", "System status"],
  ["deploy", "Deploy & containers"],
  ["incidents", "Incidents"],
  ["inventory", "Operations inventory"],
  ["catalogue", "Service catalogue"],
  ["backups", "Backups"],
  ["usage", "Usage & limits"],
  ["google", "Google search"],
  ["audit", "Audit log"],
  ["security", "Security events"],
];
beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  getSession.mockResolvedValue({ access_token: "test" });
  publicGet.mockResolvedValue({ environment: "local", git_sha: "test", version: "test" });
  api.mockImplementation(async (path: string) => {
    if (path === "/auth/me") return { data: { id: "staff", email: "staff@example.test", role: "ADMIN" } };
    throw new Error("offline");
  });
});
afterEach(cleanup);

it("starts in light theme when there is no saved preference", async () => {
  render(<Console />);
  await waitFor(() => expect(document.documentElement.dataset.theme).toBe("light"));
  expect(localStorage.getItem("rap-theme")).toBe("light");
});

it.each(routes)("opens #%s and exposes a retryable failure without crashing", async (key, title) => {
  window.location.hash = key;
  render(<Console />);
  await screen.findByRole("heading", { level: 1, name: title });
  if (key !== "integrations")
    expect((await screen.findAllByRole("button", { name: "Retry" })).length).toBeGreaterThan(0);
  expect(api.mock.calls.every((args) => args.length === 1)).toBe(true);
});

it("blocks non-staff before loading admin data", async () => {
  api.mockResolvedValue({ data: { id: "member", email: "member@example.test", role: "ENGINEER" } });
  render(<Console />);
  await screen.findByText("This account does not have staff access.");
  expect(api).toHaveBeenCalledTimes(1);
});

it("keeps production data read only in a local console and persists the theme", async () => {
  window.location.hash = "incidents";
  publicGet.mockResolvedValue({ environment: "production", git_sha: "test", version: "test" });
  render(<Console />);
  const create = await screen.findByRole("button", { name: "New incident" });
  expect((create as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getByText(/Environment mismatch/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Switch to dark mode" }));
  await waitFor(() => expect(document.documentElement.dataset.theme).toBe("dark"));
  expect(localStorage.getItem("rap-theme")).toBe("dark");
  fireEvent.click(screen.getByRole("button", { name: "Switch to light mode" }));
  await waitFor(() => expect(document.documentElement.dataset.theme).toBe("light"));
});

it("asks staff with two-step sign-in for a code before any console screen", async () => {
  window.location.hash = "users";
  let release!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  let verified = false;
  api.mockImplementation(async (path: string) => {
    if (path === "/auth/me") return { data: { id: "staff", email: "staff@example.test", role: "ADMIN" } };
    if (path === "/auth/mfa/status") {
      await pending;
      return { data: { enabled: true, session_verified: verified } };
    }
    if (path === "/auth/mfa/verify") {
      verified = true;
      return { data: null };
    }
    throw new Error("offline");
  });
  render(<Console />);
  await waitFor(() => expect(api).toHaveBeenCalledWith("/auth/mfa/status"));
  expect(screen.queryByRole("heading", { level: 1, name: "User directory" })).toBeNull();
  expect(api).not.toHaveBeenCalledWith("/admin/me/permissions");
  release();
  await screen.findByRole("heading", { name: "Two-step sign-in" });
  expect(screen.queryByRole("heading", { level: 1, name: "User directory" })).toBeNull();
  fireEvent.change(screen.getByLabelText("Code"), { target: { value: "123456" } });
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  await screen.findByRole("heading", { level: 1, name: "User directory" });
  expect(api).toHaveBeenCalledWith("/auth/mfa/verify", { method: "POST", json: { code: "123456" } });
});

it("opens staff shortcuts and allows folding and reopening the current screen group", async () => {
  window.location.hash = "overview";
  render(<Console />);
  const shortcuts = await screen.findByRole("navigation", { name: "Staff shortcuts" });
  fireEvent.click(within(shortcuts).getByRole("button", { name: "User directory" }));
  await screen.findByRole("heading", { name: "User directory", level: 1 });
  const group = screen.getByRole("button", { name: "User Management" });
  fireEvent.click(group);
  expect(group.getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(group);
  expect(group.getAttribute("aria-expanded")).toBe("true");
  expect(screen.getByRole("button", { name: "Staff & roles" })).toBeTruthy();
});

it("finds a screen by task description using keyboard search", async () => {
  window.location.hash = "overview";
  render(<Console />);
  const search = await screen.findByRole("combobox");
  fireEvent.keyDown(window, { ctrlKey: true, key: "k" });
  expect(document.activeElement).toBe(search);
  fireEvent.change(search, { target: { value: "restore deactivated" } });
  fireEvent.keyDown(search, { key: "Enter" });
  await screen.findByRole("heading", { level: 1, name: "Restricted accounts" });
  expect(document.activeElement?.id).toBe("console-main");
});

it("expands the directory without leaving the dashboard and remembers dismissed tips", async () => {
  window.location.hash = "overview";
  render(<Console />);
  fireEvent.click(await screen.findByText("Dismiss tips"));
  fireEvent.click(screen.getByText("Explore everything"));
  const nav = within(screen.getByRole("navigation", { name: "Main navigation" }));
  expect(nav.getByText("Staff & roles")).toBeTruthy();
  expect(nav.getByText("Feature flags")).toBeTruthy();
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Dashboard");
  cleanup();
  render(<Console />);
  await screen.findByText("Explore everything");
  expect(screen.queryByText("Dismiss tips")).toBeNull();
});

it("shows first steps as tiles and opens every screen from the last one", async () => {
  window.location.hash = "overview";
  render(<Console />);
  const steps = within(await screen.findByRole("region", { name: "First steps" }));
  expect(steps.getAllByRole("listitem").map((li) => li.textContent)).toEqual([
    "Open a waiting queue",
    "Review and decide, with a reason",
    "See every screen",
  ]);
  fireEvent.click(steps.getByRole("button", { name: "See every screen" }));
  expect(screen.getByText("Show current section")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Hide screens" })).toBeTruthy();
});

it("can resend a staff code without submitting an old code", async () => {
  const { sendCode, verifyCode } = await import("@/lib/session");
  getSession.mockResolvedValue(null);
  vi.mocked(sendCode).mockResolvedValue("");
  render(<Console />);
  fireEvent.change(await screen.findByLabelText("Work email"), { target: { value: "staff@example.test" } });
  fireEvent.click(screen.getByText("Send code"));
  const field = await screen.findByLabelText("Code from the email") as HTMLInputElement;
  fireEvent.change(field, { target: { value: "123" } });
  fireEvent.click(screen.getByText("Resend code"));
  await waitFor(() => expect(field.value).toBe(""));
  expect(sendCode).toHaveBeenCalledTimes(2);
  expect(verifyCode).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(field);
});

it("offers an accessible destination when a support role cannot open the dashboard", async () => {
  window.location.hash = "overview";
  api.mockImplementation(async (path: string) => {
    if (path === "/auth/me") return { data: { id: "staff", email: "staff@example.test", role: "ADMIN" } };
    if (path === "/admin/me/permissions") return { data: { read_areas: ["support"] } };
    throw new Error("offline");
  });
  render(<Console />);
  const link = await screen.findByRole("link", { name: "Open Ticket queue" });
  expect(link.getAttribute("href")).toBe("#tickets");
  expect(screen.queryByText("Go to dashboard")).toBeNull();
});
