import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

// UX-04: every job in the list can be selected without a pointer, the current
// selection is exposed to assistive technology, and Save stays its own control.

const jobs = [
  { id: "j1", title: "Backend Engineer", company_name: "Acme", location: "Remote", source: "REMOTEOK" },
  { id: "j2", title: "Frontend Engineer", company_name: "Globex", location: "Remote", source: "REMOTEOK" },
];

const request = vi.hoisted(() => ({
  loading: false,
  empty: false,
  total: 60,
  error: null as unknown,
  reload: vi.fn(),
  params: {} as Record<string, unknown>,
}));

vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { role: "ENGINEER" } }) }));
vi.mock("@/lib/api", () => ({
  default: { post: vi.fn(async () => ({})), delete: vi.fn(async () => ({})) },
  extractErrorMessage: (_e: unknown, fallback: string) => fallback,
}));
vi.mock("./live", async (importOriginal) => {
  const real = await importOriginal<typeof import("./live")>();
  return {
    ...real,
    useApi: (path: string | null, params?: Record<string, unknown>) => {
      if (path === "/jobs" && params?.in_network) return { data: [], loading: false, error: null };
      if (path === "/jobs/facets") return { data: { total_capped: true, total: 10000,
        facets: { apply: [{ value: "platform", count: 1 }] } } };
      if (path === "/jobs") request.params = params ?? {};
      return {
        data:
          path === "/jobs"
            ? request.empty
              ? []
              : jobs
            : path === "/saved-jobs" || path === "/applications/me"
              ? []
              : undefined,
        total: path === "/jobs" ? (request.empty ? 0 : request.total) : undefined,
        loading: path === "/jobs" && request.loading,
        error: path === "/jobs" ? request.error : null,
        reload: request.reload,
      };
    },
  };
});

import { Jobs } from "./rap_jobs";

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, "", "#jobs");
  request.loading = false;
  request.empty = false;
  request.total = 60;
  request.error = null;
  request.reload.mockClear();
});

describe("job list keyboard selection", () => {
  it("selects a job with Tab and Enter and marks it current", async () => {
    const user = userEvent.setup();
    render(<Jobs />);
    const second = screen.getByRole("button", { name: /Frontend Engineer.*Globex/ });
    expect(second).not.toHaveAttribute("aria-current");

    second.focus();
    await user.keyboard("{Enter}");
    expect(second).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("button", { name: /Backend Engineer.*Acme/ })).not.toHaveAttribute("aria-current");
    expect(screen.getByText("Showing Frontend Engineer at Globex")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Job details" })).toHaveTextContent("Frontend Engineer");
  });

  it("selects with Space too", async () => {
    const user = userEvent.setup();
    render(<Jobs />);
    const second = screen.getByRole("button", { name: /Frontend Engineer.*Globex/ });
    second.focus();
    await user.keyboard(" ");
    expect(second).toHaveAttribute("aria-current", "true");
  });

  it("keeps Save as a separate control that does not change the selection", async () => {
    const user = userEvent.setup();
    render(<Jobs />);
    const card = screen.getByRole("button", { name: /Frontend Engineer.*Globex/ });
    const save = screen.getByRole("button", { name: "Save Frontend Engineer" });
    expect(card.contains(save)).toBe(false);
    save.focus();
    await user.keyboard("{Enter}");
    expect(card).not.toHaveAttribute("aria-current");
  });
});

describe("Jobs search recovery and focus", () => {
  it("moves focus into details and returns it to the selected result", async () => {
    const user = userEvent.setup();
    render(<Jobs />);
    const second = screen.getByRole("button", { name: /Frontend Engineer.*Globex/ });
    await user.click(second);
    await waitFor(() => expect(screen.getByRole("region", { name: "Job details" })).toHaveFocus());
    await user.click(screen.getByRole("button", { name: "Back to results" }));
    await waitFor(() => expect(second).toHaveFocus());
    expect(screen.getByRole("list", { name: "Available jobs" })).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Available jobs" })).getAllByRole("listitem")).toHaveLength(2);
  });

  it("announces loading and retries without losing the search or filters", async () => {
    window.history.replaceState(null, "", "#jobs?query=Python&location=Berlin");
    request.loading = true;
    const { rerender } = render(<Jobs />);
    expect(screen.getByRole("region", { name: "Job results" })).toHaveAttribute("aria-busy", "true");
    expect(within(screen.getByRole("region", { name: "Job results" })).getByRole("status")).toHaveTextContent(
      "Loading",
    );
    request.loading = false;
    request.error = new Error("offline");
    rerender(<Jobs />);
    expect(screen.getByRole("alert")).toHaveTextContent("We couldn’t load jobs.");
    expect(within(screen.getByRole("region", { name: "Job results" })).getByRole("status")).toHaveTextContent(
      "Results unavailable",
    );
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(request.reload).toHaveBeenCalledOnce();
    expect(screen.getByRole("textbox", { name: "Search jobs" })).toHaveValue("Python");
    expect(screen.getByRole("textbox", { name: "Job location" })).toHaveValue("Berlin");
    expect(request.params).toMatchObject({ query: "Python", location: "Berlin", skip: 0 });
  });

  it("syncs hash navigation back to the first results page and search fields", async () => {
    render(<Jobs />);
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(request.params.skip).toBe(25);
    act(() => {
      window.history.replaceState(null, "", "#jobs?query=SQL&location=Paris");
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(screen.getByRole("textbox", { name: "Search jobs" })).toHaveValue("SQL");
    expect(screen.getByRole("textbox", { name: "Job location" })).toHaveValue("Paris");
    expect(request.params).toMatchObject({ query: "SQL", location: "Paris", skip: 0 });
  });
});

it("clears the visible search fields with empty-result filters", async () => {
  window.history.replaceState(null, "", "#jobs?query=Python&location=Berlin");
  request.empty = true;
  render(<Jobs />);
  expect(screen.getByText("No jobs match your filters.")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Clear all filters" }));
  expect(screen.getByRole("textbox", { name: "Search jobs" })).toHaveValue("");
  expect(screen.getByRole("textbox", { name: "Job location" })).toHaveValue("");
  expect(request.params).toEqual({ diverse: true, skip: 0, limit: 25 });
  expect(window.location.hash).toBe("#jobs");
});

it("restores dismissed jobs", async () => {
  render(<Jobs />);
  await userEvent.click(screen.getByRole("button", { name: "Dismiss Frontend Engineer" }));
  expect(screen.queryByRole("button", { name: "Save Frontend Engineer" })).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: /Show dismissed jobs/ }));
  expect(screen.getByRole("button", { name: "Save Frontend Engineer" })).toBeInTheDocument();
});

it("restores JSON filter values from saved searches", async () => {
  const { savedFilters } = await import("./JobDiscovery");
  expect(savedFilters({ is_remote: true, has_salary: true, min_salary_yearly: 60000, job_type: ["contract"] })).toEqual(
    { has_salary: "true", min_salary_yearly: "60000", job_type: ["contract"] },
  );
});

it("keeps the Remote heading and suppresses sampled Easy Apply counts", () => {
  window.location.hash = "jobs?workplace=remote";
  render(<Jobs />);
  expect(request.params.diverse).toBe(true);
  expect(screen.getByText(/results · Remote roles/)).toBeInTheDocument();
  expect(screen.queryByText(/Easy Apply \(1\)/)).toBeNull();
  window.location.hash = "";
});

it("offers refresh when the unfiltered feed is empty", async () => {
  request.empty = true;
  render(<Jobs />);
  await userEvent.click(screen.getByRole("button", { name: "Refresh jobs" }));
  expect(request.reload).toHaveBeenCalledOnce();
});

it("recovers from an expired results page without clearing the search", async () => {
  window.history.replaceState(null, "", "#jobs?query=SQL");
  const view = render(<Jobs />);
  await userEvent.click(screen.getByRole("button", { name: "Next" }));
  request.empty = true;
  view.rerender(<Jobs />);
  await userEvent.click(screen.getByRole("button", { name: "Back to first page" }));
  expect(request.params).toMatchObject({ query: "SQL", skip: 0 });
});

it("can restore the whole page after dismissing every result", async () => {
  render(<Jobs />);
  for (const button of screen.getAllByRole("button", { name: /^Dismiss .*Engineer$/ })) {
    await userEvent.click(button);
  }
  await userEvent.click(screen.getByRole("button", { name: "Restore jobs" }));
  expect(screen.getAllByRole("button", { name: /^Dismiss .*Engineer$/ })).toHaveLength(jobs.length);
});
