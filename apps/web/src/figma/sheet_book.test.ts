import { expect, it } from "vitest";
import {
  addSheet,
  bookValues,
  deleteSheet,
  moveSheet,
  nextSheetName,
  readBook,
  refreshPivots,
  renameSheet,
  sheetNameError,
  writeBook,
  type Book,
} from "./sheet_book";
import { evaluateBook, quoteSheet, renameSheetRefs, splitQualified } from "./sheet_formula";
import { sourceHeaders } from "./sheet_objects";

it("reads legacy single-sheet content as Sheet1 and writes the tabbed shape", () => {
  const legacy = {
    cells: { A1: "1" },
    cols: 8,
    rows: 120,
    freezeRow: true,
    validation: [{ range: "A1", kind: "number", options: "" }],
    charts: [{ id: "c", type: "pie", range: "A1:B2", title: "", xLabel: "", yLabel: "", legend: true }],
    chart: "A1:B10",
    pivot: "A1:B10",
    custom: "keep",
  };
  const book = readBook(legacy);
  expect(book.cols).toBe(8);
  expect(book.sheets).toHaveLength(1);
  expect(book.sheets[0]).toMatchObject({ name: "Sheet1", cells: { A1: "1" }, rows: 120, freezeRow: true });
  expect(book.sheets[0].charts).toHaveLength(1);
  const saved = writeBook(book);
  expect(saved).toEqual({ custom: "keep", cols: 8, sheets: book.sheets });
  // The new shape reads back unchanged.
  expect(readBook(JSON.parse(JSON.stringify(saved)))).toEqual(book);
  // Empty/new documents from the API default.
  expect(readBook({ cells: {}, cols: 26, rows: 100 }).sheets[0].name).toBe("Sheet1");
  expect(readBook(null).sheets).toHaveLength(1);
  // Duplicate names in stored content are made unique.
  const dup = readBook({
    sheets: [
      { name: "A", cells: {} },
      { name: "a", cells: {} },
    ],
  });
  expect(dup.sheets.map((s) => s.name)).toEqual(["A", "a (2)"]);
});

it("adds, validates, renames, moves and deletes tabs", () => {
  let book: Book = readBook({ cells: { A1: "3" } });
  expect(nextSheetName(book.sheets)).toBe("Sheet2");
  const added = addSheet(book);
  book = added.book;
  book = { ...book, sheets: book.sheets.map((s) => (s.id === added.id ? { ...s, cells: { A1: "=Sheet1!A1+1" } } : s)) };
  expect(() => addSheet(book, "sheet1")).toThrow("already exists");
  expect(sheetNameError("a/b", book.sheets)).toMatch("cannot contain");
  expect(sheetNameError("x".repeat(32), book.sheets)).toMatch("31");
  book = renameSheet(book, book.sheets[0].id, "Q1 data");
  expect(book.sheets[1].cells.A1).toBe("='Q1 data'!A1+1");
  expect(bookValues(book).Sheet2.A1).toBe("4");
  book = moveSheet(book, added.id, -1);
  expect(book.sheets.map((s) => s.name)).toEqual(["Sheet2", "Q1 data"]);
  expect(moveSheet(book, added.id, -1)).toBe(book);
  book = deleteSheet(book, book.sheets[1].id);
  expect(bookValues(book).Sheet2.A1).toBe("#REF!");
  expect(() => deleteSheet(book, added.id)).toThrow("at least one");
});

it("evaluates cross-sheet references, ranges, quoting and cycles", () => {
  const out = evaluateBook([
    { name: "Sheet1", cells: { A1: "2", A2: "3", B1: "=Sheet2!A1*10" } },
    { name: "Sheet2", cells: { A1: "=SUM(Sheet1!A1:A2)", B1: "='My data'!A1", C1: "=sheet1!$A$2", D1: "=Nope!A1" } },
    { name: "My data", cells: { A1: "x", B1: "=Loop!A1" } },
    { name: "Loop", cells: { A1: "='My data'!B1" } },
  ]);
  expect(out.Sheet2.A1).toBe("5");
  expect(out.Sheet1.B1).toBe("50");
  expect(out.Sheet2.B1).toBe("x");
  expect(out.Sheet2.C1).toBe("3");
  expect(out.Sheet2.D1).toBe("#REF!");
  expect(out.Loop.A1).toBe("#CYCLE!");
  expect(quoteSheet("Sheet1")).toBe("Sheet1");
  expect(quoteSheet("My data")).toBe("'My data'");
  expect(quoteSheet("AB12")).toBe("'AB12'");
  expect(quoteSheet("Bob's")).toBe("'Bob''s'");
  expect(splitQualified("'Bob''s'!A1:B2")).toEqual({ sheet: "Bob's", range: "A1:B2" });
  expect(splitQualified("A1")).toEqual({ sheet: null, range: "A1" });
  expect(renameSheetRefs('=Old!A1&"Old!A1"&old!B2+Older!A1', "Old", "New one")).toBe(
    "='New one'!A1&\"Old!A1\"&'New one'!B2+Older!A1",
  );
});

it("refreshes a PivotTable placed on another tab from its qualified source", () => {
  const book = readBook({
    sheets: [
      { id: "s", name: "Sales", cells: { A1: "Team", B1: "Hours", A2: "Dev", B2: "2", A3: "Dev", B3: "=1+2" } },
      {
        id: "p",
        name: "Pivot1",
        cells: {},
        pivots: [
          { id: "x", source: "Sales!A1:B3", rows: "Team", columns: "", values: "Hours", agg: "sum", target: "A1" },
        ],
      },
    ],
  });
  const next = refreshPivots(book);
  expect(next.sheets[1].cells).toEqual({
    A1: "Team",
    B1: "Sum of Hours",
    A2: "Dev",
    B2: "5",
    A3: "Grand Total",
    B3: "5",
  });
  expect(next.sheets[1].pivots?.[0].area).toHaveLength(6);
});

it("offers the source header row as PivotTable fields", () => {
  const cells = { A1: "Region", B1: "", C1: "Units", D1: "Region", A2: "East", C2: "1" };
  expect(sourceHeaders(cells, "A1:D2")).toEqual(["Region", "Units"]);
  expect(sourceHeaders(cells, "Sheet1!A1:C2")).toEqual(["Region", "Units"]);
  expect(sourceHeaders(cells, "nonsense")).toEqual([]);
});
