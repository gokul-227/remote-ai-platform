import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn() }));
vi.mock("@/lib/api", () => ({
  default: m,
  extractErrorMessage: (e: { response?: { data?: { detail?: string } } }, f: string) => e?.response?.data?.detail ?? f,
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "u1", role: "COMPANY" } }) }));
import { FeedTopics } from "./FeedTopics";
import { JobPipeline } from "./JobPipeline";
import { OfferTask } from "./OfferTask";
import { PipelineStages, stageKey } from "./PipelineStages";
import { ProjectReports } from "./ProjectReports";

const serve = (routes: Record<string, unknown>) =>
  m.get.mockImplementation((url: string) =>
    url in routes ? Promise.resolve({ data: routes[url] }) : Promise.reject(new Error(url)),
  );
beforeEach(() => {
  for (const f of Object.values(m)) f.mockReset().mockResolvedValue({ data: {} });
});

describe("Pipeline stages", () => {
  const stages = [
    { key: "applied", label: "Applied" },
    { key: "screen", label: "Screening" },
    { key: "hired", label: "Hired" },
    { key: "rejected", label: "Rejected" },
  ];

  it("makes keys the API accepts", () => {
    expect(stageKey("2nd Interview!", [])).toBe("nd_interview");
    expect(stageKey("Hired", [])).toBe("hired_2");
    expect(stageKey("面接", ["stage"])).toBe("stage_2");
    expect(stageKey("A very long name for a stage", [])).toMatch(/^[a-z][a-z0-9_]{0,23}$/);
  });

  it("adds, reorders and saves the working stages only", async () => {
    const saved = vi.fn();
    render(<PipelineStages jobId="j1" stages={stages} onSaved={saved} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit stages" }));
    fireEvent.click(screen.getByRole("button", { name: "Add stage" }));
    expect(screen.getByRole("button", { name: "Save stages" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Name of stage 2"), { target: { value: "Test task" } });
    fireEvent.click(screen.getByRole("button", { name: "Move Test task earlier" }));
    fireEvent.click(screen.getByRole("button", { name: "Save stages" }));
    await waitFor(() => expect(saved).toHaveBeenCalled());
    expect(m.put).toHaveBeenCalledWith("/applications/jobs/j1/stages", {
      working: [
        { key: "test_task", label: "Test task" },
        { key: "screen", label: "Screening" },
      ],
    });
  });

  it("keeps the dialog open and says why a stage cannot go", async () => {
    m.put.mockRejectedValue({ response: { data: { detail: "Move the applications out of screen first." } } });
    render(<PipelineStages jobId="j1" stages={stages} onSaved={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit stages" }));
    fireEvent.click(screen.getByRole("button", { name: "Save stages" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Move the applications out of screen first.");
  });

  it("withdraws an unanswered invitation after asking", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    m.get.mockResolvedValue({
      data: {
        job_id: "j1",
        stages,
        cards: [{ application_id: "a1", full_name: "Ada", status: "INVITED", stage: "applied" }],
        closed: [],
      },
    });
    render(<JobPipeline jobId="j1" title="Writer" />);
    fireEvent.click(await screen.findByRole("button", { name: "Withdraw invitation to Ada" }));
    await waitFor(() => expect(m.post).toHaveBeenCalledWith("/applications/a1/cancel-invitation"));
  });
});

it("offers an open project task to a professional", async () => {
  serve({
    "/projects": [{ id: "p1", title: "Website" }],
    "/projects/p1": {
      tasks: [
        { id: "t1", title: "Design logo", status: "TODO", assigned_user_id: null },
        { id: "t2", title: "Taken", status: "TODO", assigned_user_id: "u5" },
        { id: "t3", title: "Finished", status: "COMPLETED", assigned_user_id: null },
      ],
    },
  });
  render(<OfferTask userId="u9" name="Ada" />);
  fireEvent.click(screen.getByRole("button", { name: "Offer a project task" }));
  fireEvent.change(await screen.findByLabelText("Project"), { target: { value: "p1" } });
  const task = await screen.findByLabelText("Task");
  expect(within(task).getAllByRole("option").map((o) => o.textContent)).toEqual(["Choose a task", "Design logo"]);
  fireEvent.change(task, { target: { value: "t1" } });
  fireEvent.click(screen.getByRole("button", { name: "Send offer to Ada" }));
  expect(await screen.findByRole("status")).toHaveTextContent("Offer sent for “Design logo”");
  expect(m.post).toHaveBeenCalledWith("/projects/tasks/t1/offers", { candidate_id: "u9" });
});

describe("Project reports", () => {
  const plan = {
    id: "r1",
    report_type: "PROJECT_PLAN",
    content: "Three weeks.",
    payload: { summary: "Three weeks.", tasks: [{ title: "Build", estimated_hours: 8 }, { title: "Test" }] },
    created_at: "2027-01-01T10:00:00Z",
  };

  it("shows a plan in plain lines and approves it onto an empty board", async () => {
    serve({ "/projects/p1/ai-report": [plan] });
    const approved = vi.fn();
    render(<ProjectReports projectId="p1" canPlan onApproved={approved} />);
    expect(await screen.findByText("Build · Estimated hours: 8")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Approve and add to the board" }));
    await waitFor(() => expect(approved).toHaveBeenCalled());
    expect(m.post).toHaveBeenCalledWith("/projects/p1/approve-plan");
  });

  it("writes a summary, and offers no plan once the board has work", async () => {
    serve({ "/projects/p1/ai-report": [plan] });
    render(<ProjectReports projectId="p1" canPlan={false} onApproved={() => {}} />);
    fireEvent.click(await screen.findByRole("button", { name: "Progress summary" }));
    await waitFor(() => expect(m.post).toHaveBeenCalledWith("/projects/p1/ai/progress-summary"));
    expect(screen.queryByRole("button", { name: /plan|Approve/ })).not.toBeInTheDocument();
  });
});

it("follows and stops following feed topics", async () => {
  serve({ "/social/topics": { topics: ["design"] } });
  const saved = vi.fn();
  render(<FeedTopics onSaved={saved} />);
  fireEvent.change(await screen.findByLabelText("Topic to follow"), { target: { value: "python, ai" } });
  fireEvent.click(screen.getByRole("button", { name: "Follow" }));
  await waitFor(() => expect(m.put).toHaveBeenCalledWith("/social/topics", { topics: ["design", "python", "ai"] }));
  await waitFor(() => expect(saved).toHaveBeenCalled());
  fireEvent.click(screen.getByRole("button", { name: "Stop following design" }));
  await waitFor(() => expect(m.put).toHaveBeenLastCalledWith("/social/topics", { topics: [] }));
});
