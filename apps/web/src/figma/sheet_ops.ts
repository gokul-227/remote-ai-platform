import { colName, parseRef, type Cells } from "./sheet_formula";
import type { SheetRule } from "./sheet_book";

/* Checks and clean-up tools that work on a range of one sheet. */

export function officeRange(raw: string, cols = 52, rows = 5000) {
  const parts = raw.toUpperCase().split(":");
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
    (b.c - a.c + 1) * (b.r - a.r + 1) > 10000
  )
    throw new Error("Use an ordered range within this sheet, up to 10,000 cells (e.g. A1:B10).");
  return { a, b };
}

export function sheetOperation(
  cells: Cells,
  rawRange: string,
  operation: "duplicates" | "split",
  delimiter = ",",
  cols = 52,
  rows = 5000,
): Cells {
  const { a, b } = officeRange(rawRange, cols, rows);
  const next = { ...cells };
  if (operation === "duplicates") {
    const seen = new Set<string>();
    let target = a.r;
    const kept: string[][] = [];
    for (let r = a.r; r <= b.r; r++) {
      const row = Array.from({ length: b.c - a.c + 1 }, (_, n) => cells[`${colName(a.c + n)}${r + 1}`] ?? "");
      if (row.some((v) => v.startsWith("=")))
        throw new Error("Duplicate removal requires values; formulas are not moved or rewritten.");
      const key = JSON.stringify(row);
      if (!seen.has(key)) {
        seen.add(key);
        kept.push(row);
      }
    }
    for (let r = a.r; r <= b.r; r++) for (let c = a.c; c <= b.c; c++) delete next[`${colName(c)}${r + 1}`];
    for (const row of kept) {
      row.forEach((v, n) => {
        if (v) next[`${colName(a.c + n)}${target + 1}`] = v;
      });
      target++;
    }
  } else {
    if (a.c !== b.c || !delimiter) throw new Error("Select one column and a nonempty literal delimiter.");
    for (let r = a.r; r <= b.r; r++) {
      const ref = `${colName(a.c)}${r + 1}`,
        raw = cells[ref] ?? "";
      if (raw.startsWith("=")) throw new Error("Split requires text values, not formulas.");
      const values = raw.split(delimiter);
      if (a.c + values.length > cols) throw new Error("Split would exceed the sheet width.");
      values.forEach((value, n) => {
        const dest = `${colName(a.c + n)}${r + 1}`;
        if (n && cells[dest]) throw new Error(`Split would overwrite ${dest}; clear destination cells first.`);
        if (value) next[dest] = value;
        else delete next[dest];
      });
    }
  }
  return next;
}

export function validateSheet(cells: Cells, rules: SheetRule[]) {
  for (const rule of rules) {
    const { a, b } = officeRange(rule.range);
    for (let r = a.r; r <= b.r; r++)
      for (let c = a.c; c <= b.c; c++) {
        const ref = `${colName(c)}${r + 1}`,
          value = cells[ref] ?? "";
        if (!value) continue;
        if (
          rule.kind === "number"
            ? !Number.isFinite(Number(value))
            : !rule.options
                .split(",")
                .map((v) => v.trim())
                .includes(value)
        )
          throw new Error(`${ref}: ${rule.kind === "number" ? "enter a number" : `choose ${rule.options}`}.`);
      }
  }
}
