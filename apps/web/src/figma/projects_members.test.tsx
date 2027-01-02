import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { toIssues } from "./boards/kit";
import { ActivityPanel, MembersPanel } from "./ProjectPanels";
import { Projects } from "./rap_projects";

const mocks = vi.hoisted(() => ({
  post: vi.fn(async () => ({ data: { id: "p" } })),
  del: vi.fn(async () => ({})),
  resources: {} as Record<string, unknown>,
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "me", role: "ENGINEER", full_name: "Me" } }) }));
vi.mock("@/lib/api", () => ({
  default: { post: mocks.post, delete: mocks.del, patch: vi.fn(), get: vi.fn() },
  extractErrorMessage: () => "Failed",
}));
vi.mock("./live", async (orig) => ({
  ...(await orig<typeof import("./live")>()),
  useApi: (path: string) => ({ data: mocks.resources[path] ?? [], loading: false, reload: vi.fn() }),
}));
afterEach(() => {
  mocks.resources = {};
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

const people = { me: { full_name: "Me" }, ada: { full_name: "Ada Lovelace" }, own: { full_name: "Olu Owner" } };

it("lets the owner add a connection and remove a member, never the owner", async () => {
  mocks.resources["/connections"] = [
    { sender_id: "me", receiver: { id: "grace", full_name: "Grace Hopper" } },
  ];
  vi.spyOn(window, "confirm").mockReturnValue(true);
  const onChange = vi.fn();
  render(
    <MembersPanel projectId="p" ids={["me", "ada"]} people={people} items={[]} ownerId="me" canManage onChange={onChange} />,
  );
  // The owner has no Remove button; the member has one.
  expect(screen.getAllByRole("button", { name: "Remove" })).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: "Remove" }));
  await waitFor(() => expect(mocks.del).toHaveBeenCalledWith("/projects/p/members/ada"));
  fireEvent.click(screen.getByRole("button", { name: /Add people/ }));
  const dialog = screen.getByRole("dialog");
  fireEvent.click(within(dialog).getByRole("button", { name: /Grace Hopper/ }));
  await waitFor(() => expect(mocks.post).toHaveBeenCalledWith("/projects/p/members", { user_id: "grace" }));
  expect(onChange).toHaveBeenCalledTimes(2);
});

it("lets a member leave but not manage others", async () => {
  vi.spyOn(window, "confirm").mockReturnValue(true);
  render(
    <MembersPanel projectId="p" ids={["own", "me", "ada"]} people={people} items={[]} ownerId="own" canManage={false} onChange={vi.fn()} />,
  );
  expect(screen.queryByRole("button", { name: /Add people/ })).toBeNull();
  expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Leave" }));
  await waitFor(() => expect(mocks.del).toHaveBeenCalledWith("/projects/p/members/me"));
});

it("creates a work item from its summary with Enter; the rest is optional", async () => {
  mocks.resources["/projects"] = [{ id: "p", title: "Design" }];
  mocks.resources["/projects/p"] = { project: { id: "p", title: "Design" }, tasks: [], member_ids: ["me"], people };
  render(<Projects initial="board" />);
  // An empty board has the first task's box ready.
  expect(screen.getByRole("textbox", { name: /New item in To do/ })).toBeTruthy();
  fireEvent.click(screen.getAllByRole("button", { name: /^Create$/ })[0]);
  const dialog = screen.getByRole("dialog");
  expect(within(dialog).getByText(/More details/)).toBeTruthy();
  fireEvent.change(within(dialog).getByLabelText("Summary"), { target: { value: "Sketch" } });
  fireEvent.submit(within(dialog).getByLabelText("Summary").closest("form")!);
  await waitFor(() =>
    expect(mocks.post).toHaveBeenCalledWith("/projects/tasks", expect.objectContaining({ project_id: "p", title: "Sketch" })),
  );
});

it("opens the recorded task among namesakes and leaves ambiguous history as text", () => {
  const title = "Check inventory";
  const items = toIssues({ tasks: [{ id: "first", title, created_at: "" }, { id: "second", title, created_at: "" }] });
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const event = { action: "TASK_CREATED", actor_id: "me", created_at: yesterday.toISOString() };
  mocks.resources["/projects/p/activity"] = [
    { ...event, id: "new", payload: { title, task_id: "second" } },
    { ...event, id: "old", payload: { title } },
  ];
  const open = vi.fn();
  render(<ActivityPanel projectId="p" people={people} items={items} onOpen={open} />);
  expect(screen.getByRole("heading", { name: "Yesterday" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: /Check inventory/ }));
  expect(open).toHaveBeenCalledWith("second");
});

it("names the person a member change is about", () => {
  mocks.resources["/projects/p/activity"] = [
    { id: "m", action: "MEMBER_ADDED", actor_id: "me", created_at: new Date().toISOString(), payload: { user_id: "ada" } },
  ];
  render(<ActivityPanel projectId="p" people={people} items={[]} onOpen={vi.fn()} bare />);
  expect(screen.queryByRole("heading", { name: "Activity" })).toBeNull();
  expect(screen.getByText(/added Ada Lovelace to the project/)).toBeVisible();
});
