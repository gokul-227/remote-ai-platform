import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn() }));
vi.mock("@/lib/api", () => ({ default: mocks, extractErrorMessage: () => "Request failed" }));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "owner" } }) }));
import { Office, officeRange, sheetOperation, validateSheet } from "./rap_office";
const makeDoc = (kind: string, content: unknown, my_role = "OWNER") => ({
  id: "doc",
  title: "Test",
  kind,
  content,
  my_role,
  version: 1,
  updated_at: new Date().toISOString(),
});
const ribbon = (tab: string) => {
  const tabs = document.querySelector(".rap-of-tabs") as HTMLElement;
  fireEvent.click(within(tabs).getByRole("button", { name: tab }));
};
const sheetMenu = (sheet: string, item: string) => {
  fireEvent.click(screen.getByRole("button", { name: `Options for ${sheet}` }));
  return screen.getByRole("menuitem", { name: item });
};
beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  sessionStorage.setItem("rap-doc-id", "doc");
  mocks.post.mockResolvedValue({ data: { members: [{ name: "Ada" }], version: 1 } });
});
it("compacts duplicate selected rows without altering surrounding cells", () => {
  expect(
    sheetOperation({ A1: "x", B1: "1", A2: "x", B2: "1", A3: "y", B3: "2", C2: "Keep" }, "A1:B3", "duplicates"),
  ).toEqual({ A1: "x", B1: "1", A2: "y", B2: "2", C2: "Keep" });
  expect(() => sheetOperation({ A1: "=B1" }, "A1:A2", "duplicates")).toThrow("formulas");
});
it("splits into empty destinations and rejects invalid or oversized ranges", () => {
  expect(sheetOperation({ A1: "a|b|c" }, "A1", "split", "|")).toEqual({ A1: "a", B1: "b", C1: "c" });
  expect(() => sheetOperation({ A1: "a,b", B1: "keep" }, "A1", "split")).toThrow("overwrite");
  for (const range of ["B2:A1", "A0:B4", "A1:AZ5000", "A1:B2:C3"]) expect(() => officeRange(range)).toThrow();
});
it("validates numeric and list values", () => {
  expect(() => validateSheet({ A1: "oops" }, [{ range: "A1:A3", kind: "number", options: "" }])).toThrow("A1");
  expect(() => validateSheet({ A1: "Yes" }, [{ range: "A1", kind: "list", options: "Yes, No" }])).not.toThrow();
});
it("reads a legacy single-sheet document as Sheet1 and saves the tabbed shape", async () => {
  const doc = makeDoc("SHEET", {
    cells: { A1: "Dev", B1: "2" },
    cols: 3,
    rows: 60,
    custom: "keep",
    chart: "A1:B10",
  });
  mocks.get.mockResolvedValue({ data: doc });
  mocks.put.mockImplementation((_path, payload) => Promise.resolve({ data: { ...doc, ...payload, version: 2 } }));
  render(<Office />);
  expect(await screen.findByRole("tab", { name: "Sheet1" })).toHaveAttribute("aria-selected", "true");
  expect(screen.queryByRole("button", { name: "Chart category sums" })).not.toBeInTheDocument();
  ribbon("View");
  fireEvent.click(screen.getByRole("button", { name: "Freeze first row" }));
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(mocks.put).toHaveBeenCalled());
  const content = mocks.put.mock.calls[0][1].content;
  expect(mocks.put.mock.calls[0][1].expected_version).toBe(1);
  expect(content).toMatchObject({
    custom: "keep",
    cols: 3,
    sheets: [{ name: "Sheet1", cells: { A1: "Dev", B1: "2" }, freezeRow: true }],
  });
  expect(content).not.toHaveProperty("cells");
  expect(content).not.toHaveProperty("chart");
});
it("disables mutation for viewers", async () => {
  mocks.get.mockResolvedValue({
    data: makeDoc("SHEET", { cells: { A1: "Ops", B1: "4" }, cols: 3, rows: 60, freezeRow: true }, "VIEW"),
  });
  render(<Office />);
  await screen.findByRole("tab", { name: "Sheet1" });
  ribbon("View");
  expect(screen.getByRole("button", { name: "Unfreeze first row" })).toBeDisabled();
  ribbon("Data");
  expect(screen.getByRole("button", { name: "Text to columns" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Import .xlsx" })).toBeDisabled();
  expect(screen.queryByRole("button", { name: "Add sheet" })).not.toBeInTheDocument();
  expect(mocks.put).not.toHaveBeenCalled();
});
it("adds, renames, reorders and deletes sheet tabs with cross-sheet formulas", async () => {
  const doc = makeDoc("SHEET", { cells: { A1: "5" }, cols: 4, rows: 60 });
  mocks.get.mockResolvedValue({ data: doc });
  mocks.put.mockImplementation((_path, payload) => Promise.resolve({ data: { ...doc, ...payload, version: 2 } }));
  render(<Office />);
  fireEvent.click(await screen.findByRole("button", { name: "Add sheet" }));
  expect(screen.getByRole("tab", { name: "Sheet2" })).toHaveAttribute("aria-selected", "true");
  fireEvent.change(screen.getByLabelText("Cell contents"), { target: { value: "=Sheet1!A1*2" } });
  expect(screen.getAllByRole("gridcell")[0]).toHaveTextContent("10");
  fireEvent.click(screen.getByRole("tab", { name: "Sheet1" }));
  fireEvent.click(sheetMenu("Sheet1", "Rename sheet"));
  fireEvent.change(screen.getByLabelText("Sheet name"), { target: { value: "Data set" } });
  fireEvent.keyDown(screen.getByLabelText("Sheet name"), { key: "Enter" });
  fireEvent.click(sheetMenu("Data set", "Move sheet right"));
  expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Sheet2", "Data set"]);
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(mocks.put).toHaveBeenCalled());
  const sheets = mocks.put.mock.calls[0][1].content.sheets;
  expect(sheets.map((s: { name: string }) => s.name)).toEqual(["Sheet2", "Data set"]);
  expect(sheets[0].cells.A1).toBe("='Data set'!A1*2");
  fireEvent.click(screen.getByRole("tab", { name: "Sheet2" }));
  vi.spyOn(window, "confirm").mockReturnValueOnce(true);
  fireEvent.click(sheetMenu("Sheet2", "Delete sheet"));
  await waitFor(() => expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Data set"]));
  expect(sheetMenu("Data set", "Delete sheet")).toBeDisabled();
});
it("persists slide settings and reveals points with presenter notes", async () => {
  const doc = makeDoc("SLIDES", {
    custom: "keep",
    slides: [
      { title: "Intro", body: "First\nSecond", notes: "Speak slowly" },
      { title: "Next topic", body: "End" },
    ],
  });
  mocks.get.mockResolvedValue({ data: doc });
  mocks.put.mockImplementation((_path, payload) => Promise.resolve({ data: { ...doc, ...payload, version: 2 } }));
  render(<Office />);
  await screen.findByLabelText("Slide title");
  ribbon("Transitions");
  fireEvent.change(screen.getByLabelText("Transition"), { target: { value: "fade" } });
  fireEvent.change(screen.getByLabelText("Text animation"), { target: { value: "by-point" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(mocks.put).toHaveBeenCalledWith(
      "/documents/doc",
      expect.objectContaining({
        content: expect.objectContaining({
          custom: "keep",
          slides: expect.arrayContaining([
            expect.objectContaining({ transition: "fade", animation: "by-point", notes: "Speak slowly" }),
          ]),
        }),
      }),
    ),
  );
  fireEvent.click(screen.getByRole("button", { name: "Present" }));
  expect(screen.queryByText("First", { exact: true })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  expect(screen.getByText("First", { exact: true })).toBeInTheDocument();
  expect(screen.queryByText("Second", { exact: true })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Presenter view" }));
  expect(screen.getByText("Speak slowly")).toBeInTheDocument();
  expect(screen.getByText("Next topic")).toBeInTheDocument();
});
it("inserts a chart and a refreshing PivotTable from the Insert ribbon", async () => {
  const doc = makeDoc("SHEET", {
    cells: { A1: "Team", B1: "Hours", A2: "Dev", B2: "2", A3: "Ops", B3: "5" },
    cols: 6,
    rows: 60,
  });
  mocks.get.mockResolvedValue({ data: doc });
  mocks.put.mockImplementation((_path, payload) => Promise.resolve({ data: { ...doc, ...payload, version: 2 } }));
  render(<Office />);
  await screen.findByRole("tab", { name: "Sheet1" });
  ribbon("Insert");
  fireEvent.click(screen.getByRole("button", { name: "Chart" }));
  fireEvent.change(screen.getByLabelText("Chart type"), { target: { value: "line" } });
  fireEvent.change(screen.getByLabelText("Data range"), { target: { value: "A1:B3" } });
  fireEvent.change(screen.getByLabelText("Chart title"), { target: { value: "Hours" } });
  fireEvent.click(screen.getByRole("button", { name: "Insert chart" }));
  expect(screen.getByRole("figure", { name: "Chart Hours A1:B3" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "PivotTable" }));
  fireEvent.change(screen.getByLabelText("Source range"), { target: { value: "A1:B3" } });
  // Field dropdowns are built from the source's header row.
  expect(Array.from((screen.getByLabelText("Rows field") as HTMLSelectElement).options).map((o) => o.value)).toEqual([
    "",
    "Team",
    "Hours",
  ]);
  fireEvent.change(screen.getByLabelText("Rows field"), { target: { value: "Team" } });
  fireEvent.change(screen.getByLabelText("Values field"), { target: { value: "Hours" } });
  fireEvent.change(screen.getByLabelText("Place PivotTable"), { target: { value: "range" } });
  fireEvent.change(screen.getByLabelText("Target cell"), { target: { value: "D1" } });
  fireEvent.click(screen.getByRole("button", { name: "Insert PivotTable" }));
  // Editing the source refreshes the pivot.
  fireEvent.click(screen.getAllByRole("gridcell").find((c) => c.textContent === "5")!);
  fireEvent.change(screen.getByLabelText("Cell contents"), { target: { value: "6" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(mocks.put).toHaveBeenCalledWith(
      "/documents/doc",
      expect.objectContaining({
        content: expect.objectContaining({
          sheets: [
            expect.objectContaining({
              charts: [expect.objectContaining({ type: "line", range: "A1:B3", title: "Hours" })],
              pivots: [expect.objectContaining({ rows: "Team", target: "D1", source: "Sheet1!A1:B3" })],
              cells: expect.objectContaining({ D2: "Dev", E2: "2", D4: "Grand Total", E4: "8" }),
            }),
          ],
        }),
      }),
    ),
  );
});
it("places a new PivotTable on a new Pivot1 tab that tracks its source", async () => {
  const doc = makeDoc("SHEET", {
    cells: { A1: "Team", B1: "Hours", A2: "Dev", B2: "2", A3: "Ops", B3: "5", A4: "Dev", B4: "1" },
    cols: 6,
    rows: 60,
  });
  mocks.get.mockResolvedValue({ data: doc });
  render(<Office />);
  await screen.findByRole("tab", { name: "Sheet1" });
  ribbon("Insert");
  fireEvent.click(screen.getByRole("button", { name: "PivotTable" }));
  fireEvent.change(screen.getByLabelText("Source range"), { target: { value: "A1:B4" } });
  expect(screen.getByLabelText("Place PivotTable")).toHaveDisplayValue("New sheet (Pivot1)");
  fireEvent.change(screen.getByLabelText("Rows field"), { target: { value: "Team" } });
  fireEvent.change(screen.getByLabelText("Values field"), { target: { value: "Hours" } });
  fireEvent.click(screen.getByRole("button", { name: "Insert PivotTable" }));
  expect(screen.getByRole("tab", { name: "Pivot1" })).toHaveAttribute("aria-selected", "true");
  const text = () => screen.getAllByRole("gridcell").map((c) => c.textContent);
  expect(text().slice(0, 6)).toEqual(["Team", "Sum of Hours", "", "", "", ""]);
  expect(text()).toContain("Grand Total");
  expect(text()).toContain("8");
  fireEvent.click(screen.getByRole("tab", { name: "Sheet1" }));
  fireEvent.click(screen.getAllByRole("gridcell").find((c) => c.textContent === "5")!);
  fireEvent.change(screen.getByLabelText("Cell contents"), { target: { value: "15" } });
  fireEvent.click(screen.getByRole("tab", { name: "Pivot1" }));
  expect(text()).toContain("18");
});
it("starts a document from a template with its starter content", async () => {
  sessionStorage.removeItem("rap-doc-id");
  mocks.get.mockImplementation((path: string) =>
    Promise.resolve({ data: path === "/documents" ? [] : makeDoc("DOC", { type: "doc", content: [] }) }),
  );
  mocks.post.mockResolvedValue({ data: makeDoc("DOC", {}) });
  render(<Office initial="DOC" />);
  expect(screen.queryByRole("button", { name: /budget from template/i })).not.toBeInTheDocument();
  fireEvent.click(await screen.findByRole("button", { name: "New meeting notes from template" }));
  await waitFor(() => expect(mocks.post).toHaveBeenCalledWith("/documents", expect.anything()));
  const body = mocks.post.mock.calls[0][1];
  expect(body).toMatchObject({ kind: "DOC", title: "Meeting notes" });
  expect(body.content).toMatchObject({ type: "doc" });
});
it("undoes and repeats a change to a cell", async () => {
  mocks.get.mockResolvedValue({ data: makeDoc("SHEET", { cells: { A1: "5" }, cols: 3, rows: 20 }) });
  render(<Office />);
  fireEvent.change(await screen.findByLabelText("Cell contents"), { target: { value: "8" } });
  const first = () => screen.getAllByRole("gridcell")[0];
  expect(first()).toHaveTextContent("8");
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  expect(first()).toHaveTextContent("5");
  fireEvent.click(screen.getByRole("button", { name: "Redo" }));
  expect(first()).toHaveTextContent("8");
});

it("expands the gallery and sorts recent files within the ownership filter", async () => {
  sessionStorage.clear();
  window.location.hash = "#docs";
  mocks.get.mockResolvedValue({
    data: [
      { ...makeDoc("DOC", {}), id: "a", title: "Alpha", owner_id: "owner", updated_at: "2025-01-01" },
      { ...makeDoc("DOC", {}), id: "b", title: "Beta", owner_id: "owner", updated_at: "2025-02-01" },
      { ...makeDoc("DOC", {}, "VIEW"), id: "c", title: "Gamma", owner_id: "other", updated_at: "2025-03-01" },
    ],
  });
  render(<Office initial="DOC" />);
  const recent = within(await screen.findByRole("region", { name: "Recent files" }));
  await recent.findByRole("button", { name: "Open Gamma" });
  const names = () => recent.getAllByRole("button", { name: /^Open / }).map((b) => b.getAttribute("aria-label"));
  expect(names()).toEqual(["Open Gamma", "Open Beta", "Open Alpha"]);
  fireEvent.click(recent.getByRole("button", { name: "Owned by me" }));
  fireEvent.change(recent.getByLabelText("Sort recent files"), { target: { value: "name" } });
  expect(names()).toEqual(["Open Alpha", "Open Beta"]);
  fireEvent.click(screen.getByRole("button", { name: "All templates" }));
  expect(screen.getByRole("button", { name: "Show fewer" })).toHaveAttribute("aria-expanded", "true");
});

it("navigates grouped commands by keyboard and toggles the workspace bar", async () => {
  mocks.get.mockResolvedValue({ data: makeDoc("SHEET", { cells: {}, cols: 3, rows: 20 }) });
  render(<Office />);
  const bar = await screen.findByRole("button", { name: "Workplace apps" });
  expect(bar).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(bar);
  expect(bar).toHaveAttribute("aria-expanded", "true");
  const tabs = within(screen.getByRole("group", { name: "Ribbon tabs" }));
  fireEvent.keyDown(tabs.getByRole("button", { name: "Home" }), { key: "ArrowRight" });
  expect(tabs.getByRole("button", { name: "Insert" })).toHaveFocus();
  expect(screen.getByRole("toolbar", { name: "Insert tools" })).toBeInTheDocument();
});
