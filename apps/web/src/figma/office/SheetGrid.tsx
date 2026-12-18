import { memo, type CSSProperties } from "react";
import { cx } from "../rap_kit";
import { colName, type Cells } from "../sheet_formula";
import type { CellFormat, SheetTab } from "../sheet_book";
import { at, display, ruleColor } from "../sheet_edit";
import { Gi } from "./icons";

export const ROW = 25;
export const COL = 96;
export const HEAD_W = 46;
export const widthOf = (tab: SheetTab, c: number) => tab.widths?.[c] ?? COL;

const isNumber = (v: string) => v.trim() !== "" && !Number.isNaN(Number(v));
export const cellStyle = (f: CellFormat | undefined, v: string, rule?: string): CSSProperties => ({
  ...(f?.b && { fontWeight: 700 }),
  ...(f?.i && { fontStyle: "italic" }),
  ...((f?.u || f?.s) && { textDecoration: [f.u && "underline", f.s && "line-through"].filter(Boolean).join(" ") }),
  ...(f?.color && { color: f.color }),
  ...((rule || f?.fill) && { backgroundColor: rule ?? f?.fill, ...(!f?.color && { color: "#111" }) }),
  ...(f?.font && { fontFamily: f.font }),
  ...(f?.size && { fontSize: f.size }),
  textAlign: f?.align ?? (isNumber(v) && f?.nf !== "text" ? "right" : undefined),
});
/** Rows grow for large text and for wrapped text, from an estimate of its length. */
export function rowHeights(tab: SheetTab, values: Cells): Map<number, number> {
  const out = new Map<number, number>();
  for (const [ref, f] of Object.entries(tab.formats ?? {})) {
    if (!f.wrap && !(f.size && f.size > 16)) continue;
    const m = /^([A-Z]+)(\d+)$/.exec(ref);
    if (!m) continue;
    const size = f.size ?? 14;
    const line = Math.round(size * 1.35);
    const c = [...m[1]].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
    const text = values[ref] ?? "";
    const lines = f.wrap
      ? text
          .split("\n")
          .reduce((n, t) => n + Math.max(1, Math.ceil((t.length * size * 0.54) / (widthOf(tab, c) - 10))), 0)
      : 1;
    const r = Number(m[2]) - 1;
    out.set(r, Math.max(out.get(r) ?? ROW, Math.min(400, lines * line + 6)));
  }
  return out;
}

export interface RowProps {
  r: number;
  tab: SheetTab;
  cols: number;
  values: Cells;
  height: number;
  /** Column of the active cell when it is in this row, else -1. */
  active: number;
  firstSelected: number;
  lastSelected: number;
  top?: number;
  remote?: Map<string, { color: string; name: string }>;
  /** Column numbers that show a filter button in this row. */
  filter?: [number, number] | null;
  formulas: boolean;
}

/** One row of cells. It is only drawn again when something it shows has changed. */
export const SheetRow = memo(function SheetRow({
  r,
  tab,
  cols,
  values,
  height,
  active,
  firstSelected,
  lastSelected,
  top,
  remote,
  filter,
  formulas,
}: RowProps) {
  const shown = (c: number) => (formulas ? (tab.cells[at(c, r)] ?? "") : (values[at(c, r)] ?? ""));
  return (
    <tr
      aria-rowindex={r + 2}
      style={{ height, ...(top !== undefined && { position: "sticky", top, zIndex: 4 }) }}
      data-frozen={top !== undefined ? "" : undefined}
    >
      <th scope="row" data-row={r}>
        {r + 1}
      </th>
      {Array.from({ length: cols }, (_, c) => {
        const ref = at(c, r);
        const raw = shown(c);
        const f = tab.formats?.[ref];
        const v = formulas ? raw : display(raw, f);
        const other = active === c ? undefined : remote?.get(ref);
        // Long text runs over the empty cells on its right, as in Excel.
        let room = 0;
        if (v.length > 8 && !f?.wrap && !f?.align && !isNumber(raw) && !raw.startsWith("#")) {
          const need = v.length * (f?.size ?? 14) * 0.6;
          let have = widthOf(tab, c);
          for (let n = c + 1; n < cols && have < need && !shown(n) && !(tab.freezeColumn && c === 0); n++)
            have += widthOf(tab, n);
          if (have > widthOf(tab, c)) room = have - 8;
        }
        return (
          <td
            key={ref}
            role="gridcell"
            data-cell={ref}
            aria-label={v ? `${ref} ${v}` : ref}
            aria-selected={c >= firstSelected && c <= lastSelected}
            aria-colindex={c + 2}
            tabIndex={active === c ? 0 : -1}
            title={other ? `${other.name} is here` : undefined}
            className={cx(
              f?.border && "is-boxed",
              f?.wrap && "is-wrap",
              raw.startsWith("#") && !formulas && "is-error",
              tab.freezeColumn && c === 0 && "is-pinned",
            )}
            style={{
              ...cellStyle(f, raw, ruleColor(tab.rules, ref, values[ref] ?? "")),
              ...(other && { outline: `2px solid ${other.color}`, outlineOffset: -2 }),
            }}
          >
            {room ? <span style={{ maxWidth: room }}>{v}</span> : v}
            {filter && c >= filter[0] && c <= filter[1] && (
              <button
                type="button"
                tabIndex={-1}
                className="rap-sh-filter"
                data-filter={c}
                data-on={!!tab.filter?.hide[c]?.length}
                aria-label={`Filter column ${colName(c)}`}
              >
                <Gi n={tab.filter?.hide[c]?.length ? "filter" : "caret"} s={12} />
              </button>
            )}
          </td>
        );
      })}
    </tr>
  );
});
