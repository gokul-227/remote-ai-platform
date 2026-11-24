// @vitest-environment node
import { expect, it } from "vitest";
import { readBook } from "./sheet_book";
import { chartXml, exportWorkbook, importWorkbook } from "./sheet_xlsx";
import { readZip, writeZip } from "./sheet_zip";
import { extractChartData, type ChartSpec } from "./sheet_objects";

const chart = (type: ChartSpec["type"], range: string, title = "Hours"): ChartSpec => ({
  id: type,
  type,
  range,
  title,
  xLabel: "Team",
  yLabel: "Hours",
  legend: true,
});

const book = readBook({
  cols: 10,
  sheets: [
    {
      id: "a",
      name: "Data set",
      freezeRow: true,
      cells: { A1: "Team", B1: "Hours", A2: "Dev", B2: "2", A3: "Ops", B3: "5", C1: "Total", C2: "=SUM(B2:B3)" },
      charts: [chart("column", "A1:B3"), chart("pie", "A1:B3", "Share")],
    },
    {
      id: "b",
      name: "Summary",
      cells: { A1: "='Data set'!C2*2", A2: "note" },
      charts: [chart("line", "'Data set'!A1:B3", "")],
    },
  ],
});

it("round-trips a ZIP through the built-in reader and writer", async () => {
  const files = new Map([
    ["a.txt", new TextEncoder().encode("hello ".repeat(100))],
    ["dir/b.xml", new TextEncoder().encode("<x/>")],
  ]);
  const back = await readZip(await writeZip(files));
  expect([...back.keys()]).toEqual(["a.txt", "dir/b.xml"]);
  expect(new TextDecoder().decode(back.get("a.txt"))).toBe("hello ".repeat(100));
});

it("exports every tab with formulas and native charts, and imports them back", async () => {
  const bytes = await exportWorkbook(book);
  const files = await readZip(bytes);
  const text = (name: string) => new TextDecoder().decode(files.get(name));
  // Native chart parts, wired into the content types and both relationship chains.
  expect(text("xl/charts/chart1.xml")).toContain('<c:barChart><c:barDir val="col"/>');
  expect(text("xl/charts/chart1.xml")).toContain("<c:f>'Data set'!$B$2:$B$3</c:f>");
  expect(text("xl/charts/chart2.xml")).toContain("<c:pieChart>");
  expect(text("xl/charts/chart3.xml")).toContain("<c:lineChart>");
  expect(text("xl/charts/chart3.xml")).toContain("<c:f>'Data set'!$A$2:$A$3</c:f>");
  expect(text("[Content_Types].xml")).toContain('PartName="/xl/charts/chart3.xml"');
  expect(text("[Content_Types].xml")).toContain('PartName="/xl/drawings/drawing2.xml"');
  expect(text("xl/drawings/drawing1.xml").match(/<xdr:twoCellAnchor>/g)).toHaveLength(2);
  expect(text("xl/drawings/_rels/drawing1.xml.rels")).toContain('Target="../charts/chart2.xml"');
  expect(text("xl/worksheets/sheet1.xml")).toMatch(/<drawing r:id="rIdChart1"\/>/);
  expect(text("xl/worksheets/_rels/sheet1.xml.rels")).toContain("../drawings/drawing1.xml");

  // exceljs still opens the package, and our importer reads every tab.
  const tabs = await importWorkbook(bytes.slice().buffer, 10);
  expect(tabs.map((t) => t.name)).toEqual(["Data set", "Summary"]);
  expect(tabs[0].cells).toMatchObject({ A1: "Team", B3: "5", C2: "=SUM(B2:B3)" });
  expect(tabs[1].cells).toEqual({ A1: "='Data set'!C2*2", A2: "note" });
});

it("writes axis titles, scatter x values and bar direction in chart XML", () => {
  const cells = { A1: "x", B1: "y", A2: "1", B2: "3", A3: "2", B3: "4" };
  const scatter = chartXml(chart("scatter", "A1:B3"), extractChartData(cells, "A1:B3", "scatter"), "S", "A1:B3");
  expect(scatter).toContain("<c:xVal><c:numRef><c:f>S!$A$2:$A$3</c:f>");
  expect((scatter.match(/<c:valAx>/g) ?? []).length).toBe(2);
  const bar = chartXml(chart("bar", "A1:B3"), extractChartData(cells, "A1:B3", "bar"), "S", "A1:B3");
  expect(bar).toContain('<c:barDir val="bar"/>');
  expect(bar).toContain("<a:t>Team</a:t>");
  expect(bar).toContain("<a:t>Hours</a:t>");
});
