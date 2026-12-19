import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// v6 (D-35): the project overview counts tasks per status whatever case the API stores them in.

const detail = {
  project: {
    id: "p",
    title: "Website relaunch",
    description: "Relaunch",
    status: "CREATED",
    created_at: "2026-12-14T00:00:00Z",
    company_id: "c",
  },
  milestones: [],
  tasks: [
    { id: "1", status: "todo" },
    { id: "2", status: "todo" },
    { id: "3", status: "IN_PROGRESS" },
    { id: "4", status: "COMPLETED" },
  ],
  member_ids: ["u1", "u2"],
  people: {},
};
const workspace = {
  contracts: [],
  documents: [{ id: "d", title: "Brief", kind: "DOC" }],
  channels: [],
  meetings: [],
  limits: {},
};

vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("@/lib/api", () => ({ default: { post: vi.fn(), patch: vi.fn() }, extractErrorMessage: () => "" }));
vi.mock("./rap_collab", () => ({ ChannelView: () => null, Deliverables: () => null }));
vi.mock("./ProjectDemos", () => ({ ProjectDemos: () => null }));
vi.mock("./live", () => ({
  goRoute: vi.fn(),
  useApi: (path: string | null) => ({
    data: path === "/projects/p" ? detail : path === "/projects/p/workspace" ? workspace : null,
    loading: false,
    error: null,
    reload: vi.fn(),
  }),
}));

import { ProjectWorkspace } from "./ProjectWorkspace";

describe("project workspace overview", () => {
  it("counts lower-case statuses and shows progress and key figures", () => {
    render(<ProjectWorkspace projectId="p" items={[]} onOpen={() => {}} onChanged={() => {}} />);
    expect(screen.getByText("25% done")).toBeInTheDocument();
    const todo = screen.getByText("To do").closest("li")!;
    expect(within(todo).getByText("2")).toBeInTheDocument();
    const figures = screen.getByRole("group", { name: "Project at a glance" });
    expect(within(figures).getByText("Members").previousSibling).toHaveTextContent("2");
    expect(within(figures).getByText("Documents").previousSibling).toHaveTextContent("1");
  });
});
