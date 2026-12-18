import { colIndex, colName, parseRef, splitQualified, type Cells } from "./sheet_formula";
import type { Book, CellFormat, ColorRule, SheetFilter, SheetTab } from "./sheet_book";

/* Editing steps for Sheets that do not depend on the screen: ranges, number formats, filling,
 * copy and paste, sorting, filtering, and inserting or deleting rows and columns. */

export type Rect = { r0: number; c0: number; r1: number; c1: number };
export const at = (c: number, r: number) => `${colName(c)}${r + 1}`;
export const rectOf = (a: string, b = a): Rect => {
  const [p, q] = [parseRef(a)!, parseRef(b)!];
  return { r0: Math.min(p.r, q.r), c0: Math.min(p.c, q.c), r1: Math.max(p.r, q.r), c1: Math.max(p.c, q.c) };
};
export const rangeName = (x: Rect) =>
  x.r0 === x.r1 && x.c0 === x.c1 ? at(x.c0, x.r0) : `${at(x.c0, x.r0)}:${at(x.c1, x.r1)}`;
export const parseRange = (raw: string, cols: number, rows: number): Rect | null => {
  const [a, b] = raw.trim().toUpperCase().split(":");
  if (!parseRef(a ?? "") || (b !== undefined && !parseRef(b))) return null;
  const x = rectOf(a, b ?? a);
  return x.c1 < cols && x.r1 < rows && x.r0 >= 0 ? x : null;
};
export function* refs(x: Rect) {
  for (let r = x.r0; r <= x.r1; r++) for (let c = x.c0; c <= x.c1; c++) yield at(c, r);
}

/** The block of filled cells around a cell, as Excel picks for sorting and filtering. */
export function regionAround(cells: Cells, ref: string, cols: number, rows: number): Rect {
  const p = parseRef(ref)!;
  const x: Rect = { r0: p.r, c0: p.c, r1: p.r, c1: p.c };
  const rowHas = (r: number) => {
    for (let c = Math.max(0, x.c0 - 1); c <= Math.min(cols - 1, x.c1 + 1); c++) if (cells[at(c, r)]) return true;
    return false;
  };
  const colHas = (c: number) => {
    for (let r = Math.max(0, x.r0 - 1); r <= Math.min(rows - 1, x.r1 + 1); r++) if (cells[at(c, r)]) return true;
    return false;
  };
  for (let grew = true; grew;) {
    grew = false;
    if (x.r0 > 0 && rowHas(x.r0 - 1)) (x.r0--, (grew = true));
    if (x.r1 < rows - 1 && rowHas(x.r1 + 1)) (x.r1++, (grew = true));
    if (x.c0 > 0 && colHas(x.c0 - 1)) (x.c0--, (grew = true));
    if (x.c1 < cols - 1 && colHas(x.c1 + 1)) (x.c1++, (grew = true));
  }
  return x;
}

/* ---------------- Number formats ---------------- */

const isNumber = (v: string) => v.trim() !== "" && !Number.isNaN(Number(v));
export function display(v: string, f?: CellFormat): string {
  if (!f?.nf || f.nf === "text" || !isNumber(v)) {
    if (f?.dp !== undefined && f.nf !== "text" && isNumber(v)) return Number(v).toFixed(f.dp);
    return v;
  }
  const dp = f.dp ?? (f.nf === "percent" ? 0 : 2);
  const n = Number(v);
  const digits = { minimumFractionDigits: dp, maximumFractionDigits: dp };
  if (f.nf === "percent") return `${(n * 100).toLocaleString("en-US", digits)}%`;
  if (f.nf === "currency") return n.toLocaleString("en-US", { style: "currency", currency: f.cur ?? "USD", ...digits });
  return n.toLocaleString("en-US", digits);
}
export const CURRENCIES = ["USD", "EUR", "GBP", "INR", "CHF", "CAD", "AUD", "SGD", "JPY", "ZAR", "NGN", "KES"];
const SYMBOL: Record<string, string> = { USD: "$", EUR: "€", GBP: "£", INR: "₹", JPY: "¥" };
/** The same format written the Excel way. */
export function excelFormat(f: CellFormat): string | undefined {
  const dp = f.dp ?? (f.nf === "percent" ? 0 : 2);
  const point = dp ? `.${"0".repeat(dp)}` : "";
  if (f.nf === "percent") return `0${point}%`;
  if (f.nf === "currency") return `"${SYMBOL[f.cur ?? "USD"] ?? `${f.cur} `}"#,##0${point}`;
  if (f.nf === "number") return `#,##0${point}`;
  if (f.nf === "text") return "@";
  return f.dp === undefined ? undefined : `0${point}`;
}
export function fromExcelFormat(code: string | undefined): CellFormat {
  if (!code || code === "General") return {};
  if (code === "@") return { nf: "text" };
  const dp = /\.(0+)/.exec(code)?.[1].length ?? 0;
  if (code.includes("%")) return { nf: "percent", dp };
  const symbol = Object.entries(SYMBOL).find(([, s]) => code.includes(s));
  if (symbol) return { nf: "currency", cur: symbol[0], dp };
  return /[#,]/.test(code) ? { nf: "number", dp } : /^0/.test(code) ? { dp } : {};
}
export function setFormat(
  formats: Record<string, CellFormat> | undefined,
  x: Rect,
  patch: Partial<CellFormat> | null,
): Record<string, CellFormat> {
  const next = { ...formats };
  for (const ref of refs(x)) {
    const merged = patch
      ? Object.fromEntries(Object.entries({ ...next[ref], ...patch }).filter(([, v]) => v !== undefined && v !== false))
      : {};
    if (Object.keys(merged).length) next[ref] = merged;
    else delete next[ref];
  }
  return next;
}

/* ---------------- References inside formulas ---------------- */

const REF =
  /((?:'(?:[^']|'')+'|[A-Za-z_][A-Za-z0-9_.]*)!)?(\$?)([A-Za-z]{1,3})(\$?)(\d{1,6})(?::(\$?)([A-Za-z]{1,3})(\$?)(\d{1,6}))?(?![A-Za-z0-9_(!])/g;
type Part = { c$: string; c: number; r$: string; r: number };
/** Rewrite every reference in a formula. Text in quotes and names such as LOG10( are left alone. */
function mapRefs(formula: string, fn: (sheet: string | null, a: Part, b: Part | null) => string): string {
  if (!formula.startsWith("=")) return formula;
  return formula
    .split(/("[^"]*")/)
    .map((piece, i) =>
      i % 2
        ? piece
        : piece.replace(REF, (m, sheet, a$, ac, ar$, ar, b$, bc, br$, br, offset: number, whole: string) => {
            if (offset > 0 && /[A-Za-z0-9_.$]/.test(whole[offset - 1])) return m;
            const a = { c$: a$, c: colIndex(ac.toUpperCase()), r$: ar$, r: Number(ar) - 1 };
            const b = bc ? { c$: b$, c: colIndex(bc.toUpperCase()), r$: br$, r: Number(br) - 1 } : null;
            return fn(sheet ?? null, a, b);
          }),
    )
    .join("");
}
const write = (p: Part) => `${p.c$}${colName(p.c)}${p.r$}${p.r + 1}`;

/** Move relative references, as when a formula is copied or filled. $ keeps a part fixed. */
export function shiftRefs(formula: string, dc: number, dr: number): string {
  const move = (p: Part): Part | null => {
    const n = { ...p, c: p.c$ ? p.c : p.c + dc, r: p.r$ ? p.r : p.r + dr };
    return n.c < 0 || n.r < 0 ? null : n;
  };
  return mapRefs(formula, (sheet, a, b) => {
    const [x, y] = [move(a), b && move(b)];
    if (!x || (b && !y)) return "#REF!";
    return `${sheet ?? ""}${write(x)}${y ? `:${write(y)}` : ""}`;
  });
}

type Axis = "row" | "col";
/** New position of a line after `n` lines are inserted (or deleted when negative) at `i`; null when it is gone. */
const moved = (v: number, i: number, n: number): number | null =>
  n > 0 ? (v >= i ? v + n : v) : v < i ? v : v < i - n ? null : v + n;

function shiftSpan(a: Part, b: Part, axis: Axis, i: number, n: number): [Part, Part] | null {
  const k = axis === "row" ? "r" : "c";
  let lo = moved(a[k], i, n);
  let hi = moved(b[k], i, n);
  if (lo === null && hi === null) return null;
  if (lo === null) lo = i;
  if (hi === null) hi = i - 1;
  return hi < lo
    ? null
    : [
        { ...a, [k]: lo },
        { ...b, [k]: hi },
      ];
}
const shiftRange = (raw: string, axis: Axis, i: number, n: number): string | null => {
  const [p, q] = raw.toUpperCase().split(":");
  const [x, y] = [parseRef(p), parseRef(q ?? p)];
  if (!x || !y) return raw;
  const s = shiftSpan({ ...x, c$: "", r$: "" }, { ...y, c$: "", r$: "" }, axis, i, n);
  return s && (q === undefined ? write(s[0]) : `${write(s[0])}:${write(s[1])}`);
};

/** Insert (n > 0) or delete (n < 0) rows or columns, keeping formulas, formats, charts and rules in step. */
export function changeLines(book: Book, tabId: string, axis: Axis, i: number, n: number): Book {
  const target = book.sheets.find((s) => s.id === tabId)!;
  const is = (sheet: string | null, on: SheetTab) =>
    sheet === null ? on.id === tabId : splitQualified(`${sheet}A1`).sheet?.toUpperCase() === target.name.toUpperCase();
  const limit = axis === "row" ? 5000 : 52;
  const size = axis === "row" ? target.rows : book.cols;
  if (n > 0 && size + n > limit)
    throw new Error(axis === "row" ? "A sheet can have up to 5,000 rows." : "A sheet can have up to 52 columns.");
  if (n < 0 && size + n < 1) throw new Error("A sheet needs at least one row and one column.");
  const key = (ref: string) => {
    const p = parseRef(ref);
    if (!p) return null;
    const v = moved(axis === "row" ? p.r : p.c, i, n);
    return v === null ? null : axis === "row" ? at(p.c, v) : at(v, p.r);
  };
  const remap = <T>(o: Record<string, T> | undefined): Record<string, T> => {
    const out: Record<string, T> = {};
    for (const [ref, v] of Object.entries(o ?? {})) {
      const k = key(ref);
      if (k) out[k] = v;
    }
    return out;
  };
  const formula = (raw: string, on: SheetTab) =>
    mapRefs(raw, (sheet, a, b) => {
      const same = `${sheet ?? ""}${write(a)}${b ? `:${write(b)}` : ""}`;
      if (!is(sheet, on)) return same;
      const s = shiftSpan(a, b ?? a, axis, i, n);
      return s ? `${sheet ?? ""}${write(s[0])}${b ? `:${write(s[1])}` : ""}` : "#REF!";
    });
  const named = (raw: string, on: SheetTab): string | null => {
    const q = splitQualified(raw);
    if (q.sheet === null ? on.id !== tabId : q.sheet.toUpperCase() !== target.name.toUpperCase()) return raw;
    const r = shiftRange(q.range, axis, i, n);
    return r && raw.trim().slice(0, raw.trim().length - q.range.length) + r;
  };
  const sheets = book.sheets.map((s) => {
    const mine = s.id === tabId;
    const cells: Cells = {};
    for (const [ref, raw] of Object.entries(mine ? remap(s.cells) : s.cells)) cells[ref] = formula(raw, s);
    const next: SheetTab = { ...s, cells };
    if (s.charts) next.charts = s.charts.map((c) => ({ ...c, range: named(c.range, s) ?? c.range }));
    if (s.pivots)
      next.pivots = s.pivots.flatMap((p) => {
        const source = named(p.source, s);
        const to = mine ? key(p.target.toUpperCase()) : p.target;
        return source && to
          ? [{ ...p, source, target: to, area: mine ? p.area?.flatMap((x) => key(x) ?? []) : p.area }]
          : [];
      });
    if (!mine) return next;
    if (s.formats) next.formats = remap(s.formats);
    if (s.validation)
      next.validation = s.validation.flatMap((v) => {
        const range = shiftRange(v.range, axis, i, n);
        return range ? [{ ...v, range }] : [];
      });
    if (s.rules)
      next.rules = s.rules.flatMap((v) => {
        const range = shiftRange(v.range, axis, i, n);
        return range ? [{ ...v, range }] : [];
      });
    if (s.filter) {
      const range = shiftRange(s.filter.range, axis, i, n);
      const hide: Record<string, string[]> = {};
      for (const [c, v] of Object.entries(s.filter.hide)) {
        const to = axis === "col" ? moved(Number(c), i, n) : Number(c);
        if (to !== null) hide[to] = v;
      }
      next.filter = range ? { range, hide } : undefined;
    }
    if (axis === "row") next.rows = s.rows + n;
    else if (s.widths) {
      const widths: Record<string, number> = {};
      for (const [c, w] of Object.entries(s.widths)) {
        const to = moved(Number(c), i, n);
        if (to !== null) widths[to] = w;
      }
      next.widths = widths;
    }
    return next;
  });
  return { ...book, cols: axis === "col" ? book.cols + n : book.cols, sheets };
}

/* ---------------- Fill, copy and paste ---------------- */

const LISTS = [
  ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
  [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ],
].flatMap((l) => [l, l.map((x) => x.slice(0, 3))]);

/** What comes `n` steps after the given cells: counts, dates, days and months continue; formulas move along. */
export function nextValue(src: string[], n: number, dc: number, dr: number): string {
  const len = src.length;
  const raw = src[((n % len) + len) % len];
  const laps = Math.floor(n / len) * len;
  if (raw.startsWith("=")) return shiftRefs(raw, dc * laps, dr * laps);
  if (len > 1 && src.every(isNumber)) {
    const v = src.map(Number);
    const step = (v[len - 1] - v[0]) / (len - 1);
    return String(Math.round((v[0] + step * n) * 1e10) / 1e10);
  }
  if (src.every((v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)))) {
    const days = src.map((v) => Date.parse(v) / 86_400_000);
    const step = len > 1 ? (days[len - 1] - days[0]) / (len - 1) : 1;
    return new Date(Math.round(days[0] + step * n) * 86_400_000).toISOString().slice(0, 10);
  }
  for (const list of LISTS) {
    const p = list.findIndex((x) => x.toLowerCase() === src[0].toLowerCase());
    if (p < 0) continue;
    const q = len > 1 ? list.findIndex((x) => x.toLowerCase() === src[1].toLowerCase()) : p + 1;
    if (q < 0) continue;
    return list[(((p + (q - p) * n) % list.length) + list.length) % list.length];
  }
  const m = /^(.*\D)(\d{1,9})$/.exec(raw);
  if (m) {
    const step = len > 1 ? laps / len : n;
    return `${m[1]}${Math.max(0, Number(m[2]) + step)}`;
  }
  return raw;
}

/** Continue `from` over `to` (which contains it), down, up, left or right. */
export function fillCells(tab: SheetTab, from: Rect, to: Rect): Pick<SheetTab, "cells" | "formats"> {
  const cells = { ...tab.cells };
  const formats = { ...tab.formats };
  const down = to.r0 !== from.r0 || to.r1 !== from.r1;
  const [a0, a1, b0, b1] = down ? [from.r0, from.r1, from.c0, from.c1] : [from.c0, from.c1, from.r0, from.r1];
  const [t0, t1] = down ? [to.r0, to.r1] : [to.c0, to.c1];
  const ref = (a: number, b: number) => (down ? at(b, a) : at(a, b));
  const len = a1 - a0 + 1;
  for (let b = b0; b <= b1; b++) {
    const src = Array.from({ length: len }, (_, k) => tab.cells[ref(a0 + k, b)] ?? "");
    for (let a = t0; a <= t1; a++) {
      if (a >= a0 && a <= a1) continue;
      const n = a - a0;
      const v = nextValue(src, n, down ? 0 : 1, down ? 1 : 0);
      if (v === "") delete cells[ref(a, b)];
      else cells[ref(a, b)] = v;
      const f = tab.formats?.[ref(a0 + (((n % len) + len) % len), b)];
      if (f) formats[ref(a, b)] = f;
      else delete formats[ref(a, b)];
    }
  }
  return { cells, formats };
}

export type Clip = { text: string; from: Rect; cells: string[][]; formats: (CellFormat | undefined)[][]; cut: boolean };
export const toTsv = (rows: string[][]) =>
  rows.map((r) => r.map((v) => (/[\t\n"]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)).join("\t")).join("\n");

/** Read text copied from a spreadsheet (tabs) or a .csv file (commas), with quoted cells. */
export function parseTable(text: string, sep = "\t"): string[][] {
  const rows: string[][] = [[]];
  let v = "";
  let quoted = false;
  const s = text.replace(/\r\n?/g, "\n");
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch !== '"') v += ch;
      else if (s[i + 1] === '"') ((v += '"'), i++);
      else quoted = false;
    } else if (ch === '"' && v === "") quoted = true;
    else if (ch === sep) (rows[rows.length - 1].push(v), (v = ""));
    else if (ch === "\n") (rows[rows.length - 1].push(v), rows.push([]), (v = ""));
    else v += ch;
  }
  rows[rows.length - 1].push(v);
  const last = rows[rows.length - 1];
  if (rows.length > 1 && last.length === 1 && last[0] === "") rows.pop();
  return rows;
}
export function copyCells(tab: SheetTab, values: Cells, x: Rect, cut = false): Clip {
  const row = <T>(f: (ref: string) => T) =>
    Array.from({ length: x.r1 - x.r0 + 1 }, (_, r) =>
      Array.from({ length: x.c1 - x.c0 + 1 }, (_, c) => f(at(x.c0 + c, x.r0 + r))),
    );
  const formats = row((ref) => tab.formats?.[ref]);
  return {
    text: toTsv(row((ref) => display(values[ref] ?? "", tab.formats?.[ref]))),
    from: x,
    cells: row((ref) => tab.cells[ref] ?? ""),
    formats,
    cut,
  };
}
/** Paste at the top left of `to`. A clip copied in this sheet keeps formulas and formats; one cell fills the range. */
export function pasteCells(tab: SheetTab, to: Rect, data: string[][], clip: Clip | null, cols: number) {
  const cells = { ...tab.cells };
  const formats = { ...tab.formats };
  if (clip?.cut) for (const ref of refs(clip.from)) (delete cells[ref], delete formats[ref]);
  const src = clip ? clip.cells : data;
  const h = src.length;
  const w = Math.max(...src.map((r) => r.length));
  const single = h === 1 && w === 1;
  const [rows, width] = single ? [to.r1 - to.r0 + 1, to.c1 - to.c0 + 1] : [h, w];
  if (to.c0 + width > cols) throw new Error("The copied cells do not fit in this sheet. Start further to the left.");
  if (to.r0 + rows > 5000) throw new Error("A sheet can have up to 5,000 rows.");
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < width; c++) {
      const ref = at(to.c0 + c, to.r0 + r);
      const [sr, sc] = single ? [0, 0] : [r, c];
      let v = src[sr][sc] ?? "";
      if (clip && !clip.cut) v = shiftRefs(v, to.c0 + c - (clip.from.c0 + sc), to.r0 + r - (clip.from.r0 + sr));
      if (v === "") delete cells[ref];
      else cells[ref] = v;
      if (clip) {
        const f = clip.formats[sr][sc];
        if (f) formats[ref] = f;
        else delete formats[ref];
      }
    }
  return {
    cells,
    formats,
    rows: Math.max(tab.rows, to.r0 + rows),
    area: { r0: to.r0, c0: to.c0, r1: to.r0 + rows - 1, c1: to.c0 + width - 1 } as Rect,
  };
}

/* ---------------- Sort and filter ---------------- */

/** A first row of words above at least one number (or above different words in bold) reads as headings. */
export const hasHeadings = (tab: SheetTab, values: Cells, x: Rect) => {
  if (x.r1 === x.r0) return false;
  const row = (r: number) => Array.from({ length: x.c1 - x.c0 + 1 }, (_, c) => values[at(x.c0 + c, r)] ?? "");
  const top = row(x.r0);
  if (top.some((v) => v === "" || isNumber(v))) return false;
  return (
    tab.freezeRow === true || top.some((_, c) => tab.formats?.[at(x.c0 + c, x.r0)]?.b) || row(x.r0 + 1).some(isNumber)
  );
};
export function sortCells(tab: SheetTab, values: Cells, x: Rect, col: number, down: boolean, headings: boolean) {
  const first = headings ? x.r0 + 1 : x.r0;
  const order = Array.from({ length: x.r1 - first + 1 }, (_, k) => first + k);
  const cmp = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" }).compare;
  order.sort((p, q) => {
    const [a, b] = [values[at(col, p)] ?? "", values[at(col, q)] ?? ""];
    if (a === "" || b === "") return a === b ? p - q : a === "" ? 1 : -1; // Blanks stay last.
    const [na, nb] = [isNumber(a), isNumber(b)];
    const d = na && nb ? Number(a) - Number(b) : na !== nb ? (na ? -1 : 1) : cmp(a, b);
    return (down ? -d : d) || p - q;
  });
  const cells = { ...tab.cells };
  const formats = { ...tab.formats };
  order.forEach((from, k) => {
    const to = first + k;
    for (let c = x.c0; c <= x.c1; c++) {
      const [raw, f] = [tab.cells[at(c, from)], tab.formats?.[at(c, from)]];
      if (raw === undefined) delete cells[at(c, to)];
      else cells[at(c, to)] = shiftRefs(raw, 0, to - from);
      if (f) formats[at(c, to)] = f;
      else delete formats[at(c, to)];
    }
  });
  return { cells, formats };
}
export function hiddenRows(filter: SheetFilter | undefined, values: Cells, cols: number, rows: number): Set<number> {
  const out = new Set<number>();
  const x = filter && parseRange(filter.range, cols, rows);
  if (!x) return out;
  for (const [c, hide] of Object.entries(filter.hide)) {
    const not = new Set(hide);
    for (let r = x.r0 + 1; r <= x.r1; r++) if (not.has(values[at(Number(c), r)] ?? "")) out.add(r);
  }
  return out;
}

/* ---------------- Colour rules and totals ---------------- */

export function ruleColor(rules: ColorRule[] | undefined, ref: string, v: string): string | undefined {
  if (!rules?.length || v === "") return undefined;
  const p = parseRef(ref)!;
  for (const rule of rules) {
    const [a, b] = rule.range.split(":");
    const x = rectOf(a, b ?? a);
    if (p.r < x.r0 || p.r > x.r1 || p.c < x.c0 || p.c > x.c1) continue;
    const both = isNumber(v) && isNumber(rule.value);
    const hit =
      rule.op === "contains"
        ? v.toLowerCase().includes(rule.value.toLowerCase())
        : rule.op === "="
          ? both
            ? Number(v) === Number(rule.value)
            : v.toLowerCase() === rule.value.toLowerCase()
          : both && (rule.op === ">" ? Number(v) > Number(rule.value) : Number(v) < Number(rule.value));
    if (hit) return rule.color;
  }
  return undefined;
}
export function totals(values: Cells, x: Rect) {
  let [count, sum, numbers] = [0, 0, 0];
  let [min, max] = [Infinity, -Infinity];
  for (const ref of refs(x)) {
    const v = values[ref];
    if (!v) continue;
    count++;
    if (!isNumber(v)) continue;
    const n = Number(v);
    numbers++;
    sum += n;
    min = Math.min(min, n);
    max = Math.max(max, n);
  }
  return { count, numbers, sum, average: sum / numbers, min, max };
}
/** Where AutoSum writes and what it adds: the numbers above, or else to the left. */
export function autoSum(values: Cells, x: Rect, fn = "SUM"): Record<string, string> | null {
  const out: Record<string, string> = {};
  const num = (c: number, r: number) => r >= 0 && c >= 0 && isNumber(values[at(c, r)] ?? "");
  if (x.r1 > x.r0 || x.c1 > x.c0) {
    // A selected block: totals go into the row under it (or its own empty last row).
    const empty = Array.from({ length: x.c1 - x.c0 + 1 }, (_, c) => values[at(x.c0 + c, x.r1)] ?? "").every((v) => !v);
    const last = empty && x.r1 > x.r0 ? x.r1 - 1 : x.r1;
    for (let c = x.c0; c <= x.c1; c++)
      for (let r = x.r0; r <= last; r++)
        if (num(c, r)) {
          out[at(c, last + 1)] = `=${fn}(${at(c, x.r0)}:${at(c, last)})`;
          break;
        }
    return Object.keys(out).length ? out : null;
  }
  const { r0: r, c0: c } = x;
  let top = r;
  while (num(c, top - 1)) top--;
  if (top < r) return { [at(c, r)]: `=${fn}(${at(c, top)}:${at(c, r - 1)})` };
  let left = c;
  while (num(left - 1, r)) left--;
  return left < c ? { [at(c, r)]: `=${fn}(${at(left, r)}:${at(c - 1, r)})` } : null;
}
