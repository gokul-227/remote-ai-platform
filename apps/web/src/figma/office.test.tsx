import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn() }));
vi.mock("@/lib/api", () => ({ default: mocks, extractErrorMessage: () => "Request failed" }));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "owner" } }) }));
import { Office, officeRange, sheetOperation, summarizeSheet, validateSheet } from "./rap_office";
const makeDoc = (kind: string, content: unknown, my_role = "OWNER") => ({
  id: "doc",
  title: "Test",
  kind,
  content,
  my_role,
  version: 1,
  updated_at: new Date().toISOString(),
});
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
it("validates numeric/list values and builds category sums", () => {
  expect(() => validateSheet({ A1: "oops" }, [{ range: "A1:A3", kind: "number", options: "" }])).toThrow("A1");
  expect(() => validateSheet({ A1: "Yes" }, [{ range: "A1", kind: "list", options: "Yes, No" }])).not.toThrow();
  expect(summarizeSheet({ A1: "Dev", B1: "2", A2: "Dev", B2: "3", A3: "Ops", B3: "-1" }, "A1:B3")).toEqual([
    { label: "Dev", value: 5 },
    { label: "Ops", value: -1 },
  ]);
  expect(() => summarizeSheet({ A1: "Dev", B1: "text" }, "A1:B2")).toThrow("numeric");
});
it("persists sheet tools and preserves existing metadata", async () => {
  const doc = makeDoc("SHEET", { cells: { A1: "Dev", B1: "2" }, cols: 3, rows: 60, custom: "keep" });
  mocks.get.mockResolvedValue({ data: doc });
  mocks.put.mockImplementation((_path, payload) => Promise.resolve({ data: { ...doc, ...payload, version: 2 } }));
  render(<Office />);
  fireEvent.click(await screen.findByRole("button", { name: "Freeze first row" }));
  fireEvent.click(screen.getByRole("button", { name: "Chart category sums" }));
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(mocks.put).toHaveBeenCalledWith(
      "/documents/doc",
      expect.objectContaining({
        expected_version: 1,
        content: expect.objectContaining({ freezeRow: true, chart: "A1:B10", custom: "keep" }),
      }),
    ),
  );
  expect(screen.getByRole("region", { name: "chart A1:B10" })).toHaveTextContent("Dev");
});
it("renders saved charts but disables mutation for viewers", async () => {
  mocks.get.mockResolvedValue({
    data: makeDoc(
      "SHEET",
      { cells: { A1: "Ops", B1: "4" }, cols: 3, rows: 60, freezeRow: true, chart: "A1:B10" },
      "VIEW",
    ),
  });
  render(<Office />);
  expect(await screen.findByRole("button", { name: "Unfreeze first row" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Text to columns" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Import .xlsx" })).toBeDisabled();
  expect(screen.getByRole("region", { name: "chart A1:B10" })).toHaveTextContent("Ops");
  expect(mocks.put).not.toHaveBeenCalled();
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
  fireEvent.change(await screen.findByLabelText("Transition"), { target: { value: "fade" } });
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
  fireEvent.click(await screen.findByRole("button", { name: "Chart" }));
  fireEvent.change(screen.getByLabelText("Chart type"), { target: { value: "line" } });
  fireEvent.change(screen.getByLabelText("Data range"), { target: { value: "A1:B3" } });
  fireEvent.change(screen.getByLabelText("Chart title"), { target: { value: "Hours" } });
  fireEvent.click(screen.getByRole("button", { name: "Insert chart" }));
  expect(screen.getByRole("figure", { name: "Chart Hours A1:B3" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "PivotTable" }));
  fireEvent.change(screen.getByLabelText("Source range"), { target: { value: "A1:B3" } });
  fireEvent.change(screen.getByLabelText("Rows field"), { target: { value: "Team" } });
  fireEvent.change(screen.getByLabelText("Values field"), { target: { value: "Hours" } });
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
          charts: [expect.objectContaining({ type: "line", range: "A1:B3", title: "Hours" })],
          pivots: [expect.objectContaining({ rows: "Team", target: "D1" })],
          cells: expect.objectContaining({ D2: "Dev", E2: "2", D4: "Grand Total", E4: "8" }),
        }),
      }),
    ),
  );
});
