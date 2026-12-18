import { colName, parseRef, splitQualified, type Cells } from "./sheet_formula";

/* Charts and pivot tables stored in a sheet document's content
 * (`content.charts`, `content.pivots`), so they share the document's
 * versioning and save flow. Pure functions here; rendering is in rap_office. */

export type ChartType = "column" | "bar" | "line" | "area" | "pie" | "scatter";
export const CHART_TYPES: ChartType[] = ["column", "bar", "line", "area", "pie", "scatter"];
export type ChartSpec = {
  id: string;
  type: ChartType;
  range: string;
  title: string;
  xLabel: string;
  yLabel: string;
  legend: boolean;
  /** Where the chart floats on the sheet, in pixels from its first cell. */
  x?: number;
  y?: number;
};
export type Aggregate = "sum" | "count" | "average" | "min" | "max";
export const AGGREGATES: Aggregate[] = ["sum", "count", "average", "min", "max"];
export type PivotSpec = {
  id: string;
  source: string;
  rows: string;
  columns: string;
  values: string;
  agg: Aggregate;
  target: string;
  /** Cells written last time, so a refresh can clear them first. */
  area?: string[];
};

const MAX_CELLS = 10000;

export function readRange(raw: string, cols = 52, rows = 5000) {
  const parts = splitQualified(raw).range.toUpperCase().split(":");
  const a = parseRef(parts[0]),
    b = parseRef(parts[1] ?? parts[0]);
  if (
    parts.length > 2 ||
    !a ||
    !b ||
    a.r < 0 ||
    a.c < 0 ||
    a.c > b.c ||
    a.r > b.r ||
    b.c >= cols ||
    b.r >= rows ||
    (b.c - a.c + 1) * (b.r - a.r + 1) > MAX_CELLS
  )
    throw new Error("Use an ordered range within this sheet, up to 10,000 cells (e.g. A1:B10).");
  return { a, b };
}

function grid(values: Cells, raw: string): string[][] {
  const { a, b } = readRange(raw);
  const out: string[][] = [];
  for (let r = a.r; r <= b.r; r++) {
    const row: string[] = [];
    for (let c = a.c; c <= b.c; c++) row.push(values[`${colName(c)}${r + 1}`] ?? "");
    out.push(row);
  }
  // Drop trailing empty rows so "A1:C100" works on partly filled data.
  while (out.length && out[out.length - 1].every((v) => v === "")) out.pop();
  return out;
}

const num = (v: string) => (v.trim() === "" ? NaN : Number(v));

export type ChartSeries = { name: string; values: number[] };
export type ChartData = { categories: string[]; series: ChartSeries[]; xs?: number[] };

/** First row = headers (series names); first column = categories (or x values for scatter). */
export function extractChartData(values: Cells, range: string, type: ChartType = "column"): ChartData {
  const rows = grid(values, range);
  if (rows.length < 2 || rows[0].length < 2)
    throw new Error("Select a header row and at least one data row, with a label column and a value column.");
  const [head, ...body] = rows;
  const series = head.slice(1).map((name, i) => ({
    name: name || `Series ${i + 1}`,
    values: body.map((row, r) => {
      const v = num(row[i + 1]);
      if (row[i + 1] !== "" && !Number.isFinite(v))
        throw new Error(`${head[i + 1] || `Column ${i + 2}`} row ${r + 2} is not a number.`);
      return Number.isFinite(v) ? v : 0;
    }),
  }));
  const categories = body.map((row) => row[0] || "(blank)");
  if (type === "scatter") {
    const xs = body.map((row, r) => {
      const v = num(row[0]);
      if (!Number.isFinite(v)) throw new Error(`Scatter charts need numeric x values (row ${r + 2}).`);
      return v;
    });
    return { categories, series, xs };
  }
  if (type === "pie") return { categories, series: series.slice(0, 1) };
  return { categories, series };
}

export function aggregate(values: number[], agg: Aggregate, count: number): number {
  if (agg === "count") return count;
  if (!values.length) return 0;
  if (agg === "sum") return values.reduce((s, v) => s + v, 0);
  if (agg === "average") return values.reduce((s, v) => s + v, 0) / values.length;
  return agg === "min" ? Math.min(...values) : Math.max(...values);
}

export type PivotResult = { rowKeys: string[]; colKeys: string[]; table: string[][] };

const fmt = (n: number) => String(Math.round(n * 1e9) / 1e9);

/** Source's first row holds field names. Columns field is optional ("" = none). */
export function buildPivot(
  values: Cells,
  spec: Pick<PivotSpec, "source" | "rows" | "columns" | "values" | "agg">,
): PivotResult {
  const rows = grid(values, spec.source);
  if (rows.length < 2) throw new Error("The source needs a header row and at least one data row.");
  const head = rows[0];
  const field = (name: string, label: string) => {
    const i = head.indexOf(name);
    if (i < 0) throw new Error(`${label} field "${name}" is not a header in ${spec.source}.`);
    return i;
  };
  const ri = field(spec.rows, "Rows");
  const ci = spec.columns ? field(spec.columns, "Columns") : -1;
  const vi = field(spec.values, "Values");
  type Bucket = { nums: number[]; count: number };
  const buckets = new Map<string, Bucket>();
  const rowKeys: string[] = [],
    colKeys: string[] = [];
  const add = (key: string, v: number, present: boolean) => {
    const b = buckets.get(key) ?? { nums: [], count: 0 };
    if (Number.isFinite(v)) b.nums.push(v);
    if (present) b.count++;
    buckets.set(key, b);
  };
  rows.slice(1).forEach((row, n) => {
    const rk = row[ri] || "(blank)";
    const ck = ci < 0 ? "" : row[ci] || "(blank)";
    const raw = row[vi] ?? "";
    const v = num(raw);
    if (spec.agg !== "count" && raw !== "" && !Number.isFinite(v))
      throw new Error(`${spec.values} row ${n + 2} is not a number.`);
    if (!rowKeys.includes(rk)) rowKeys.push(rk);
    if (!colKeys.includes(ck)) colKeys.push(ck);
    const present = raw !== "";
    for (const key of [`${rk}\u0000${ck}`, `${rk}\u0000*`, `*\u0000${ck}`, `*\u0000*`]) add(key, v, present);
  });
  const cell = (rk: string, ck: string) => {
    const b = buckets.get(`${rk}\u0000${ck}`);
    return b ? fmt(aggregate(b.nums, spec.agg, b.count)) : "";
  };
  const label = `${spec.agg[0].toUpperCase()}${spec.agg.slice(1)} of ${spec.values}`;
  const table: string[][] = [];
  if (ci < 0) {
    table.push([spec.rows, label]);
    for (const rk of rowKeys) table.push([rk, cell(rk, "")]);
    table.push(["Grand Total", cell("*", "*")]);
  } else {
    table.push([`${label} / ${spec.columns}`, ...colKeys, "Grand Total"]);
    for (const rk of rowKeys) table.push([rk, ...colKeys.map((ck) => cell(rk, ck)), cell(rk, "*")]);
    table.push(["Grand Total", ...colKeys.map((ck) => cell("*", ck)), cell("*", "*")]);
  }
  return { rowKeys, colKeys, table };
}

function inRange(ref: string, range: string) {
  const p = parseRef(ref)!;
  const { a, b } = readRange(range);
  return p.r >= a.r && p.r <= b.r && p.c >= a.c && p.c <= b.c;
}

/** Write a pivot into raw cells at its target anchor; returns new cells and the written area. */
export function placePivot(
  cells: Cells,
  values: Cells,
  spec: PivotSpec,
  cols = 52,
  rows = 5000,
  /** False when the source is on another tab, so no overlap is possible. */
  sameSheet = true,
) {
  const anchor = parseRef(spec.target.trim().toUpperCase().split(":")[0]);
  if (!anchor || anchor.r < 0 || anchor.c < 0) throw new Error("Choose a target cell such as F1.");
  const { table } = buildPivot(values, spec);
  const next = { ...cells };
  for (const ref of spec.area ?? []) delete next[ref];
  const area: string[] = [];
  table.forEach((row, r) =>
    row.forEach((v, c) => {
      if (anchor.c + c >= cols || anchor.r + r >= rows) throw new Error("The pivot table does not fit in the sheet.");
      const ref = `${colName(anchor.c + c)}${anchor.r + r + 1}`;
      if (sameSheet && inRange(ref, spec.source)) throw new Error("The pivot table would overlap its source range.");
      if (next[ref] !== undefined && next[ref] !== "")
        throw new Error(`The pivot table would overwrite ${ref}; choose an empty target.`);
      if (v !== "") next[ref] = v;
      area.push(ref);
    }),
  );
  return { cells: next, area };
}

/** Field names offered by the PivotTable dropdowns: the source range's non-empty header cells. */
export function sourceHeaders(values: Cells, range: string): string[] {
  try {
    const head = grid(values, range)[0] ?? [];
    return head.filter((h, i) => h !== "" && head.indexOf(h) === i);
  } catch {
    return [];
  }
}
