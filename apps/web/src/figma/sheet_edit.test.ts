import { describe, expect, it } from "vitest";
import { FUNCTION_NAMES, evaluateAll } from "./sheet_formula";
import { readBook, writeBook, type SheetTab } from "./sheet_book";
import { ALL_FUNCTIONS } from "./office/sheet_functions";
import {
  autoSum,
  changeLines,
  copyCells,
  display,
  excelFormat,
  fillCells,
  fromExcelFormat,
  hiddenRows,
  nextValue,
  parseTable,
  pasteCells,
  rectOf,
  regionAround,
  ruleColor,
  setFormat,
  shiftRefs,
  sortCells,
  toTsv,
  totals,
} from "./sheet_edit";

const tab = (cells: Record<string, string>, more: Partial<SheetTab> = {}): SheetTab => ({
  id: "t",
  name: "Sheet1",
  cells,
  rows: 100,
  ...more,
});

describe("formulas", () => {
  it("looks up, counts and chooses", () => {
    const v = evaluateAll({
      A1: "Ana",
      B1: "10",
      A2: "Ben",
      B2: "0",
      A3: "ana",
      B3: "5",
      C1: '=SUMIF(A1:A3,"Ana",B1:B3)',
      C2: '=COUNTIF(B1:B3,">4")',
      C3: '=VLOOKUP("Ben",A1:B3,2,FALSE)',
      C4: '=IF(B2=0,"none",B1/B2)',
      C5: '=IFERROR(B1/B2,"n/a")',
      C6: '=INDEX(A1:B3,MATCH("Ben",A1:A3,0),1)',
      C7: "=MEDIAN(B1:B3)",
      C8: '=TEXTJOIN("-",TRUE,A1:A2)',
      C9: '=VLOOKUP("Zoe",A1:B3,2,FALSE)',
      C10: '=SUBSTITUTE("a-b-a","a","x")',
      C11: "=ROUNDUP(1.21,1)",
      C12: '=DAYS("2026-03-01","2026-02-01")',
      C13: '=COUNTIF(A1:A3,"*n*")',
      C14: "=IF(FALSE,1)",
    });
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14].map((n) => v[`C${n}`])).toEqual([
      "15",
      "2",
      "0",
      "none",
      "n/a",
      "Ben",
      "5",
      "Ana-Ben",
      "#N/A",
      "x-b-x",
      "1.3",
      "28",
      "3",
      "FALSE",
    ]);
  });
  it("still reports a broken formula", () => {
    const v = evaluateAll({ A1: "=IF(1", A2: "=IFERROR(1/0)", A3: "=IF(TRUE,1,2,3)" });
    expect(v).toEqual({ A1: "#ERROR!", A2: "#ERROR!", A3: "#ERROR!" });
  });
  it("describes every function it knows", () => {
    expect(ALL_FUNCTIONS.map((f) => f[0]).sort()).toEqual(
      [...FUNCTION_NAMES, "IF", "IFERROR"].filter((v, i, a) => a.indexOf(v) === i).sort(),
    );
  });
});

it("moves relative references only, and not inside text or other names", () => {
  expect(shiftRefs('=A1+$B$2+C$3&"A1"', 1, 2)).toBe('=B3+$B$2+D$3&"A1"');
  expect(shiftRefs("=SUM(A1:B2)+Sheet2!A1+'My data'!B2", 0, 1)).toBe("=SUM(A2:B3)+Sheet2!A2+'My data'!B3");
  expect(shiftRefs("=A1", 0, -1)).toBe("=#REF!");
  expect(shiftRefs("plain A1", 1, 1)).toBe("plain A1");
});

it("inserts and deletes rows and columns everywhere the sheet is used", () => {
  const book = readBook({
    cols: 5,
    sheets: [
      {
        id: "a",
        name: "Data",
        rows: 60,
        cells: { A1: "Head", A2: "1", A3: "2", A4: "=SUM(A2:A3)" },
        formats: { A3: { b: true } },
        widths: { 0: 120 },
        charts: [{ id: "c", type: "column", range: "A1:B3", title: "", xLabel: "", yLabel: "", legend: true }],
      },
      { id: "b", name: "Other", rows: 60, cells: { A1: "=Data!A3", A2: "=A3" } },
    ],
  });
  const more = changeLines(book, "a", "row", 2, 1);
  expect(more.sheets[0].cells).toEqual({ A1: "Head", A2: "1", A4: "2", A5: "=SUM(A2:A4)" });
  expect(more.sheets[0].formats).toEqual({ A4: { b: true } });
  expect(more.sheets[0].charts![0].range).toBe("A1:B4");
  expect(more.sheets[0].rows).toBe(61);
  expect(more.sheets[1].cells).toEqual({ A1: "=Data!A4", A2: "=A3" });
  const less = changeLines(book, "a", "row", 2, -1);
  expect(less.sheets[0].cells.A3).toBe("=SUM(A2:A2)");
  expect(less.sheets[1].cells.A1).toBe("=#REF!");
  const col = changeLines(book, "a", "col", 0, 1);
  expect(col.cols).toBe(6);
  expect(col.sheets[0].cells.B4).toBe("=SUM(B2:B3)");
  expect(col.sheets[0].widths).toEqual({ 1: 120 });
  expect(() => changeLines({ ...book, cols: 52 }, "a", "col", 0, 1)).toThrow("52 columns");
});

it("continues numbers, dates, days, names and formulas when filling", () => {
  expect([2, 3].map((n) => nextValue(["1", "3"], n, 0, 1))).toEqual(["5", "7"]);
  expect(nextValue(["5"], 3, 0, 1)).toBe("5");
  expect(nextValue(["2026-12-31"], 1, 0, 1)).toBe("2027-01-01");
  expect(nextValue(["Fri"], 2, 0, 1)).toBe("Sun");
  expect(nextValue(["Item 1"], 2, 0, 1)).toBe("Item 3");
  const t = fillCells(
    tab({ A1: "2", B1: "=A1*2" }, { formats: { B1: { b: true } } }),
    rectOf("B1"),
    rectOf("B1", "B3"),
  );
  expect(t.cells.B3).toBe("=A3*2");
  expect(t.formats!.B3).toEqual({ b: true });
});

it("copies, cuts and pastes with moved formulas, and reads text tables", () => {
  const t = tab({ A1: "1", B1: "=A1+1" });
  const clip = copyCells(t, { A1: "1", B1: "2" }, rectOf("A1", "B1"));
  expect(clip.text).toBe("1\t2");
  expect(pasteCells(t, rectOf("A3"), [], clip, 10).cells.B3).toBe("=A3+1");
  const cut = pasteCells(t, rectOf("A3"), [], { ...clip, cut: true }, 10).cells;
  expect(cut).toEqual({ A3: "1", B3: "=A1+1" });
  const rows = [
    ["a\tb", 'say "hi"'],
    ["", "2"],
  ];
  expect(parseTable(toTsv(rows))).toEqual(rows);
  expect(parseTable('x,"1,5"\r\ny,2\r\n', ",")).toEqual([
    ["x", "1,5"],
    ["y", "2"],
  ]);
  expect(() => pasteCells(t, rectOf("J1"), [["a", "b"]], null, 10)).toThrow("do not fit");
});

it("sorts with headings kept, blanks last, and filters rows", () => {
  const cells = { A1: "Name", B1: "Hours", A2: "Bo", B2: "10", A3: "Al", B3: "9", A4: "Cy" };
  const t = tab(cells);
  expect(regionAround(cells, "B2", 10, 100)).toEqual(rectOf("A1", "B4"));
  const s = sortCells(t, cells, rectOf("A1", "B4"), 1, false, true).cells;
  expect([s.A1, s.A2, s.A3, s.A4]).toEqual(["Name", "Al", "Bo", "Cy"]);
  expect([...hiddenRows({ range: "A1:B4", hide: { 0: ["Bo", "Cy"] } }, cells, 10, 100)]).toEqual([1, 3]);
});

it("shows number formats and colours, and round-trips them to Excel codes", () => {
  expect(display("1234.5", { nf: "number" })).toBe("1,234.50");
  expect(display("0.256", { nf: "percent", dp: 1 })).toBe("25.6%");
  expect(display("12", { nf: "currency", cur: "EUR" })).toBe("€12.00");
  expect(display("text", { nf: "currency" })).toBe("text");
  for (const f of [
    { nf: "percent", dp: 1 },
    { nf: "currency", cur: "GBP", dp: 2 },
    { nf: "number", dp: 0 },
  ] as const)
    expect(fromExcelFormat(excelFormat(f))).toEqual(f);
  expect(setFormat({ A1: { b: true, i: true } }, rectOf("A1"), { b: false })).toEqual({ A1: { i: true } });
  const rules = [{ range: "A1:A5", op: ">" as const, value: "5", color: "#f00" }];
  expect([ruleColor(rules, "A2", "6"), ruleColor(rules, "A2", "5"), ruleColor(rules, "B2", "6")]).toEqual([
    "#f00",
    undefined,
    undefined,
  ]);
});

it("adds totals where Excel would", () => {
  const v = { A1: "Head", A2: "1", A3: "2", B2: "4" };
  expect(autoSum(v, rectOf("A4"))).toEqual({ A4: "=SUM(A2:A3)" });
  expect(autoSum(v, rectOf("C2"))).toEqual({ C2: "=SUM(A2:B2)" });
  expect(autoSum(v, rectOf("A2", "B3"))).toEqual({ A4: "=SUM(A2:A3)", B4: "=SUM(B2:B3)" });
  expect(autoSum(v, rectOf("F9"))).toBeNull();
  expect(totals(v, rectOf("A1", "B3"))).toMatchObject({ count: 4, numbers: 3, sum: 7, min: 1, max: 4 });
});

it("keeps the new sheet settings when a workbook is saved and read", () => {
  const sheet = {
    id: "a",
    name: "S",
    rows: 60,
    cells: {},
    formats: { A1: { b: true } },
    widths: { 0: 80 },
    rules: [{ range: "A1", op: ">", value: "1", color: "#fff" }],
    filter: { range: "A1:B2", hide: {} },
    noGrid: true,
  };
  expect(writeBook(readBook({ cols: 5, sheets: [sheet] })).sheets).toEqual([sheet]);
});
