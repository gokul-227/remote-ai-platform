import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { IssueDialog } from "./IssueDialog";
import { projectKey, toIssues, type Detail } from "./kit";

vi.mock("../live", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../live")>()),
  useApi: () => ({ data: undefined, loading: false, reload: vi.fn() }),
}));

it("makes a short key from the project name", () => {
  expect(projectKey("Booking app relaunch")).toBe("BAR");
  expect(projectKey("Payments")).toBe("PAY");
  expect(projectKey("")).toBe("PRJ");
});

const detail: Detail = {
  project: { id: "p", title: "Booking app relaunch" },
  tasks: [{ id: "a", title: "Show prices", status: "TODO", created_at: "2026-12-01T00:00:00Z" }],
  people: { u: { full_name: "Ada" } },
  member_ids: ["u"],
};
const show = (activity: Parameters<typeof IssueDialog>[0]["activity"], onPatch = vi.fn()) => {
  const rows = toIssues(detail);
  render(
    <IssueDialog
      i={rows[0]}
      rows={rows}
      sprints={[]}
      detail={detail}
      activity={activity}
      canAssign={false}
      me={{ name: "Ada" }}
      subItems={null}
      onClose={vi.fn()}
      onOpen={vi.fn()}
      onPatch={onPatch}
      onComment={vi.fn()}
      onLink={vi.fn()}
      onWatch={vi.fn()}
    />,
  );
};

it("names the reporter from the activity log, and folds the details away", () => {
  show([
    {
      id: "1",
      actor_id: "u",
      action: "TASK_CREATED",
      payload: { title: "Show prices" },
      created_at: "2026-12-01T00:00:00Z",
    },
  ]);
  expect(screen.getByText("BAR-1")).toBeInTheDocument();
  expect(screen.getByText("Reporter").parentElement).toHaveTextContent("Ada");
  expect(screen.getByText(/Updated/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Details" }));
  expect(screen.queryByText("Reporter")).not.toBeInTheDocument();
});

it("says so when nobody is recorded as the reporter", () => {
  show([]);
  expect(screen.getByText("Not recorded")).toBeInTheDocument();
  expect(screen.queryByText(/Updated/)).not.toBeInTheDocument();
});

it("saves a chosen calendar date without waiting for focus to move", () => {
  const patch = vi.fn();
  show([], patch);
  fireEvent.change(screen.getByLabelText("Due date"), { target: { value: "2027-01-08" } });
  expect(patch).toHaveBeenCalledWith({ deadline: "2027-01-08T12:00:00Z" }, "Due date saved");
});
