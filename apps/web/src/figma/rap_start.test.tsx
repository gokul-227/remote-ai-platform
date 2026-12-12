import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Home } from "./rap_start";
const mocks = vi.hoisted(() => ({
  resources: {} as Record<
    string,
    { data?: unknown; loading: boolean; error?: unknown; reload: ReturnType<typeof vi.fn> }
  >,
  goRoute: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "me", full_name: "Alex Member" } }) }));
vi.mock("./rap_shell", () => ({ catalog: {} }));
vi.mock("./live", () => ({
  useApi: (path: string) => mocks.resources[path] ?? { loading: false, reload: vi.fn() },
  goRoute: mocks.goRoute,
  displayName: () => "Member",
  timeAgo: () => "just now",
  statusOf: (error?: { response?: { status?: number } }) => error?.response?.status,
}));
beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  mocks.resources = Object.fromEntries(
    [
      "/engineers/me",
      "/connections",
      "/conversations",
      "/matching/recommendations",
      "/projects",
      "/files",
      "/groups/me/joined",
      "/meetings",
      "/saved-jobs",
    ].map((path) => [
      path,
      {
        data: path === "/engineers/me" ? {} : path === "/groups/me/joined" ? { groups: [] } : [],
        loading: false,
        reload: vi.fn(),
      },
    ]),
  );
});
describe("Home overview", () => {
  it("shows loading rather than empty content and waits for all checklist dependencies", () => {
    mocks.resources["/files"].loading = true;
    mocks.resources["/connections"].loading = true;
    render(<Home />);
    expect(screen.getByText("Loading files…")).toBeInTheDocument();
    expect(screen.getByText("Loading network…")).toBeInTheDocument();
    expect(screen.queryByText("0 connections")).not.toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });
  it("provides scoped retries without reporting failures as empty data", () => {
    mocks.resources["/conversations"].error = new Error("offline");
    render(<Home />);
    expect(screen.queryByText(/No conversations yet/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry messages" }));
    expect(mocks.resources["/conversations"].reload).toHaveBeenCalledOnce();
    expect(screen.getByRole("heading", { name: "Projects" })).toBeInTheDocument();
  });
  it("distinguishes a missing profile from an unavailable profile", () => {
    mocks.resources["/engineers/me"].error = { response: { status: 503 } };
    mocks.resources["/engineers/me"].data = undefined;
    const { rerender } = render(<Home />);
    expect(screen.getByRole("button", { name: "Retry jobs for you" })).toBeInTheDocument();
    expect(screen.queryByText(/Create a profile to get roles/)).not.toBeInTheDocument();
    mocks.resources["/engineers/me"].error = { response: { status: 404 } };
    rerender(<Home />);
    expect(screen.getByText(/Create a profile to get roles/)).toBeInTheDocument();
  });
  it("orders meetings by nearest start and retains navigation", () => {
    mocks.resources["/meetings"].data = [
      { id: "later", title: "Later", starts_at: "2099-12-03T10:00:00Z" },
      { id: "nearest", title: "Nearest", starts_at: "2099-12-01T10:00:00Z" },
      { id: "next", title: "Next", starts_at: "2099-12-02T10:00:00Z" },
    ];
    render(<Home />);
    const card = screen.getByRole("heading", { name: "Meetings" }).parentElement!.parentElement!;
    const buttons = within(card).getAllByRole("button");
    expect(buttons[0]).toHaveTextContent("Nearest");
    expect(buttons[1]).toHaveTextContent("Next");
    expect(within(card).queryByText(/Later/)).not.toBeInTheDocument();
    fireEvent.click(buttons[0]);
    expect(mocks.goRoute).toHaveBeenCalledWith("meetings");
  });
  it("retains job selection and checklist dismissal", () => {
    mocks.resources["/matching/recommendations"].data = [{ id: "match", job: { id: "job-1", title: "Designer" } }];
    render(<Home />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Welcome, Alex");
    fireEvent.click(screen.getByRole("button", { name: "Designer" }));
    expect(localStorage.getItem("rap-selected-job")).toBe("job-1");
    expect(mocks.goRoute).toHaveBeenCalledWith("jobs");
    fireEvent.click(screen.getByRole("button", { name: "Hide checklist" }));
    expect(localStorage.getItem("rap-hide-checklist")).toBe("1");
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });
});
