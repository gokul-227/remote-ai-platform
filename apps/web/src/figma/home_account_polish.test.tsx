import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
const get = vi.fn();
const patch = vi.fn();
const put = vi.fn(async (..._args: unknown[]) => ({ data: {} }));
vi.mock("@/lib/api", () => ({
  default: {
    get: (...a: unknown[]) => get(...a),
    post: vi.fn(),
    put: (...a: unknown[]) => put(...a),
    patch: (...a: unknown[]) => patch(...a),
  },
  extractErrorMessage: () => "Request failed",
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "me", full_name: "Ada Lovelace" } }) }));
import { Search } from "./rap_pages";
import { NotificationPreferences } from "./rap_home";
import { Notifications } from "./account/Notifications";

describe("Home and Account polish", () => {
  beforeEach(() => {
    get.mockReset();
    patch.mockReset();
    sessionStorage.clear();
  });
  it("search page has its own labelled search form that runs the query", async () => {
    get.mockResolvedValue({
      data: { jobs: [{ id: "j1", title: "Data Analyst" }], engineers: [], companies: [] },
      headers: {},
    });
    render(<Search />);
    expect(screen.getByRole("search")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Search people, jobs, companies/), { target: { value: "data" } });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    expect(await screen.findByText("Data Analyst")).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith(
      "/search",
      expect.objectContaining({ params: expect.objectContaining({ q: "data" }) }),
    );
  });
  it("search finds members without a public profile under People and opens their page", async () => {
    get.mockResolvedValue({
      data: {
        jobs: [],
        engineers: [],
        companies: [],
        members: [{ id: "m1", title: "Blake Rivera", subtitle: null, route: "#member/m1" }],
        signed_in: true,
      },
      headers: {},
    });
    render(<Search />);
    fireEvent.change(screen.getByLabelText(/Search people, jobs, companies/), { target: { value: "blake" } });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    fireEvent.click(await screen.findByRole("button", { name: /Blake Rivera/ }));
    expect(window.location.hash).toBe("#member/m1");
    expect(screen.queryByText(/No results for/)).not.toBeInTheDocument();
  });
  it("search offers new jobs and companies before a query, then only results", async () => {
    get.mockImplementation(async (path: string) => ({
      data:
        path === "/jobs"
          ? [{ id: "j9", title: "Support Lead", company_name: "Acme" }]
          : path === "/companies/public"
            ? [{ id: "c9", name: "Acme Studio" }]
            : { jobs: [], engineers: [], companies: [] },
      headers: {},
    }));
    render(<Search />);
    expect(await screen.findByText("Support Lead")).toBeInTheDocument();
    expect(await screen.findByText("Acme Studio")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Search people, jobs, companies/), { target: { value: "zzz" } });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    expect(await screen.findByText(/No results for/)).toBeInTheDocument();
    expect(screen.queryByText("Support Lead")).toBeNull();
  });
  it("search shows a retry when the request fails", async () => {
    sessionStorage.setItem("rap-search", "react");
    get.mockRejectedValue(new Error("down"));
    render(<Search />);
    expect(await screen.findByText(/Search is unavailable/)).toBeInTheDocument();
    get.mockResolvedValue({ data: { jobs: [], engineers: [], companies: [] }, headers: {} });
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText(/No results for/)).toBeInTheDocument();
  });
  it("notifications show an error state with retry, then an empty state with a settings action", async () => {
    get.mockRejectedValueOnce(new Error("down"));
    render(<Notifications />);
    expect(await screen.findByText("Notifications could not be loaded")).toBeInTheDocument();
    get.mockResolvedValue({ data: [], headers: {} });
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("You’re all caught up")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Notification settings" })).toBeInTheDocument();
  });
  it("notifications are grouped by day, and a failed mark-all keeps them unread with an error", async () => {
    const now = new Date();
    get.mockResolvedValue({
      data: [
        {
          id: "n1",
          title: "Ada",
          body: "invited you to a meeting",
          kind: "meeting",
          is_read: false,
          created_at: now.toISOString(),
        },
        {
          id: "n2",
          title: "Grace",
          body: "updated a milestone",
          kind: "milestone_update",
          is_read: true,
          created_at: "2020-01-01T00:00:00Z",
        },
      ],
      headers: {},
    });
    patch.mockRejectedValue(new Error("down"));
    render(<Notifications />);
    expect(await screen.findByRole("heading", { name: "Today" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Earlier" })).toBeInTheDocument();
    expect(screen.getByText("Open meeting")).toBeInTheDocument();
    expect(screen.getByText("Open contract")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Mark all as read" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not mark everything as read");
    expect(screen.getByText("Unread:")).toBeInTheDocument();
  });
  it("notification preference controls have per-category names and a retry on failure", async () => {
    get.mockRejectedValueOnce(new Error("down"));
    render(<NotificationPreferences />);
    expect(await screen.findByText(/Couldn’t load your notification settings/)).toBeInTheDocument();
    get.mockResolvedValue({ data: { categories: {}, digest_minutes: 15, configured: true }, headers: {} });
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect((await screen.findAllByRole("checkbox", { name: /^In app for / })).length).toBeGreaterThan(0);
  });
});

it("continues people search from the unified results without repeating the first page", async () => {
  sessionStorage.setItem("rap-search", "design");
  sessionStorage.setItem("rap-search-tab", "People");
  get
    .mockReset()
    .mockResolvedValueOnce({
      data: { engineers: [{ id: "a", full_name: "First Designer" }], total_engineers: 2 },
      headers: {},
    })
    .mockResolvedValueOnce({
      data: [{ id: "b", full_name: "Second Designer" }],
      headers: { "x-total-count": "2" },
    });
  render(<Search />);
  fireEvent.click(await screen.findByText("Load more profiles"));
  expect(await screen.findByText("Second Designer")).toBeInTheDocument();
  expect(screen.getByText("First Designer")).toBeInTheDocument();
  expect(get).toHaveBeenLastCalledWith("/engineers/search", { params: { query: "design", skip: 1, limit: 100 } });
  expect(screen.queryByText("Load more profiles")).toBeNull();
  sessionStorage.clear();
});

it("saves the follow-up reminder choice with the notification settings", async () => {
  get.mockReset().mockResolvedValue({
    data: { categories: {}, digest_minutes: 15, configured: true, follow_up_days: 7 },
    headers: {},
  });
  render(<NotificationPreferences />);
  const select = await screen.findByLabelText("Follow-up reminders");
  expect(select).toHaveValue("7");
  fireEvent.change(select, { target: { value: "0" } });
  expect(await screen.findByText("Saved")).toBeInTheDocument();
  expect(put).toHaveBeenCalledWith("/notifications/preferences", expect.objectContaining({ follow_up_days: 0 }));
});
