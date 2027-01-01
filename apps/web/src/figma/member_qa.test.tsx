import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ProfileHistory } from "./ProfileHistory";
import { Preview } from "./files/dialogs";
import type { Node } from "./files/model";
import { Notice } from "./rap_kit";
import { WorkspaceBar } from "./WorkspaceBar";
import { NewsRail } from "./FeedCards";
import { Projects } from "./rap_projects";
import { HelpCenter } from "./rap_enterprise";

const mocks = vi.hoisted(() => ({ put: vi.fn(), del: vi.fn(), resources: {} as Record<string, unknown> }));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "me", role: "ENGINEER" } }) }));
vi.mock("@/lib/api", () => ({ default: { put: mocks.put, delete: mocks.del }, extractErrorMessage: () => "Failed" }));
vi.mock("./live", async (orig) => ({
  ...(await orig<typeof import("./live")>()),
  useApi: (path: string) => ({ data: mocks.resources[path] ?? [], loading: false, reload: vi.fn() }),
}));
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  mocks.resources = {};
  vi.clearAllMocks();
});

it.each([
  ["experience", "Job title", "Company", "title"],
  ["education", "Degree", "Institution", "degree"],
] as const)("adds, edits and removes %s independently", async (section, first, second, key) => {
  const reload = vi.fn();
  const view = render(<ProfileHistory section={section} rows={[]} reload={reload} />);
  const click = (action: string) => fireEvent.click(screen.getByRole("button", { name: action + " " + section }));
  // An empty block opens with one entry ready to fill in.
  click("Add");
  fireEvent.change(screen.getByLabelText(first), { target: { value: "One" } });
  fireEvent.change(screen.getByLabelText(second), { target: { value: "Place" } });
  click("Save");
  await waitFor(() => expect(reload).toHaveBeenCalledOnce());
  const rows = mocks.put.mock.calls[0][1][section];
  expect(rows[0][key]).toBe("One");
  view.rerender(<ProfileHistory section={section} rows={rows} reload={reload} />);
  click("Edit");
  fireEvent.change(screen.getByLabelText(first), { target: { value: "Two" } });
  click("Save");
  await waitFor(() => expect(reload).toHaveBeenCalledTimes(2));
  expect(mocks.put.mock.calls[1][1][section][0][key]).toBe("Two");
  click("Edit");
  click("Remove");
  click("Save");
  await waitFor(() => expect(mocks.put).toHaveBeenLastCalledWith("/engineers/me", { [section]: [] }));
});

it.each([
  ["application/pdf", "https://bucket.example/doc", "https://bucket.example", false],
  ["application/pdf", "https://bucket.example.evil/doc", "https://bucket.example", true],
  ["application/pdf", "https://bucket.example/doc", undefined, true],
  ["text/html", "https://bucket.example/doc", "https://bucket.example", true],
  ["application/pdf", "data:text/html,hi", "null", true],
])("sandboxes %s at %s according to its verified origin", (mime, url, storage_origin, expected) => {
  mocks.resources["/files/f/preview"] = { kind: "url", mime, url, storage_origin };
  render(<Preview node={{ id: "f", name: "CV", kind: "file" } as Node} onClose={vi.fn()} onDownload={vi.fn()} />);
  expect(screen.getByTitle("Preview of CV").hasAttribute("sandbox")).toBe(expected);
});

it("dismisses a notice after five seconds even through a rerender", () => {
  vi.useFakeTimers();
  const done = vi.fn();
  const view = render(<Notice text="Task created" onDismiss={done} />);
  act(() => vi.advanceTimersByTime(3000));
  view.rerender(<Notice text="Task created" onDismiss={() => done()} />);
  act(() => vi.advanceTimersByTime(2000));
  expect(done).toHaveBeenCalledOnce();
});

it("scrolls to the active workspace app on navigation", () => {
  const scroll = vi.fn();
  const previous = HTMLElement.prototype.scrollIntoView;
  HTMLElement.prototype.scrollIntoView = scroll;
  const view = render(<WorkspaceBar r="docs" go={vi.fn()} />);
  view.rerender(<WorkspaceBar r="quality" go={vi.fn()} />);
  expect(scroll.mock.contexts.at(-1)).toBe(screen.getByText("Code review", { selector: "button" }));
  HTMLElement.prototype.scrollIntoView = previous;
});

it("labels general headlines as tech news", () => {
  mocks.resources["/social/external"] = {
    items: [
      {
        id: "1",
        title: "Release",
        url: "https://example.com",
        published_at: "2026-01-01",
        source: { name: "Hacker News" },
      },
    ],
  };
  render(<NewsRail />);
  expect(screen.getByRole("region", { name: "Tech news" })).toHaveTextContent("Release");
});

it("lets a member without an organization create a private board", () => {
  // Owner decision 2026-12-20: personal boards need no organization page.
  render(<Projects />);
  expect(screen.queryByTestId("org-setup")).toBeNull();
  expect(screen.getAllByText("Create project").length).toBeGreaterThan(0);
  expect(screen.getByText(/stays private until you add people/)).toBeTruthy();
});

it("requires confirmation for an owner's project and work item", async () => {
  mocks.resources["/companies/me"] = { user_id: "me" };
  mocks.resources["/projects"] = [{ id: "p", title: "Design" }];
  mocks.resources["/projects/p"] = {
    project: { id: "p", title: "Design" },
    can_delete: true,
    tasks: [{ id: "t", title: "Sketch", status: "TODO", created_at: "2026-01-01" }],
  };
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  // Deleting the whole project sits in its settings, never among the board's view tabs.
  const board = render(<Projects initial="board" />);
  expect(screen.queryByText("Delete project")).toBeNull();
  fireEvent.click(screen.getByText("Sketch"));
  const remove = within(screen.getByRole("dialog")).getByText("Delete task");
  fireEvent.click(remove);
  expect(mocks.del).not.toHaveBeenCalled();
  confirm.mockReturnValue(true);
  fireEvent.click(remove);
  await waitFor(() => expect(mocks.del).toHaveBeenCalledWith("/projects/tasks/t"));
  await waitFor(() => expect(screen.queryByText("Delete task")).toBeNull());
  board.unmount();
  mocks.resources["/projects/p"] = {
    project: { id: "p", title: "Design", status: "ACTIVE", created_at: "2026-01-01" },
    can_delete: true,
    tasks: [],
    milestones: [],
    member_ids: ["me"],
    people: {},
  };
  mocks.resources["/projects/p/workspace"] = { documents: [], channels: [], meetings: [], contracts: [] };
  render(<Projects initial="workspace" />);
  fireEvent.click(await screen.findByText("Settings", { selector: "button" }));
  confirm.mockReturnValue(false);
  fireEvent.click(screen.getByRole("button", { name: "Delete project" }));
  expect(mocks.del).not.toHaveBeenCalledWith("/projects/p");
  confirm.mockReturnValue(true);
  fireEvent.click(screen.getByRole("button", { name: "Delete project" }));
  await waitFor(() => expect(mocks.del).toHaveBeenCalledWith("/projects/p"));
});

it("keeps sign-in out of signed-in Help", () => {
  render(<HelpCenter />);
  expect(screen.queryByRole("button", { name: "Sign in" })).toBeNull();
});
