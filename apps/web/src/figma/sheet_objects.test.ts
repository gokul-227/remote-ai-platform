import { expect, it } from "vitest";
import { aggregate, buildPivot, extractChartData, placePivot, type PivotSpec } from "./sheet_objects";

const sales = {
  A1: "Region",
  B1: "Product",
  C1: "Units",
  A2: "East",
  B2: "Pen",
  C2: "4",
  A3: "East",
  B3: "Ink",
  C3: "6",
  A4: "West",
  B4: "Pen",
  C4: "10",
  A5: "East",
  B5: "Pen",
  C5: "2",
};

it("extracts categories and series with headers", () => {
  const d = extractChartData(
    { A1: "Month", B1: "Sales", C1: "Cost", A2: "Jan", B2: "3", C2: "1", A3: "Feb", B3: "5" },
    "A1:C10",
  );
  expect(d.categories).toEqual(["Jan", "Feb"]);
  expect(d.series).toEqual([
    { name: "Sales", values: [3, 5] },
    { name: "Cost", values: [1, 0] },
  ]);
  expect(
    extractChartData({ A1: "x", B1: "y", C1: "z", A2: "a", B2: "1", C2: "2" }, "A1:C2", "pie").series,
  ).toHaveLength(1);
  expect(extractChartData({ A1: "x", B1: "y", A2: "2.5", B2: "1" }, "A1:B2", "scatter").xs).toEqual([2.5]);
  expect(() => extractChartData({ A1: "x", B1: "y", A2: "a", B2: "1" }, "A1:B2", "scatter")).toThrow("numeric x");
  expect(() => extractChartData({ A1: "x", B1: "y", A2: "a", B2: "oops" }, "A1:B2")).toThrow("not a number");
  expect(() => extractChartData({ A1: "x" }, "A1:A3")).toThrow("header row");
});

it("aggregates sum/count/average/min/max", () => {
  expect(aggregate([1, 2, 3], "sum", 3)).toBe(6);
  expect(aggregate([1, 2, 3], "count", 4)).toBe(4);
  expect(aggregate([1, 2, 3], "average", 3)).toBe(2);
  expect(aggregate([1, 2, 3], "min", 3)).toBe(1);
  expect(aggregate([1, 2, 3], "max", 3)).toBe(3);
  expect(aggregate([], "average", 0)).toBe(0);
});

it("builds a one-dimensional and a cross-tab pivot with grand totals", () => {
  expect(
    buildPivot(sales, { source: "A1:C5", rows: "Region", columns: "", values: "Units", agg: "sum" }).table,
  ).toEqual([
    ["Region", "Sum of Units"],
    ["East", "12"],
    ["West", "10"],
    ["Grand Total", "22"],
  ]);
  expect(
    buildPivot(sales, { source: "A1:C5", rows: "Region", columns: "Product", values: "Units", agg: "average" }).table,
  ).toEqual([
    ["Average of Units / Product", "Pen", "Ink", "Grand Total"],
    ["East", "3", "6", "4"],
    ["West", "10", "", "10"],
    ["Grand Total", "5.333333333", "6", "5.5"],
  ]);
  expect(
    buildPivot(sales, { source: "A1:C5", rows: "Product", columns: "", values: "Region", agg: "count" }).table[1],
  ).toEqual(["Pen", "3"]);
  expect(() => buildPivot(sales, { source: "A1:C5", rows: "Nope", columns: "", values: "Units", agg: "sum" })).toThrow(
    "not a header",
  );
});

it("places a pivot, refreshes it in place and refuses overlaps", () => {
  const spec: PivotSpec = {
    id: "p",
    source: "A1:C5",
    rows: "Region",
    columns: "",
    values: "Units",
    agg: "max",
    target: "E1",
  };
  const first = placePivot(sales, sales, spec);
  expect(first.cells.E2).toBe("East");
  expect(first.cells.F2).toBe("6");
  const changed = { ...first.cells, C3: "20" };
  const again = placePivot(changed, changed, { ...spec, area: first.area });
  expect(again.cells.F2).toBe("20");
  expect(() => placePivot(sales, sales, { ...spec, target: "B2" })).toThrow("overlap");
  expect(() => placePivot({ ...sales, F3: "x" }, sales, spec)).toThrow("overwrite F3");
});
