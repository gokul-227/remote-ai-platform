import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

// Jobs › Job alerts (flows.md broken #11): list, open, pause and delete saved searches in one place.
const h = vi.hoisted(() => ({
  post: vi.fn(),
  patch: vi.fn(),
  del: vi.fn(),
  reload: vi.fn(),
  go: vi.fn(),
  rows: [] as unknown[],
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "me", full_name: "Ada" } }) }));
vi.mock("@/lib/api", () => ({
  default: {
    get: vi.fn(async () => ({ data: {} })),
    put: vi.fn(),
    post: (...a: unknown[]) => h.post(...a),
    patch: (...a: unknown[]) => h.patch(...a),
    delete: (...a: unknown[]) => h.del(...a),
  },
  extractErrorMessage: (_e: unknown, f: string) => f,
}));
vi.mock("./live", async (orig) => ({
  ...(await orig<typeof import("./live")>()),
  goRoute: (r: string) => h.go(r),
  useApi: (path: string | null) => ({
    data: path === "/jobs/saved-searches" ? h.rows : undefined,
    loading: false,
    error: path === "/jobs/saved-searches/match-alert" ? { response: { status: 404 } } : undefined,
    reload: h.reload,
  }),
}));
import { JobAlerts, alertLink } from "./home/alerts";

beforeEach(() => {
  h.post.mockReset().mockResolvedValue({});
  h.patch.mockReset().mockResolvedValue({});
  h.del.mockReset().mockResolvedValue({});
  h.go.mockReset();
  h.rows = [
    { id: "a1", name: "Go roles", alerts: true, params: { skills: ["Go"], is_remote: null } },
    { id: "a2", name: "Design in Berlin", alerts: false, params: { workplace: ["hybrid"], location: "Berlin" } },
  ];
});

it("lists every saved search with its alert state", () => {
  render(<JobAlerts />);
  const list = screen.getByRole("list", { name: "Your job alerts" });
  expect(list).toHaveTextContent("Go roles");
  expect(list).toHaveTextContent("Alert on");
  expect(list).toHaveTextContent("Alert paused");
});

it("opens the search, pauses an alert and deletes one", async () => {
  render(<JobAlerts />);
  fireEvent.click(screen.getByRole("button", { name: "Design in Berlin" }));
  expect(h.go).toHaveBeenCalledWith("jobs?workplace=hybrid&location=Berlin");
  fireEvent.click(screen.getByRole("button", { name: "Pause alert for Go roles" }));
  await waitFor(() => expect(h.patch).toHaveBeenCalledWith("/jobs/saved-searches/a1", { alerts: false }));
  fireEvent.click(screen.getByRole("button", { name: "Delete Design in Berlin" }));
  await waitFor(() => expect(h.del).toHaveBeenCalledWith("/jobs/saved-searches/a2"));
  expect(await screen.findByText("Job alert deleted.")).toBeInTheDocument();
});

it("shows an empty state that leads to job search", () => {
  h.rows = [];
  render(<JobAlerts />);
  expect(screen.getByText("No job alerts yet")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Search jobs" })).toBeInTheDocument();
  expect(alertLink({ is_remote: true })).toBe("jobs");
});

it("creates an alert on the page itself", async () => {
  render(<JobAlerts />);
  const button = screen.getByRole("button", { name: "Create alert" });
  expect(button).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Which job?"), { target: { value: " Python " } });
  fireEvent.change(screen.getByLabelText("Where?"), { target: { value: "Berlin" } });
  fireEvent.click(screen.getByRole("button", { name: "Every week" }));
  fireEvent.click(button);
  await waitFor(() =>
    expect(h.post).toHaveBeenCalledWith("/jobs/saved-searches", {
      name: "Python in Berlin",
      params: { query: "Python", location: "Berlin", is_remote: null },
      alerts: true,
      frequency: "weekly",
    }),
  );
  expect(h.reload).toHaveBeenCalled();
});
