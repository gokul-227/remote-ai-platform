import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BoardView, lanes } from "./Board";
import { toIssues } from "./kit";

const task = (id: string, more = {}) => ({ id, title: `Item ${id}`, created_at: "2026-12-01T00:00:00Z", ...more });
const rows = toIssues({
  tasks: [
    task("a", { status: "todo", milestone: "Checkout", priority: "critical" }),
    task("b", { status: "BLOCKED", assigned_user_id: "u" }),
    task("c", { status: "done" }),
  ],
  people: { u: { full_name: "Ada" } },
});

describe("boards", () => {
  it("reads older status and priority names", () => {
    expect(rows.map((r) => [r.key, r.column, r.priority])).toEqual([
      ["T-1", "todo", "URGENT"],
      ["T-2", "todo", "MEDIUM"],
      ["T-3", "done", "MEDIUM"],
    ]);
  });

  it("groups into swimlanes with the unnamed lane last", () => {
    expect(lanes(rows, "epic").map((l) => l.name)).toEqual(["Checkout", "No epic"]);
    expect(lanes(rows, "assignee").map((l) => l.name)).toEqual(["Ada", "Unassigned"]);
    expect(lanes(rows, "priority").map((l) => l.name)).toEqual(["Urgent", "Medium"]);
  });

  it("opens an item, and creates one straight into a column", async () => {
    const open = vi.fn();
    const create = vi.fn().mockResolvedValue(true);
    render(<BoardView rows={rows} by="none" onOpen={open} onStatus={vi.fn()} onCreate={create} onComplete={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Item a" }));
    expect(open).toHaveBeenCalledWith("a");
    fireEvent.click(screen.getAllByRole("button", { name: /^Create/ })[1]);
    const box = screen.getByRole("textbox");
    fireEvent.change(box, { target: { value: "New work" } });
    fireEvent.click(within(box.closest("form")!).getByRole("button", { name: /^(Create|Add)/ }));
    await waitFor(() => expect(create).toHaveBeenCalledWith("New work", "IN_PROGRESS"));
  });
});
