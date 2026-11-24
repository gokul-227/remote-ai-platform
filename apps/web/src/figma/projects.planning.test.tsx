import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
const get = vi.fn(),
  post = vi.fn(),
  patch = vi.fn(),
  del = vi.fn();
vi.mock("@/lib/api", () => ({
  default: {
    get: (...a: unknown[]) => get(...a),
    post: (...a: unknown[]) => post(...a),
    patch: (...a: unknown[]) => patch(...a),
    delete: (...a: unknown[]) => del(...a),
  },
  extractErrorMessage: () => "Changed by someone else; reload",
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "owner", role: "COMPANY" } }) }));
vi.mock("./ProjectWorkspace", () => ({ ProjectWorkspace: () => null }));
vi.mock("./rap_collab", () => ({ SprintBar: () => null }));
import { ProjectSubItems, ProjectBurndown, ProjectReleases } from "./rap_projects";
const item = { id: "sub", title: "Write tests", completed: false, version: 4 };
const release = {
  id: "r",
  name: "v1",
  notes: "Notes",
  target_date: null,
  status: "PLANNED",
  version: 3,
  tasks: [{ id: "t", title: "Ship API", status: "COMPLETED" }],
  completed_tasks: 1,
  total_tasks: 1,
};
beforeEach(() => {
  vi.resetAllMocks();
  get.mockResolvedValue({ data: [] });
  post.mockResolvedValue({ data: {} });
  patch.mockResolvedValue({ data: {} });
  del.mockResolvedValue({ data: {} });
});
describe("project planning", () => {
  it("persists additions, completion, rename and removal using observed versions", async () => {
    get.mockResolvedValue({ data: [item] });
    const changed = vi.fn();
    render(<ProjectSubItems taskId="task" parentDone={false} onChange={changed} />);
    fireEvent.click(await screen.findByRole("checkbox", { name: "Complete Write tests" }));
    await waitFor(() =>
      expect(patch).toHaveBeenCalledWith("/projects/tasks/task/sub-items/sub", {
        title: "Write tests",
        completed: true,
        expected_version: 4,
      }),
    );
    await waitFor(() => expect(changed).toHaveBeenCalled());
    fireEvent.change(screen.getByLabelText("New sub-item"), { target: { value: "Check deployment" } });
    fireEvent.click(screen.getByRole("button", { name: "Add sub-item" }));
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith("/projects/tasks/task/sub-items", { title: "Check deployment" }),
    );
    await waitFor(() => expect(screen.getByRole("button", { name: "Remove" })).not.toBeDisabled());
    fireEvent.change(screen.getByLabelText("Sub-item title: Write tests"), { target: { value: "Integration tests" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(patch).toHaveBeenLastCalledWith("/projects/tasks/task/sub-items/sub", {
        title: "Integration tests",
        completed: false,
        expected_version: 4,
      }),
    );
    await waitFor(() => expect(screen.getByRole("button", { name: "Remove" })).not.toBeDisabled());
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    await waitFor(() =>
      expect(del).toHaveBeenCalledWith("/projects/tasks/task/sub-items/sub", { data: { expected_version: 4 } }),
    );
  });
  it("reports conflicts and keeps the server value", async () => {
    get.mockResolvedValue({ data: [item] });
    patch.mockRejectedValue(new Error("conflict"));
    render(<ProjectSubItems taskId="task" parentDone={false} onChange={vi.fn()} />);
    fireEvent.click(await screen.findByRole("checkbox", { name: "Complete Write tests" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Changed by someone else");
    expect(screen.getByRole("checkbox")).not.toBeChecked();
  });
  it("shows persisted burndown points and actual remaining hours", async () => {
    get.mockResolvedValue({
      data: {
        history_note: "Observed only",
        points: [
          {
            id: 1,
            observed_at: "2030-01-01T12:00:00Z",
            total_tasks: 5,
            remaining_tasks: 2,
            total_hours: 12,
            remaining_hours: 6,
            unestimated_tasks: 1,
          },
        ],
      },
    });
    render(<ProjectBurndown sprints={[{ id: "s", name: "Sprint 1", status: "ACTIVE" }]} />);
    expect(await screen.findByText("6 / 12h")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Remaining tasks over observation time" })).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith("/projects/sprints/s/burndown", expect.anything());
  });
  it("does not draw progress when no observations exist", async () => {
    get.mockResolvedValue({ data: { points: [], history_note: "Observed only" } });
    render(<ProjectBurndown sprints={[{ id: "s", name: "Sprint", status: "PLANNED" }]} />);
    expect(await screen.findByText(/No observations yet/)).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });
  it("creates persisted release scope and publishes with its version exactly once", async () => {
    get.mockResolvedValue({ data: { can_manage: true, releases: [release] } });
    render(<ProjectReleases projectId="p" tasks={release.tasks} />);
    fireEvent.click(await screen.findByRole("button", { name: "Create release" }));
    fireEvent.change(screen.getByLabelText("Release name"), { target: { value: "v2" } });
    fireEvent.click(screen.getByRole("checkbox", { name: /Ship API/ }));
    fireEvent.click(screen.getByRole("button", { name: "Save release" }));
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith("/projects/p/releases", {
        name: "v2",
        notes: "",
        target_date: null,
        task_ids: ["t"],
      }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Edit v1" }));
    fireEvent.click(screen.getByRole("button", { name: "Publish release" }));
    await waitFor(() =>
      expect(patch).toHaveBeenCalledWith("/projects/p/releases/r", {
        name: "v1",
        notes: "Notes",
        target_date: null,
        task_ids: ["t"],
        status: "RELEASED",
        expected_version: 3,
      }),
    );
    expect(patch).toHaveBeenCalledTimes(1);
  });
  it("lets members view releases without presenting owner controls", async () => {
    get.mockResolvedValue({ data: { can_manage: false, releases: [release] } });
    render(<ProjectReleases projectId="p" tasks={release.tasks} />);
    const section = await screen.findByRole("region", { name: "Project releases" });
    expect(await within(section).findByText("v1 · PLANNED")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Create release" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit v1" })).not.toBeInTheDocument();
  });
});
