import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { FilterBar, NoMatches, Pager, Section, State, useFilter } from "./kit";
import Console from "./Console";

const { api, publicGet, getSession } = vi.hoisted(() => ({
  api: vi.fn(),
  publicGet: vi.fn(),
  getSession: vi.fn(),
}));
vi.mock("@/lib/client", () => ({ api, publicGet, ApiError: class extends Error {} }));
vi.mock("@/lib/session", () => ({
  getSession,
  signOut: vi.fn(),
  onSessionChange: () => () => {},
  sendCode: vi.fn(),
  verifyCode: vi.fn(),
}));
beforeEach(() => {
  vi.clearAllMocks();
  getSession.mockResolvedValue({ access_token: "t" });
  publicGet.mockResolvedValue({ environment: "local", git_sha: "test", version: "test" });
});
afterEach(cleanup);

it("labels sections by their heading and shows titled, retryable errors", () => {
  const retry = vi.fn();
  render(
    <Section title="Prices">
      <State error="Server said no" retry={retry} />
    </Section>,
  );
  expect(screen.getByRole("region", { name: "Prices" })).toBeTruthy();
  const alert = screen.getByRole("alert");
  expect(alert.textContent).toContain("Couldn't load this");
  expect(alert.textContent).toContain("Server said no");
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect(retry).toHaveBeenCalledOnce();
});

it("announces loading as a busy status", () => {
  render(<State loading />);
  const status = screen.getByRole("status");
  expect(status.getAttribute("aria-busy")).toBe("true");
  expect(status.textContent).toContain("Loading…");
});

it("exposes the pager as a pagination landmark", () => {
  render(<Pager page={0} size={10} count={10} total={25} onPage={() => {}} />);
  expect(screen.getByRole("navigation", { name: "Pagination" }).textContent).toContain("1–10 of 25");
});

function Rows({ rows }: { rows: string[] }) {
  const f = useFilter(rows, (r) => r);
  return (
    <>
      <FilterBar label="Filter rows" value={f.q} onChange={f.setQ} shown={f.shown.length} total={rows.length} />
      {f.filtering && !f.shown.length && <NoMatches onClear={() => f.setQ("")} />}
      <ul>
        {f.shown.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
    </>
  );
}

it("filters loaded rows client-side, counts matches and clears", () => {
  render(<Rows rows={["Alpha", "Beta", "Gamma"]} />);
  const box = screen.getByRole("searchbox", { name: "Filter rows" });
  expect(screen.getByText("3 total")).toBeTruthy();
  fireEvent.change(box, { target: { value: "alp" } });
  expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Alpha"]);
  expect(screen.getByText("1 of 3")).toBeTruthy();
  fireEvent.change(box, { target: { value: "zzz" } });
  fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
  expect(screen.getAllByRole("listitem")).toHaveLength(3);
  fireEvent.change(box, { target: { value: "be" } });
  fireEvent.keyDown(box, { key: "Escape" });
  expect((box as HTMLInputElement).value).toBe("");
});

it("filters feature flags without calling extra APIs", async () => {
  window.location.hash = "flags";
  api.mockImplementation(async (path: string) => {
    if (path === "/auth/me") return { data: { id: "s", email: "s@example.test", role: "ADMIN" } };
    if (path === "/admin/me/permissions") return { data: { roles: ["super_admin"] } };
    if (path === "/admin/feature-flags/state")
      return {
        data: [
          { name: "billing_enabled", effective: true, env_default: true, override: null },
          { name: "imports_enabled", effective: false, env_default: false, override: null },
        ],
      };
    throw new Error("unexpected " + path);
  });
  render(<Console />);
  const box = await screen.findByRole("searchbox", { name: "Filter flags" });
  const calls = api.mock.calls.length;
  fireEvent.change(box, { target: { value: "imports" } });
  expect(screen.queryByText("billing_enabled")).toBeNull();
  expect(screen.getByText("imports_enabled")).toBeTruthy();
  expect(api.mock.calls.length).toBe(calls);
});

it("navigates console search with the keyboard and sets the tab title", async () => {
  window.location.hash = "overview";
  api.mockImplementation(async (path: string) => {
    if (path === "/auth/me") return { data: { id: "s", email: "s@example.test", role: "ADMIN" } };
    throw new Error("offline");
  });
  render(<Console />);
  const box = await screen.findByRole("combobox", { name: "Find a console screen" });
  expect(screen.getByRole("link", { name: "Skip to content" })).toBeTruthy();
  fireEvent.change(box, { target: { value: "tickets" } });
  const options = screen.getAllByRole("option");
  expect(options.length).toBeGreaterThan(1);
  expect(options[0].getAttribute("aria-selected")).toBe("true");
  fireEvent.keyDown(box, { key: "ArrowDown" });
  expect(screen.getAllByRole("option")[1].getAttribute("aria-selected")).toBe("true");
  const target = screen.getAllByRole("option")[1].querySelector("b")!.textContent!;
  fireEvent.keyDown(box, { key: "Enter" });
  await screen.findByRole("heading", { level: 1, name: target });
  await waitFor(() => expect(document.title).toBe(`${target} · Operations console`));
  fireEvent.change(box, { target: { value: "nonexistent-screen" } });
  expect(screen.getByText(/No screen matches/)).toBeTruthy();
  fireEvent.keyDown(box, { key: "Escape" });
  expect((box as HTMLInputElement).value).toBe("");
});

it("tells an auditor that the console is read-only", async () => {
  window.location.hash = "flags";
  api.mockImplementation(async (path: string) => {
    if (path === "/auth/me") return { data: { id: "a", email: "a@example.test", role: "ADMIN" } };
    if (path === "/admin/me/permissions") return { data: { roles: ["auditor"] } };
    if (path === "/admin/feature-flags/state")
      return { data: [{ name: "imports_enabled", effective: false, env_default: false, override: null }] };
    throw new Error("unexpected " + path);
  });
  render(<Console />);
  expect(await screen.findByText(/You have the Auditor role/)).toBeTruthy();
});

it("keeps an active search editable when a shorter list replaces the results", () => {
  const onChange = vi.fn();
  render(<FilterBar label="Search" value="profile" onChange={onChange} shown={1} total={2} noInput />);
  const input = screen.getByRole("searchbox", { name: "Search" });
  fireEvent.change(input, { target: { value: "profiles" } });
  expect(onChange).toHaveBeenCalledWith("profiles");
  fireEvent.keyDown(input, { key: "Escape" });
  expect(onChange).toHaveBeenLastCalledWith("");
});
