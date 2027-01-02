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
  needsName: (u?: { full_name?: string | null }) => !u?.full_name || u.full_name === "Member",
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
    expect(mocks.goRoute).toHaveBeenCalledWith("job/job-1");
    fireEvent.click(screen.getByRole("button", { name: "Hide checklist" }));
    expect(localStorage.getItem("rap-hide-checklist")).toBe("1");
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });
  it("hiring tile: members without an organisation are invited to post; owners see open jobs and new applicants", () => {
    mocks.resources["/companies/me/hiring-summary"] = {
      data: { organisation: null, open_jobs: 0, new_applicants: 0 },
      loading: false,
      reload: vi.fn(),
    };
    const { unmount } = render(<Home />);
    expect(screen.getByText(/Hiring\? Post a job/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Post a job" }));
    expect(mocks.goRoute).toHaveBeenCalledWith("postjob");
    unmount();
    mocks.resources["/companies/me/hiring-summary"] = {
      data: { organisation: { id: "o1", name: "Acme" }, open_jobs: 1, new_applicants: 2 },
      loading: false,
      reload: vi.fn(),
    };
    render(<Home />);
    expect(
      screen.getByText((_, el) => el?.tagName === "P" && /^1 open job · 2 new applicants$/.test(el.textContent ?? "")),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Review applicants" }));
    expect(mocks.goRoute).toHaveBeenCalledWith("candidates");
  });
});

it("opens the composer and leaves the assistant step incomplete until a reply", () => {
  render(<Home />);
  fireEvent.click(screen.getByText("Create post"));
  expect(mocks.goRoute).toHaveBeenCalledWith("feed/compose");
  const step = screen.getByRole("button", { name: /Ask the AI assistant/ });
  fireEvent.click(step);
  expect(step).not.toHaveTextContent("Completed");
  localStorage.setItem("rap-assistant-replied:me", "1");
  fireEvent(window, new Event("rap-assistant-replied"));
  expect(step).toHaveTextContent("Completed");
});

it("celebrates once when every first step is done, then stays out of the way", () => {
  const r = mocks.resources;
  r["/connections"].data = [{ id: "c", status: "ACCEPTED", other_participant: {} }];
  r["/saved-jobs"].data = [{ id: "s" }];
  r["/groups/me/joined"].data = { groups: [{ id: "g" }] };
  r["/projects"].data = [{ id: "p" }];
  r["/files"].data = [{ id: "f" }];
  localStorage.setItem("rap-assistant-replied:me", "1");
  const { unmount } = render(<Home />);
  expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  expect(screen.getByText("You are all set").closest("[role=status]")?.querySelector(".rap-celebrate")).not.toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Done" }));
  expect(screen.queryByText("You are all set")).not.toBeInTheDocument();
  unmount();
  render(<Home />);
  expect(screen.queryByText("You are all set")).not.toBeInTheDocument();
});

it("puts what is waiting for an answer first and offers one clear next step", () => {
  const r = mocks.resources;
  r["/connections"].data = [{ id: "c", status: "PENDING", sender_id: "x", receiver_id: "me" }];
  r["/conversations"].data = [{ id: "v", participant_one_id: "me", participant_two_id: "x", unread_count: 2 }];
  render(<Home />);
  const waiting = screen.getByRole("list", { name: "Waiting for you" });
  fireEvent.click(within(waiting).getByRole("button", { name: /1 invitation to answer/ }));
  expect(mocks.goRoute).toHaveBeenLastCalledWith("invitations");
  expect(within(waiting).getByRole("button", { name: /2 unread messages/ })).toBeInTheDocument();
  expect(within(waiting).queryByText(/applicant/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Look at jobs" }));
  expect(mocks.goRoute).toHaveBeenLastCalledWith("jobs");
});
