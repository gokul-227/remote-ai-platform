import { useState } from "react";
import { Btn, Field, inputCls } from "./rap_kit";
import type { Cells } from "./sheet_formula";
import {
  AGGREGATES,
  CHART_TYPES,
  extractChartData,
  type Aggregate,
  type ChartData,
  type ChartSpec,
  type ChartType,
  type PivotSpec,
} from "./sheet_objects";

const color = (i: number) => `var(--rap-chart-${(i % 6) + 1})`;
const W = 480,
  H = 260,
  L = 48,
  R = 12,
  T = 12,
  B = 40;

function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return Math.ceil(v / p) * p;
}

/** SVG renderer for every chart type; uses chart tokens so it follows the theme. */
export function ChartSvg({ spec, data }: { spec: ChartSpec; data: ChartData }) {
  const { categories, series } = data;
  const all = series.flatMap((s) => s.values);
  const text = { fill: "var(--rap-text-2)", fontSize: 10 };
  if (spec.type === "pie") {
    const vals = series[0]?.values.map((v) => Math.max(0, v)) ?? [];
    const total = vals.reduce((s, v) => s + v, 0) || 1;
    // Cumulative slice boundaries, computed up front (no mutation during render).
    const bounds = vals.reduce<number[]>(
      (acc, v) => [...acc, acc[acc.length - 1] + (v / total) * Math.PI * 2],
      [-Math.PI / 2],
    );
    const cx = H / 2,
      cy = H / 2,
      r = H / 2 - 16;
    return (
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full max-w-xl" role="img" aria-label={spec.title || "Pie chart"}>
        {vals.map((v, i) => {
          const a0 = bounds[i],
            a1 = bounds[i + 1];
          const large = a1 - a0 > Math.PI ? 1 : 0;
          const d =
            v >= total
              ? `M${cx - r},${cy}a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0`
              : `M${cx},${cy}L${cx + r * Math.cos(a0)},${cy + r * Math.sin(a0)}A${r},${r} 0 ${large},1 ${cx + r * Math.cos(a1)},${cy + r * Math.sin(a1)}Z`;
          return (
            <path key={i} d={d} fill={color(i)} stroke="var(--rap-surface)">
              <title>{`${categories[i]}: ${v}`}</title>
            </path>
          );
        })}
      </svg>
    );
  }
  const horizontal = spec.type === "bar";
  const xs = data.xs;
  const lo = Math.min(0, ...all),
    hi = niceMax(Math.max(0, ...all));
  const span = hi - lo || 1;
  const plotW = W - L - R,
    plotH = H - T - B;
  const val = (v: number) => (horizontal ? L + ((v - lo) / span) * plotW : T + plotH - ((v - lo) / span) * plotH);
  const n = Math.max(1, categories.length);
  const band = (horizontal ? plotH : plotW) / n;
  let xPos = (i: number) => L + band * (i + 0.5);
  if (xs) {
    const xl = Math.min(...xs),
      xh = Math.max(...xs);
    xPos = (i: number) => L + ((xs[i] - xl) / (xh - xl || 1)) * plotW;
  }
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => lo + f * span);
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="w-full max-w-xl"
      role="img"
      aria-label={spec.title || `${spec.type} chart`}
    >
      {ticks.map((t) => (
        <g key={t}>
          {horizontal ? (
            <line x1={val(t)} x2={val(t)} y1={T} y2={T + plotH} stroke="var(--rap-border-subtle)" />
          ) : (
            <line x1={L} x2={L + plotW} y1={val(t)} y2={val(t)} stroke="var(--rap-border-subtle)" />
          )}
          <text
            {...text}
            x={horizontal ? val(t) : L - 4}
            y={horizontal ? T + plotH + 12 : val(t) + 3}
            textAnchor={horizontal ? "middle" : "end"}
          >
            {Math.round(t * 100) / 100}
          </text>
        </g>
      ))}
      {!xs &&
        categories.map((c, i) => (
          <text
            key={i}
            {...text}
            x={horizontal ? L - 4 : xPos(i)}
            y={horizontal ? T + band * (i + 0.5) + 3 : T + plotH + 12}
            textAnchor={horizontal ? "end" : "middle"}
          >
            {c.length > 10 ? `${c.slice(0, 9)}…` : c}
          </text>
        ))}
      {series.map((s, si) => {
        if (spec.type === "column" || spec.type === "bar") {
          const w = (band * 0.8) / series.length;
          return s.values.map((v, i) => {
            const off = band * 0.1 + w * si;
            const a = val(0),
              b = val(v);
            return horizontal ? (
              <rect
                key={i}
                x={Math.min(a, b)}
                y={T + band * i + off}
                width={Math.abs(b - a)}
                height={w}
                fill={color(si)}
              >
                <title>{`${s.name}, ${categories[i]}: ${v}`}</title>
              </rect>
            ) : (
              <rect
                key={i}
                x={L + band * i + off}
                y={Math.min(a, b)}
                width={w}
                height={Math.abs(b - a)}
                fill={color(si)}
              >
                <title>{`${s.name}, ${categories[i]}: ${v}`}</title>
              </rect>
            );
          });
        }
        if (spec.type === "scatter")
          return s.values.map((v, i) => (
            <circle key={i} cx={xPos(i)} cy={val(v)} r={4} fill={color(si)}>
              <title>{`${s.name}, ${xs?.[i]}: ${v}`}</title>
            </circle>
          ));
        const pts = s.values.map((v, i) => `${xPos(i)},${val(v)}`).join(" ");
        return (
          <g key={si}>
            {spec.type === "area" && (
              <polygon
                points={`${xPos(0)},${val(0)} ${pts} ${xPos(s.values.length - 1)},${val(0)}`}
                fill={color(si)}
                fillOpacity={0.25}
              />
            )}
            <polyline points={pts} fill="none" stroke={color(si)} strokeWidth={2} />
          </g>
        );
      })}
      {spec.xLabel && (
        <text {...text} x={L + plotW / 2} y={H - 6} textAnchor="middle">
          {spec.xLabel}
        </text>
      )}
      {spec.yLabel && (
        <text {...text} x={10} y={T + plotH / 2} textAnchor="middle" transform={`rotate(-90 10 ${T + plotH / 2})`}>
          {spec.yLabel}
        </text>
      )}
    </svg>
  );
}

export function SheetChart({
  spec,
  label = spec.range,
  values,
  editable,
  onRemove,
}: {
  spec: ChartSpec;
  /** Range as the user wrote it (may name another sheet); `spec.range` is local to `values`. */
  label?: string;
  values: Cells;
  editable: boolean;
  onRemove: () => void;
}) {
  let data: ChartData | null = null,
    error = "";
  try {
    data = extractChartData(values, spec.range, spec.type);
  } catch (e) {
    error = (e as Error).message;
  }
  const keys = spec.type === "pie" ? (data?.categories ?? []) : (data?.series.map((s) => s.name) ?? []);
  return (
    <figure aria-label={`Chart ${spec.title || spec.type} ${label}`} className="m-0 border-b border-slate-200 p-3">
      <figcaption className="flex items-center gap-3">
        <b>{spec.title || "Untitled chart"}</b>
        <span className="text-xs text-slate-500">
          {spec.type} · {label}
        </span>
        {editable && (
          <button className="text-xs text-link underline" onClick={onRemove}>
            Remove chart
          </button>
        )}
      </figcaption>
      {error || !data ? (
        <p role="alert">{error}</p>
      ) : (
        <>
          <ChartSvg spec={spec} data={data} />
          {spec.legend && (
            <ul className="flex flex-wrap gap-3 text-xs" aria-label="Legend">
              {keys.map((k, i) => (
                <li key={i} className="flex items-center gap-1">
                  <svg width="10" height="10" aria-hidden="true">
                    <rect width="10" height="10" fill={color(i)} />
                  </svg>
                  {k}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </figure>
  );
}

const newId = () => Math.random().toString(36).slice(2, 10);

export function ChartForm({
  range,
  onInsert,
  onCancel,
}: {
  range: string;
  onInsert: (c: ChartSpec) => void;
  onCancel: () => void;
}) {
  const [c, setC] = useState<ChartSpec>({
    id: newId(),
    type: "column",
    range,
    title: "",
    xLabel: "",
    yLabel: "",
    legend: true,
  });
  const up = (p: Partial<ChartSpec>) => setC({ ...c, ...p });
  return (
    <section aria-label="Insert chart" className="flex flex-wrap items-end gap-2 border-b border-slate-200 p-2">
      <Field label="Chart type">
        <select className={inputCls} value={c.type} onChange={(e) => up({ type: e.target.value as ChartType })}>
          {CHART_TYPES.map((t) => (
            <option key={t} value={t}>
              {t[0].toUpperCase() + t.slice(1)}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Data range">
        <input className={inputCls} value={c.range} onChange={(e) => up({ range: e.target.value })} />
      </Field>
      <Field label="Chart title">
        <input className={inputCls} value={c.title} onChange={(e) => up({ title: e.target.value })} />
      </Field>
      <Field label="X axis label">
        <input className={inputCls} value={c.xLabel} onChange={(e) => up({ xLabel: e.target.value })} />
      </Field>
      <Field label="Y axis label">
        <input className={inputCls} value={c.yLabel} onChange={(e) => up({ yLabel: e.target.value })} />
      </Field>
      <label className="flex items-center gap-1 text-sm">
        <input type="checkbox" checked={c.legend} onChange={(e) => up({ legend: e.target.checked })} />
        Show legend
      </label>
      <Btn sm onClick={() => onInsert(c)}>
        Insert chart
      </Btn>
      <Btn sm v="ghost" onClick={onCancel}>
        Cancel
      </Btn>
      <p className="w-full text-xs text-slate-500">
        First row: series names. First column: categories (numeric x values for scatter). Pie uses the first series.
      </p>
    </section>
  );
}

export function PivotForm({
  range,
  newSheetName,
  headersFor,
  onInsert,
  onCancel,
}: {
  range: string;
  /** Name the new tab will get, e.g. "Pivot1". */
  newSheetName: string;
  /** Header row of a source range: the fields the dropdowns offer. */
  headersFor: (source: string) => string[];
  onInsert: (p: PivotSpec, placement: "new" | "range") => void;
  onCancel: () => void;
}) {
  const [p, setP] = useState<PivotSpec>({
    id: newId(),
    source: range,
    rows: "",
    columns: "",
    values: "",
    agg: "sum",
    target: "",
  });
  const [placement, setPlacement] = useState<"new" | "range">("new");
  const headers = headersFor(p.source);
  const up = (x: Partial<PivotSpec>) => setP({ ...p, ...x });
  const pick = (key: "rows" | "columns" | "values", label: string, optional = false) => (
    <Field label={label}>
      <select
        className={inputCls}
        value={headers.includes(p[key]) ? p[key] : ""}
        disabled={!headers.length}
        onChange={(e) => up({ [key]: e.target.value })}
      >
        <option value="">{optional ? "(none)" : "Choose a field"}</option>
        {headers.map((h) => (
          <option key={h} value={h}>
            {h}
          </option>
        ))}
      </select>
    </Field>
  );
  return (
    <section aria-label="Insert PivotTable" className="flex flex-wrap items-end gap-2 border-b border-slate-200 p-2">
      <Field label="Source range">
        <input className={inputCls} value={p.source} onChange={(e) => up({ source: e.target.value })} />
      </Field>
      {pick("rows", "Rows field")}
      {pick("columns", "Columns field (optional)", true)}
      {pick("values", "Values field")}
      <Field label="Summarize by">
        <select className={inputCls} value={p.agg} onChange={(e) => up({ agg: e.target.value as Aggregate })}>
          {AGGREGATES.map((a) => (
            <option key={a} value={a}>
              {a[0].toUpperCase() + a.slice(1)}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Place PivotTable">
        <select
          className={inputCls}
          value={placement}
          onChange={(e) => setPlacement(e.target.value as "new" | "range")}
        >
          <option value="new">New sheet ({newSheetName})</option>
          <option value="range">Target cell on this sheet</option>
        </select>
      </Field>
      {placement === "range" && (
        <Field label="Target cell">
          <input className={inputCls} value={p.target} onChange={(e) => up({ target: e.target.value })} />
        </Field>
      )}
      <Btn
        sm
        onClick={() =>
          onInsert(
            {
              ...p,
              rows: headers.includes(p.rows) ? p.rows : "",
              columns: headers.includes(p.columns) ? p.columns : "",
              values: headers.includes(p.values) ? p.values : "",
            },
            placement,
          )
        }
      >
        Insert PivotTable
      </Btn>
      <Btn sm v="ghost" onClick={onCancel}>
        Cancel
      </Btn>
      <p className="w-full text-xs text-slate-500">
        {headers.length
          ? "Fields come from the source's header row. The table refreshes whenever source cells change."
          : "Enter a source range whose first row holds the field names (it may name another sheet, e.g. Sheet2!A1:C20)."}
      </p>
    </section>
  );
}
