import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { DocEditor } from "./Docs";
import { SheetEditor } from "./Sheets";
import { SlidesEditor } from "./Slides";
import type { EditorProps, Kind } from "./model";

function props(kind: Kind, content: unknown, editable = true): EditorProps {
  return {
    doc: {
      id: "doc",
      title: "Test",
      owner_id: "owner",
      updated_at: "",
      kind,
      content,
      version: 1,
      my_role: editable ? "OWNER" : "VIEW",
    },
    editable,
    onChange: vi.fn(),
    openPanel: vi.fn(),
  };
}
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

it("keeps zoom working in web layout and restores printed page counts", async () => {
  render(
    <DocEditor
      {...props("DOC", { type: "doc", content: [{ type: "paragraph" }] })}
      dirty={false}
      onReviewed={vi.fn()}
      onProposalChange={vi.fn()}
    />,
  );
  await screen.findByText("Page 1 of 1");
  click("Switch to web layout");
  click("Zoom in");
  expect(document.querySelector<HTMLElement>(".rap-of-sheet")?.style.zoom).toBe("1.1");
  click("Switch to print layout");
  expect(screen.getByText("Page 1 of 1")).toBeInTheDocument();
});

it("marks the entire range selected and summarises a mix of text and one number", () => {
  const p = props("SHEET", { cells: { A1: "Price", B1: "42" }, cols: 3, rows: 30 });
  render(<SheetEditor {...p} />);
  const input = screen.getByLabelText("Name box");
  fireEvent.change(input, { target: { value: "A1:B1" } });
  fireEvent.keyDown(input, { key: "Enter" });
  expect(screen.getAllByRole("gridcell", { selected: true })).toHaveLength(2);
  for (const label of ["Count: 2", "Sum: 42", "Average: 42"]) expect(screen.getByText(label)).toBeInTheDocument();
  click("Layout");
  click("Fit selected columns");
  expect(p.onChange).toHaveBeenLastCalledWith(
    expect.objectContaining({ sheets: [expect.objectContaining({ widths: { 0: 58, 1: 40 } })] }),
  );
  click("Review");
  click("Show comments");
  expect(p.openPanel).toHaveBeenCalledWith("comments");
});

it("protects column layout for viewers", () => {
  render(<SheetEditor {...props("SHEET", { cells: {}, cols: 3, rows: 30 }, false)} />);
  click("Layout");
  expect(screen.getByRole("button", { name: "Fit selected columns" })).toBeDisabled();
});

it("returns from the slide sorter to the current notes and opens history from Review", () => {
  const p = props("SLIDES", { slides: [{ title: "Plan", body: "Today", notes: "Agenda" }] });
  render(<SlidesEditor {...p} />);
  click("View");
  click("Slide sorter");
  expect(screen.queryByLabelText("Speaker notes")).toBeNull();
  click("Review");
  click("Show version history");
  expect(p.openPanel).toHaveBeenCalledWith("versions");
  click("Notes");
  expect(screen.getByLabelText("Speaker notes")).toHaveValue("Agenda");
});

it("wraps keyboard focus inside the presenter and restores Present on Escape", () => {
  render(<SlidesEditor {...props("SLIDES", { slides: [{ title: "Plan", body: "Today" }] })} />);
  click("Present");
  const next = screen.getByRole("button", { name: "Next" });
  const exit = screen.getByRole("button", { name: "Exit (Esc)" });
  expect(next).toHaveFocus();
  fireEvent.keyDown(next, { key: "Tab", shiftKey: true });
  expect(exit).toHaveFocus();
  fireEvent.keyDown(exit, { key: "Tab" });
  expect(next).toHaveFocus();
  fireEvent.keyDown(next, { key: "Escape" });
  expect(screen.getByRole("button", { name: "Present" })).toHaveFocus();
});
