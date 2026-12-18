import { evaluateBook, renameSheetRefs, splitQualified, type Cells } from "./sheet_formula";
import { placePivot, type ChartSpec, type PivotSpec } from "./sheet_objects";

/* Workbook tabs for a sheet document. Stored in the document content as
 * `{ sheets: [{ id, name, cells, rows, charts, pivots, validation, freezeRow, freezeColumn }], cols }`,
 * so tabs share the document's versioning. Documents saved before tabs existed kept these keys at
 * the top level; `readBook` reads them as "Sheet1" and `writeBook` writes the new shape. */

export type SheetRule = { range: string; kind: "number" | "list"; options: string };
/** How a cell looks. Missing keys mean the default look. */
export type CellFormat = {
  b?: boolean;
  i?: boolean;
  u?: boolean;
  s?: boolean;
  color?: string;
  fill?: string;
  align?: "left" | "center" | "right";
  wrap?: boolean;
  border?: boolean;
  font?: string;
  size?: number;
  nf?: "number" | "currency" | "percent" | "text";
  /** Currency code for `nf: "currency"`. */
  cur?: string;
  /** Digits after the point. */
  dp?: number;
};
/** Colour cells of a range whose value meets a condition. */
export type ColorRule = { range: string; op: ">" | "<" | "=" | "contains"; value: string; color: string };
/** Rows of `range` (first row: headings) are hidden when their value in a column is listed. */
export type SheetFilter = { range: string; hide: Record<string, string[]> };
export type SheetTab = {
  id: string;
  name: string;
  cells: Cells;
  rows: number;
  charts?: ChartSpec[];
  pivots?: PivotSpec[];
  validation?: SheetRule[];
  freezeRow?: boolean;
  freezeColumn?: boolean;
  formats?: Record<string, CellFormat>;
  widths?: Record<string, number>;
  rules?: ColorRule[];
  filter?: SheetFilter;
  noGrid?: boolean;
};
export type Book = { sheets: SheetTab[]; cols: number; extra: Record<string, unknown> };

/** Per-tab keys that legacy single-sheet content kept at the top level. */
const TAB_KEYS = [
  "cells",
  "rows",
  "charts",
  "pivots",
  "validation",
  "freezeRow",
  "freezeColumn",
  "formats",
  "widths",
  "rules",
  "filter",
  "noGrid",
] as const;
/** Settings of the removed "category sums" tools; dropped on read. */
const RETIRED_KEYS = ["chart", "pivot"];
export const MAX_SHEETS = 50;

const newId = () => Math.random().toString(36).slice(2, 10);

function tabFrom(raw: any, name: string, id: string): SheetTab {
  const tab: SheetTab = {
    id,
    name,
    cells: { ...(raw?.cells ?? {}) },
    rows: Math.min(5000, Math.max(1, Number(raw?.rows ?? 100) || 100)),
  };
  for (const key of ["charts", "pivots", "validation", "rules"] as const)
    if (Array.isArray(raw?.[key])) tab[key] = raw[key];
  for (const key of ["formats", "widths", "filter"] as const)
    if (raw?.[key] && typeof raw[key] === "object" && !Array.isArray(raw[key])) tab[key] = raw[key];
  if (raw?.noGrid) tab.noGrid = true;
  if (raw?.freezeRow) tab.freezeRow = true;
  if (raw?.freezeColumn) tab.freezeColumn = true;
  return tab;
}

export function readBook(content: any): Book {
  const c = content ?? {};
  const extra: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(c))
    if (!(TAB_KEYS as readonly string[]).includes(k) && !RETIRED_KEYS.includes(k) && k !== "sheets" && k !== "cols")
      extra[k] = v;
  const cols = Math.min(Math.max(1, Number(c.cols ?? 26) || 26), 52);
  let sheets: SheetTab[];
  if (Array.isArray(c.sheets) && c.sheets.length) {
    const seen = new Set<string>();
    sheets = c.sheets.map((s: any, i: number) => {
      let name = String(s?.name ?? "").trim() || `Sheet${i + 1}`;
      while (seen.has(name.toUpperCase())) name = `${name} (${i + 1})`;
      seen.add(name.toUpperCase());
      return tabFrom(s, name, String(s?.id ?? "") || newId());
    });
  } else sheets = [tabFrom(c, "Sheet1", "sheet1")];
  return { sheets, cols, extra };
}

export function writeBook(book: Book): Record<string, unknown> {
  return { ...book.extra, cols: book.cols, sheets: book.sheets };
}

export function sheetNameError(name: string, sheets: SheetTab[], exceptId?: string): string {
  const n = name.trim();
  if (!n) return "Enter a sheet name.";
  if (n.length > 31) return "Sheet names can have up to 31 characters.";
  if (/[[\]:*?/\\]/.test(n) || n.startsWith("'") || n.endsWith("'"))
    return "Sheet names cannot contain [ ] : * ? / \\ or start or end with an apostrophe.";
  if (sheets.some((s) => s.id !== exceptId && s.name.toUpperCase() === n.toUpperCase()))
    return `A sheet named "${n}" already exists.`;
  return "";
}

export function nextSheetName(sheets: SheetTab[], prefix = "Sheet"): string {
  for (let n = 1; ; n++)
    if (!sheets.some((s) => s.name.toUpperCase() === `${prefix}${n}`.toUpperCase())) return `${prefix}${n}`;
}

export function addSheet(book: Book, name = nextSheetName(book.sheets), cells: Cells = {}): { book: Book; id: string } {
  if (book.sheets.length >= MAX_SHEETS) throw new Error(`A workbook can have up to ${MAX_SHEETS} sheets.`);
  const err = sheetNameError(name, book.sheets);
  if (err) throw new Error(err);
  const id = newId();
  return { book: { ...book, sheets: [...book.sheets, { id, name: name.trim(), cells, rows: 100 }] }, id };
}

const renameIn = (raw: string, from: string, to: string) => renameSheetRefs(raw, from, to);

/** Rename a tab and rewrite formulas, chart ranges and pivot sources that name it. */
export function renameSheet(book: Book, id: string, name: string): Book {
  const err = sheetNameError(name, book.sheets, id);
  if (err) throw new Error(err);
  const from = book.sheets.find((s) => s.id === id)?.name;
  if (from === undefined) return book;
  const to = name.trim();
  return {
    ...book,
    sheets: book.sheets.map((s) => {
      const cells: Cells = {};
      for (const [ref, raw] of Object.entries(s.cells))
        cells[ref] = raw.startsWith("=") ? renameIn(raw, from, to) : raw;
      return {
        ...s,
        name: s.id === id ? to : s.name,
        cells,
        charts: s.charts?.map((c) => ({ ...c, range: renameIn(c.range, from, to) })),
        pivots: s.pivots?.map((p) => ({ ...p, source: renameIn(p.source, from, to) })),
      };
    }),
  };
}

/** Delete a tab; formulas that referred to it then show #REF!, as in Excel. */
export function deleteSheet(book: Book, id: string): Book {
  if (book.sheets.length <= 1) throw new Error("A workbook needs at least one sheet.");
  return { ...book, sheets: book.sheets.filter((s) => s.id !== id) };
}

export function moveSheet(book: Book, id: string, delta: number): Book {
  const i = book.sheets.findIndex((s) => s.id === id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= book.sheets.length) return book;
  const sheets = [...book.sheets];
  [sheets[i], sheets[j]] = [sheets[j], sheets[i]];
  return { ...book, sheets };
}

export type BookValues = Record<string, Record<string, string>>;

export const bookValues = (book: Book): BookValues => evaluateBook(book.sheets);

/** Resolve a possibly qualified range ("Sheet2!A1:B3") against the tab it is used on. */
export function resolveRange(book: Book, values: BookValues, tab: SheetTab, raw: string) {
  const { sheet, range } = splitQualified(raw);
  const src = sheet === null ? tab : book.sheets.find((s) => s.name.toUpperCase() === sheet.toUpperCase());
  if (!src) throw new Error(`There is no sheet named "${sheet}".`);
  return { sheet: src, range, values: values[src.name] ?? {} };
}

/** Re-place every PivotTable so it tracks its source, which may be on another tab. */
export function refreshPivots(book: Book): Book {
  let current = book;
  for (const tab of book.sheets) {
    if (!tab.pivots?.length) continue;
    const pivots: PivotSpec[] = [];
    for (const p of tab.pivots) {
      const live = current.sheets.find((s) => s.id === tab.id)!;
      const values = bookValues(current);
      const src = resolveRange(current, values, live, p.source);
      const placed = placePivot(
        live.cells,
        src.values,
        { ...p, source: src.range },
        current.cols,
        live.rows,
        src.sheet.id === live.id,
      );
      pivots.push({ ...p, area: placed.area });
      current = {
        ...current,
        sheets: current.sheets.map((s) => (s.id === tab.id ? { ...s, cells: placed.cells } : s)),
      };
    }
    current = { ...current, sheets: current.sheets.map((s) => (s.id === tab.id ? { ...s, pivots } : s)) };
  }
  return current;
}
