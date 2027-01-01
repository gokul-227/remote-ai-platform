import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Menu, type Action } from "../files/parts";
import { collabColor, useCollab } from "../office_collab";
import { Btn, Notice, cx } from "../rap_kit";
import {
  addSheet,
  bookValues,
  deleteSheet,
  moveSheet,
  nextSheetName,
  readBook,
  refreshPivots,
  renameSheet,
  resolveRange,
  writeBook,
  type Book,
  type CellFormat,
  type SheetTab,
} from "../sheet_book";
import {
  CURRENCIES,
  at,
  autoSum,
  changeLines,
  copyCells,
  fillCells,
  hasHeadings,
  hiddenRows,
  parseRange,
  parseTable,
  pasteCells,
  rangeName,
  rectOf,
  refs,
  regionAround,
  setFormat,
  sortCells,
  totals,
  type Clip,
  type Rect,
} from "../sheet_edit";
import { colName, parseRef, quoteSheet, type Cells } from "../sheet_formula";
import { readRange, sourceHeaders, type ChartSpec, type PivotSpec } from "../sheet_objects";
import { ChartForm, PivotForm, SheetChart } from "../sheet_objects_view";
import { officeRange, sheetOperation, validateSheet } from "../sheet_ops";
import { exportWorkbook, importWorkbook } from "../sheet_xlsx";
import { useHistory } from "./history";
import { reviewTab } from "./ReviewTab";
import { Gi } from "./icons";
import { takeImport } from "./io";
import { download, printNode, uid, type EditorProps } from "./model";
import { Choices, ColorPop, FONTS, Group, Pick, Pop, Ribbon, Rows, Tool, Zoom, type RibbonTab } from "./ribbon";
import { ALL_FUNCTIONS, FUNCTION_HELP } from "./sheet_functions";
import { HEAD_W, ROW, SheetRow, cellStyle, rowHeights, widthOf } from "./SheetGrid";
import { FilterBox, FindPane, Pane, RulesPane, SheetTabs, ValidationPane } from "./SheetPanes";
import { sure } from "../sure";

const ROWS_SHOWN = 100;
const OVER = 8;
type PaneKey = "" | "chart" | "pivot" | "find" | "validation" | "rules";
type Editing = { ref: string; text: string; typed: boolean };

export function SheetEditor({ doc, editable, onChange, openPanel }: EditorProps) {
  const book = useHistory<Book>(() => {
    const b = readBook(doc.content);
    return { ...b, sheets: b.sheets.map((s) => ({ ...s, rows: Math.max(ROWS_SHOWN, s.rows) })) };
  });
  const wb = book.value;
  const [activeId, setActiveId] = useState(() => wb.sheets[0].id);
  const tab = wb.sheets.find((s) => s.id === activeId) ?? wb.sheets[0];
  const { cells, rows } = tab;
  const cols = wb.cols;
  const [selection, setSelection] = useState({ from: "A1", to: "A1" });
  const sel = selection.from;
  const rect = useMemo(() => {
    const x = rectOf(selection.from, selection.to);
    return { r0: x.r0, c0: x.c0, r1: Math.min(x.r1, rows - 1), c1: Math.min(x.c1, cols - 1) };
  }, [selection, rows, cols]);
  const range = rangeName(rect);
  const [ribbon, setRibbon] = useState("home");
  const [pane, setPane] = useState<PaneKey>("");
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<Editing | null>(null);
  const [bad, setBad] = useState<{ ref: string; text: string } | null>(null);
  const [formulas, setFormulas] = useState(false);
  const [zoom, setZoom] = useState(100);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [filterAt, setFilterAt] = useState<{ col: number; x: number; y: number } | null>(null);
  const [fillTo, setFillTo] = useState<Rect | null>(null);
  const [delimiter, setDelimiter] = useState(",");
  const [clip, setClip] = useState<Clip | null>(null);
  const [name, setName] = useState<string | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  const editor = useRef<HTMLInputElement>(null);
  const bar = useRef<HTMLInputElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const wantFocus = useRef(false);
  const z = zoom / 100;

  const { others, setCursor } = useCollab();
  useEffect(() => setCursor({ cell: sel, sheet: tab.name }), [sel, tab.name, setCursor]);
  const remote = useMemo(() => {
    const m = new Map<string, { color: string; name: string }>();
    for (const o of others)
      if (o.cursor?.cell && (!o.cursor.sheet || o.cursor.sheet === tab.name))
        m.set(o.cursor.cell, { color: collabColor(o.user_id), name: o.name || "Member" });
    return m;
  }, [others, tab.name]);

  const all = useMemo(() => bookValues(wb), [wb]);
  const values = useMemo(() => all[tab.name] ?? {}, [all, tab.name]);

  /* ---- Saving changes ---- */
  const fail = (e: unknown) => setError((e as Error).message);
  /** Refresh pivots, validate, then keep and report the new workbook. Returns false on error. */
  const commit = (input: Book, active = tab.id, tag = "") => {
    if (!editable) return false;
    try {
      const next = refreshPivots(input);
      const now = bookValues(next);
      for (const s of next.sheets) if (s.validation?.length) validateSheet(now[s.name] ?? {}, s.validation);
      book.set(next, tag);
      setActiveId(active);
      onChange(writeBook(next));
      setError("");
      return true;
    } catch (e) {
      fail(e);
      return false;
    }
  };
  const change = (patch: Partial<SheetTab>, tag = "") =>
    commit({ ...wb, sheets: wb.sheets.map((s) => (s.id === tab.id ? { ...s, ...patch } : s)) }, tab.id, tag);
  const attempt = (fn: () => unknown) => {
    try {
      return fn();
    } catch (e) {
      fail(e);
      return false;
    }
  };
  const tabAction = (fn: () => { book: Book; active?: string }) =>
    !!attempt(() => {
      const r = fn();
      return commit(r.book, r.active ?? tab.id);
    });
  const step = (b: Book | null) => {
    if (!b) return;
    onChange(writeBook(b));
    setBad(null);
  };
  const put = (ref: string, raw: string, tag = "") => {
    const next = { ...cells };
    if (raw === "") delete next[ref];
    else next[ref] = raw;
    return change({ cells: next }, tag);
  };

  /* ---- Opening .xlsx and .csv ---- */
  const open = async (f: File) => {
    try {
      if (/\.csv$/i.test(f.name)) {
        const text = (await f.text()).replace(/^\uFEFF/, "");
        const first = text.split("\n", 1)[0];
        const data = parseTable(text, first.split(";").length > first.split(",").length ? ";" : ",");
        const width = Math.max(...data.map((r) => r.length));
        if (data.length > 5000 || width > 52) throw new Error("This file is larger than 5,000 rows by 52 columns.");
        const next: Cells = {};
        data.forEach((r, y) => r.forEach((v, x) => v !== "" && (next[at(x, y)] = v)));
        commit({
          ...wb,
          cols: Math.max(cols, width),
          sheets: [{ id: uid(), name: "Sheet1", cells: next, rows: Math.max(ROWS_SHOWN, data.length) }],
        });
        return;
      }
      const sheets = await importWorkbook(await f.arrayBuffer(), 52);
      if (!sheets.length) throw new Error("The workbook has no worksheets.");
      let width = cols;
      for (const s of sheets) for (const ref of Object.keys(s.cells)) width = Math.max(width, parseRef(ref)!.c + 1);
      commit({ ...wb, cols: width, sheets }, sheets[0].id);
    } catch (e) {
      setError((e as Error).message || "This file can’t be opened.");
    }
  };
  useEffect(() => {
    const f = takeImport(doc.id);
    if (f) queueMicrotask(() => void open(f));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const exportXlsx = async () => {
    try {
      download(new Blob([(await exportWorkbook(wb, all)) as BlobPart]), `${doc.title}.xlsx`);
    } catch (e) {
      fail(e);
    }
  };
  const exportCsv = () => {
    const x = { r0: 0, c0: 0, r1: 0, c1: 0 };
    for (const ref of Object.keys(cells)) {
      const p = parseRef(ref)!;
      x.r1 = Math.max(x.r1, p.r);
      x.c1 = Math.max(x.c1, p.c);
    }
    const safe = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    const lines = Array.from({ length: x.r1 + 1 }, (_, r) =>
      Array.from({ length: x.c1 + 1 }, (_, c) => safe(values[at(c, r)] ?? "")).join(","),
    );
    download(new Blob(["\uFEFF", lines.join("\r\n")], { type: "text/csv" }), `${doc.title} - ${tab.name}.csv`);
  };
  /* ---- What is on screen ---- */
  const hidden = useMemo(() => hiddenRows(tab.filter, values, cols, rows), [tab.filter, values, cols, rows]);
  const filterRect = tab.filter ? parseRange(tab.filter.range, cols, rows) : null;
  const layout = useMemo(() => {
    const tall = rowHeights(tab, values);
    const visible: number[] = [];
    const tops: number[] = [];
    let y = 0;
    for (let r = 0; r < rows; r++) {
      if (hidden.has(r)) continue;
      visible.push(r);
      tops.push(y);
      y += tall.get(r) ?? ROW;
    }
    const lefts: number[] = [];
    let x = 0;
    for (let c = 0; c < cols; c++) {
      lefts.push(x);
      x += widthOf(tab, c);
    }
    return { visible, tops, height: y, lefts, width: x, tall };
  }, [tab, values, rows, cols, hidden]);
  const printSheet = () => {
    const used = Object.keys(cells).map((ref) => parseRef(ref)!);
    if (!used.length) return setError("This sheet is empty.");
    const [r1, c1] = [Math.max(...used.map((p) => p.r)), Math.max(...used.map((p) => p.c))];
    const table = document.createElement("table");
    table.className = "rap-sh-print";
    for (let r = 0; r <= r1; r++) {
      if (hidden.has(r)) continue;
      const tr = table.insertRow();
      for (let c = 0; c <= c1; c++) {
        const td = tr.insertCell();
        const ref = at(c, r);
        td.textContent = copyCells(tab, values, rectOf(ref)).text;
        Object.assign(td.style, cellStyle(tab.formats?.[ref], values[ref] ?? ""));
      }
    }
    printNode(table, `size: ${c1 > 7 ? "landscape" : "portrait"}; margin: 12mm`);
  };

  const indexOf = useCallback(
    (r: number) => {
      // First visible row at or after r.
      let [lo, hi] = [0, layout.visible.length];
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (layout.visible[mid] < r) lo = mid + 1;
        else hi = mid;
      }
      return lo;
    },
    [layout],
  );
  const [view, setView] = useState({ top: 0, height: 900 });
  const measure = () => {
    const el = grid.current;
    if (el) setView({ top: el.scrollTop / z, height: (el.clientHeight || 900) / z });
  };
  useLayoutEffect(() => {
    measure();
    const el = grid.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoom]);
  const firstAt = (y: number) => {
    let [lo, hi] = [0, layout.tops.length - 1];
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (layout.tops[mid] <= y) lo = mid;
      else hi = mid - 1;
    }
    return Math.max(0, lo);
  };
  const i0 = Math.max(tab.freezeRow ? 1 : 0, firstAt(view.top) - OVER);
  const i1 = Math.min(layout.visible.length - 1, firstAt(view.top + view.height) + OVER);
  const boxOf = (x: Rect) => {
    const [a, b] = [indexOf(x.r0), Math.min(indexOf(x.r1 + 1), layout.visible.length)];
    const top = layout.tops[a] ?? layout.height;
    return {
      top: top + ROW,
      left: layout.lefts[x.c0] + HEAD_W,
      width: layout.lefts[x.c1] + widthOf(tab, x.c1) - layout.lefts[x.c0],
      height: (layout.tops[b] ?? layout.height) - top,
    };
  };

  /* ---- Selecting ---- */
  const reveal = (ref: string) => {
    const el = grid.current;
    const p = parseRef(ref);
    if (!el || !p) return;
    const b = boxOf({ r0: p.r, c0: p.c, r1: p.r, c1: p.c });
    const padTop = (ROW + (tab.freezeRow ? (layout.tall.get(0) ?? ROW) : 0)) * z;
    const padLeft = (HEAD_W + (tab.freezeColumn ? widthOf(tab, 0) : 0)) * z;
    const [top, left, bottom, right] = [b.top * z, b.left * z, (b.top + b.height) * z, (b.left + b.width) * z];
    if (!(tab.freezeRow && p.r === 0)) {
      if (top < el.scrollTop + padTop) el.scrollTop = top - padTop;
      else if (bottom > el.scrollTop + el.clientHeight) el.scrollTop = bottom - el.clientHeight + 4;
    }
    if (!(tab.freezeColumn && p.c === 0)) {
      if (left < el.scrollLeft + padLeft) el.scrollLeft = left - padLeft;
      else if (right > el.scrollLeft + el.clientWidth) el.scrollLeft = right - el.clientWidth + 4;
    }
    measure();
  };
  const select = (from: string, to = from, focus = true) => {
    setSelection({ from, to });
    setBad(null);
    setName(null);
    book.seal();
    if (focus) wantFocus.current = true;
  };
  const go = (ref: string, extend = false) => {
    select(extend ? sel : ref, ref);
    reveal(ref);
  };
  useEffect(() => {
    if (!wantFocus.current || editing) return;
    wantFocus.current = false;
    grid.current?.querySelector<HTMLElement>(`[data-cell="${sel}"]`)?.focus({ preventScroll: true });
  });
  /** Move by visible rows, or jump to the edge of the data. */
  const step1 = (ref: string, dc: number, dr: number, jump: boolean) => {
    const p = parseRef(ref)!;
    const next = (q: { c: number; r: number }) => {
      const k = indexOf(q.r) + dr;
      if (k < 0 || k >= layout.visible.length || q.c + dc < 0 || q.c + dc >= cols) return null;
      return { c: q.c + dc, r: dr ? layout.visible[k] : q.r };
    };
    const full = (q: { c: number; r: number }) => !!values[at(q.c, q.r)];
    let now = p;
    let n = next(now);
    if (!n) return ref;
    if (!jump) return at(n.c, n.r);
    const run = full(now) && full(n);
    while (n) {
      if (run && !full(n)) break;
      now = n;
      if (!run && full(n)) break;
      n = next(now);
    }
    return at(now.c, now.r);
  };

  /* ---- Typing in a cell ---- */
  const startEdit = (text?: string) => {
    if (!editable) return;
    setEditing({ ref: sel, text: text ?? cells[sel] ?? "", typed: text !== undefined });
    reveal(sel);
  };
  const endEdit = (keep: boolean, dc = 0, dr = 0) => {
    if (!editing) return;
    const { ref, text } = editing;
    if (keep && text !== (cells[ref] ?? "") && !put(ref, text)) return;
    setEditing(null);
    wantFocus.current = true;
    if (keep && (dc || dr)) go(step1(ref, dc, dr, false));
  };
  useEffect(() => {
    const el = editor.current;
    if (!el || !editing) return;
    if (document.activeElement !== el) {
      el.focus({ preventScroll: true });
      el.setSelectionRange(el.value.length, el.value.length);
    }
  }, [editing]);
  const listRule = (tab.validation ?? []).find((v) => {
    if (v.kind !== "list" || !editing) return false;
    const x = parseRange(v.range, cols, rows);
    const p = parseRef(editing.ref)!;
    return !!x && p.r >= x.r0 && p.r <= x.r1 && p.c >= x.c0 && p.c <= x.c1;
  });
  const word = editing?.text.startsWith("=")
    ? /(?:^=|[(,+\-*/^&<>=])([A-Za-z]{1,12})$/.exec(editing.text)?.[1]
    : undefined;
  const hints = word ? ALL_FUNCTIONS.filter(([n]) => n.startsWith(word.toUpperCase())).slice(0, 6) : [];
  const takeHint = (fn: string) =>
    setEditing((e) => e && { ...e, text: e.text.slice(0, e.text.length - word!.length) + `${fn}(` });

  /* ---- Formatting ---- */
  const fmt: CellFormat = tab.formats?.[sel] ?? {};
  const format = (patch: Partial<CellFormat> | null) =>
    attempt(() => {
      if ((rect.r1 - rect.r0 + 1) * (rect.c1 - rect.c0 + 1) > 20_000) throw new Error("Select fewer cells to format.");
      return change({ formats: setFormat(tab.formats, rect, patch) });
    });
  const digits = (by: number) => {
    const now =
      fmt.dp ?? (fmt.nf === "percent" ? 0 : fmt.nf ? 2 : (/\.(\d+)$/.exec(values[sel] ?? "")?.[1].length ?? 0));
    format({ dp: Math.max(0, Math.min(8, now + by)) });
  };
  const clear = () => {
    const next = { ...cells };
    for (const ref of Object.keys(cells)) {
      const p = parseRef(ref)!;
      if (p.r >= rect.r0 && p.r <= rect.r1 && p.c >= rect.c0 && p.c <= rect.c1 && !hidden.has(p.r)) delete next[ref];
    }
    change({ cells: next });
  };

  /* ---- Clipboard ---- */
  const toClip = (cut: boolean) => {
    const c = copyCells(tab, values, rect, cut && editable);
    setClip(c);
    return c.text;
  };
  const paste = (text: string) => {
    const same = clip && clip.text === text.replace(/\r\n/g, "\n").replace(/\n$/, "") ? clip : null;
    attempt(() => {
      const r = pasteCells(tab, rect, parseTable(text), same, cols);
      if (change({ cells: r.cells, formats: r.formats, rows: r.rows })) {
        select(at(r.area.c0, r.area.r0), at(r.area.c1, r.area.r1));
        if (same?.cut) setClip(null);
      }
    });
  };
  const copyButton = (cut: boolean) => {
    const text = toClip(cut);
    void navigator.clipboard?.writeText(text).catch(() => undefined);
  };
  const pasteButton = async () => {
    let text = clip?.text ?? "";
    try {
      text = (await navigator.clipboard.readText()) || text;
    } catch {
      // Without permission to read the clipboard, cells copied here can still be pasted.
    }
    if (text) paste(text);
    else setError("Use Ctrl+V (⌘V on a Mac) to paste, or allow this site to read the clipboard.");
  };

  /* ---- Data tools ---- */
  const block = () => (rect.r0 === rect.r1 && rect.c0 === rect.c1 ? regionAround(values, sel, cols, rows) : rect);
  const sort = (down: boolean, col = parseRef(sel)!.c, over?: Rect) => {
    const x = over ?? block();
    if (x.r1 === x.r0) return setError("Select a cell in the table you want to sort.");
    change(sortCells(tab, values, x, col, down, over ? true : hasHeadings(tab, values, x)));
  };
  const toggleFilter = () => {
    if (tab.filter) return change({ filter: undefined });
    const x = block();
    if (x.r1 === x.r0) return setError("Select a cell in the table you want to filter.");
    change({ filter: { range: rangeName(x), hide: {} } });
  };
  const operate = (operation: "duplicates" | "split") =>
    attempt(() => {
      const x = operation === "duplicates" ? block() : rect;
      change({ cells: sheetOperation(cells, rangeName(x), operation, delimiter, cols, rows) });
    });
  const total = (fn: string) => {
    const out = autoSum(values, rect, fn);
    if (!out) {
      setEditing({ ref: sel, text: `=${fn}(`, typed: true });
      return;
    }
    const last = Math.max(...Object.keys(out).map((ref) => parseRef(ref)!.r + 1));
    if (change({ cells: { ...cells, ...out }, rows: Math.max(rows, last) })) go(Object.keys(out)[0]);
  };
  const lines = (axis: "row" | "col", after: boolean, add: boolean) => {
    const [a, b] = axis === "row" ? [rect.r0, rect.r1] : [rect.c0, rect.c1];
    const n = b - a + 1;
    tabAction(() => ({ book: changeLines(wb, tab.id, axis, add && after ? b + 1 : a, add ? n : -n) }));
    select(at(Math.min(rect.c0, cols - 1), rect.r0));
  };
  const found = (what: string) => {
    const w = what.toLowerCase();
    return Object.keys(cells)
      .filter((ref) => cells[ref].toLowerCase().includes(w) || (values[ref] ?? "").toLowerCase().includes(w))
      .map((ref) => ({ ref, ...parseRef(ref)! }))
      .filter((p) => !hidden.has(p.r))
      .sort((p, q) => p.r - q.r || p.c - q.c);
  };
  const findNext = (what: string, back: boolean) => {
    const list = found(what);
    const p = parseRef(sel)!;
    const after = (q: { r: number; c: number }) => q.r > p.r || (q.r === p.r && q.c > p.c);
    const before = (q: { r: number; c: number }) => q.r < p.r || (q.r === p.r && q.c < p.c);
    const hit = back ? (list.filter(before).pop() ?? list[list.length - 1]) : (list.find(after) ?? list[0]);
    if (hit) {
      select(hit.ref, hit.ref, false);
      reveal(hit.ref);
    }
  };
  const replace = (what: string, by: string, every: boolean) => {
    const pattern = new RegExp(what.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
    const list = found(what).filter((q) => cells[q.ref].toLowerCase().includes(what.toLowerCase()));
    const at0 = list.find((q) => q.ref === sel) ?? list[0];
    const next = { ...cells };
    for (const q of every ? list : at0 ? [at0] : []) {
      const v = cells[q.ref].replace(pattern, () => by);
      if (v) next[q.ref] = v;
      else delete next[q.ref];
    }
    if (change({ cells: next }) && !every) findNext(what, false);
  };
  const headersFor = (source: string) => {
    try {
      const src = resolveRange(wb, all, tab, source);
      return sourceHeaders(src.values, src.range);
    } catch {
      return [];
    }
  };

  /* ---- Pointer: select, fill, resize, pick a cell for a formula ---- */
  const cellAt = (t: EventTarget | null) =>
    (t as HTMLElement | null)?.closest?.<HTMLElement>("[data-cell]")?.dataset.cell;
  const follow = (e: PointerEvent | ReactPointerEvent) =>
    cellAt(typeof document.elementFromPoint === "function" ? document.elementFromPoint(e.clientX, e.clientY) : null);
  const drag = (move: (e: PointerEvent) => void, end: (e: PointerEvent) => void = () => undefined) => {
    const stop = (e: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      end(e);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  };
  const onDown = (e: ReactPointerEvent) => {
    const t = e.target as HTMLElement;
    if (e.button !== 0 || t.closest("input, .rap-sh-chart, .rap-sh-filter")) return;
    const handle = t.closest<HTMLElement>("[data-resize]");
    if (handle) {
      e.preventDefault();
      const c = Number(handle.dataset.resize);
      const w = widthOf(tab, c);
      const tag = `width:${uid()}`;
      drag((m) =>
        change(
          { widths: { ...tab.widths, [c]: Math.max(30, Math.min(600, Math.round(w + (m.clientX - e.clientX) / z))) } },
          tag,
        ),
      );
      return;
    }
    if (t.closest(".rap-sh-fillgrip")) {
      e.preventDefault();
      let to: Rect | null = null;
      drag(
        (m) => {
          const ref = follow(m);
          const p = ref && parseRef(ref);
          if (!p) return;
          const down = p.r > rect.r1 ? p.r - rect.r1 : p.r < rect.r0 ? p.r - rect.r0 : 0;
          const side = p.c > rect.c1 ? p.c - rect.c1 : p.c < rect.c0 ? p.c - rect.c0 : 0;
          to =
            !down && !side
              ? null
              : Math.abs(down) >= Math.abs(side)
                ? { ...rect, r0: Math.min(rect.r0, p.r), r1: Math.max(rect.r1, p.r) }
                : { ...rect, c0: Math.min(rect.c0, p.c), c1: Math.max(rect.c1, p.c) };
          setFillTo(to);
        },
        () => {
          setFillTo(null);
          if (!to) return;
          change(fillCells(tab, rect, to));
          select(at(to.c0, to.r0), at(to.c1, to.r1));
        },
      );
      return;
    }
    const col = t.closest<HTMLElement>("[data-col]");
    const row = t.closest<HTMLElement>("[data-row]");
    if (col) {
      const c = Number(col.dataset.col);
      const from = e.shiftKey ? parseRef(sel)!.c : c;
      select(at(from, 0), at(c, rows - 1));
      drag((m) => {
        const p = parseRef(follow(m) ?? "");
        const h = (document.elementFromPoint(m.clientX, m.clientY) as HTMLElement | null)?.closest<HTMLElement>(
          "[data-col]",
        );
        const n = h ? Number(h.dataset.col) : p?.c;
        if (n !== undefined) setSelection({ from: at(from, 0), to: at(n, rows - 1) });
      });
      return;
    }
    if (row) {
      const r = Number(row.dataset.row);
      const from = e.shiftKey ? parseRef(sel)!.r : r;
      select(at(0, from), at(cols - 1, r));
      drag((m) => {
        const h = (document.elementFromPoint(m.clientX, m.clientY) as HTMLElement | null)?.closest<HTMLElement>(
          "[data-row]",
        );
        const n = h ? Number(h.dataset.row) : parseRef(follow(m) ?? "")?.r;
        if (n !== undefined) setSelection({ from: at(0, from), to: at(cols - 1, n) });
      });
      return;
    }
    const ref = cellAt(t);
    if (!ref) return;
    if (editing && editing.text.startsWith("=") && /[=(,+\-*/^&<>:]\s*$/.test(editing.text)) {
      // While writing a formula, pressing a cell adds it, and dragging adds a range.
      e.preventDefault();
      const base = editing.text;
      setEditing({ ...editing, text: base + ref, typed: false });
      drag((m) => {
        const to = follow(m);
        if (to) setEditing({ ...editing, text: base + rangeName(rectOf(ref, to)), typed: false });
      });
      return;
    }
    if (editing) endEdit(true);
    if (e.pointerType === "touch") return; // A tap selects through the click; a swipe scrolls.
    select(e.shiftKey ? sel : ref, ref);
    const from = e.shiftKey ? sel : ref;
    drag((m) => {
      const to = follow(m);
      if (to) setSelection((s) => (s.to === to ? s : { from, to }));
    });
  };
  const onClick = (e: React.MouseEvent) => {
    const f = (e.target as HTMLElement).closest<HTMLElement>(".rap-sh-filter");
    if (f) {
      const r = f.getBoundingClientRect();
      setFilterAt({ col: Number(f.dataset.filter), x: r.left, y: r.bottom + 4 });
      return;
    }
    const ref = cellAt(e.target);
    if (ref && !editing && !e.shiftKey && rect.r0 === rect.r1 && rect.c0 === rect.c1 && ref !== sel) select(ref);
  };

  const onKey = (e: ReactKeyboardEvent) => {
    if ((e.target as HTMLElement).closest("input, button, .rap-sh-chart")) return;
    const mod = e.ctrlKey || e.metaKey;
    const to = e.shiftKey ? selection.to : sel;
    const key = e.key.toLowerCase();
    const move = (ref: string, extend = e.shiftKey) => {
      e.preventDefault();
      go(ref, extend);
    };
    const arrows: Record<string, [number, number]> = {
      ArrowRight: [1, 0],
      ArrowLeft: [-1, 0],
      ArrowDown: [0, 1],
      ArrowUp: [0, -1],
    };
    const p = parseRef(to)!;
    if (arrows[e.key]) return move(step1(to, ...arrows[e.key], mod));
    if (e.key === "Home") return move(at(0, mod ? 0 : p.r));
    if (e.key === "End") return move(at(cols - 1, mod ? layout.visible[layout.visible.length - 1] : p.r));
    if (e.key === "PageDown" || e.key === "PageUp") {
      const n = Math.max(1, Math.floor(view.height / ROW) - 3) * (e.key === "PageDown" ? 1 : -1);
      return move(at(p.c, layout.visible[Math.max(0, Math.min(layout.visible.length - 1, indexOf(p.r) + n))]));
    }
    if (e.key === "Tab") {
      // Leave the grid with Escape first, so Tab can move between cells as in Excel.
      const next = step1(sel, e.shiftKey ? -1 : 1, 0, false);
      if (next !== sel) move(next, false);
      return;
    }
    if (e.key === "Enter") return move(step1(sel, 0, e.shiftKey ? -1 : 1, false), false);
    if (e.key === "F2") {
      e.preventDefault();
      return startEdit();
    }
    if (e.key === "Escape") {
      setClip(null);
      bar.current?.focus();
      return;
    }
    if ((e.key === "Delete" || e.key === "Backspace") && editable) {
      e.preventDefault();
      return clear();
    }
    if (mod) {
      const run: Record<string, () => void> = {
        a: () => {
          const x = regionAround(values, sel, cols, rows);
          const whole = rangeName(x) === range || (x.r0 === x.r1 && x.c0 === x.c1);
          select(whole ? "A1" : at(x.c0, x.r0), whole ? at(cols - 1, rows - 1) : at(x.c1, x.r1));
        },
        b: () => format({ b: !fmt.b }),
        i: () => format({ i: !fmt.i }),
        u: () => format({ u: !fmt.u }),
        d: () => rect.r1 > rect.r0 && change(fillCells(tab, { ...rect, r1: rect.r0 }, rect)),
        f: () => setPane("find"),
      };
      if (run[key]) {
        e.preventDefault();
        run[key]();
      }
      return;
    }
    if (e.key.length === 1 && !e.altKey && editable) {
      e.preventDefault();
      startEdit(e.key);
    }
  };

  /* ---- Ribbon ---- */
  const off = !editable;
  const sum = (
    <Pop label="AutoSum" icon="sum" text="AutoSum" big disabled={off}>
      {(close) => (
        <Choices
          items={[
            { value: "SUM", label: "Sum" },
            { value: "AVERAGE", label: "Average" },
            { value: "COUNT", label: "Count numbers" },
            { value: "MAX", label: "Largest" },
            { value: "MIN", label: "Smallest" },
          ]}
          onPick={(fn) => {
            close();
            total(fn);
          }}
        />
      )}
    </Pop>
  );
  const paneTool = (key: PaneKey, label: string, icon: string, text = label, disabled = off) => (
    <Tool
      label={label}
      text={text}
      icon={icon}
      big
      active={pane === key}
      disabled={disabled}
      on={() => setPane(pane === key ? "" : key)}
    />
  );
  function sizeColumns(reset: boolean, start = rect.c0, end = rect.c1) {
    if (!editable) return;
    const widths = { ...tab.widths };
    for (let c = start; c <= end; c++) {
      if (reset) delete widths[c];
      else {
        const longest = layout.visible.reduce((max, r) => Math.max(max, (values[at(c, r)] ?? "").length), 0);
        widths[c] = Math.max(40, Math.min(480, longest * 8 + 18));
      }
    }
    change({ widths });
  }
  const tabs: RibbonTab[] = [
    {
      key: "home",
      label: "Home",
      body: (
        <>
          <Group label="Undo">
            <Rows
              a={
                <Tool
                  label="Undo"
                  icon="undo"
                  keys="Ctrl+Z"
                  disabled={off || !book.canUndo}
                  on={() => step(book.undo())}
                />
              }
              b={
                <Tool
                  label="Redo"
                  icon="redo"
                  keys="Ctrl+Y"
                  disabled={off || !book.canRedo}
                  on={() => step(book.redo())}
                />
              }
            />
          </Group>
          <Group label="Clipboard">
            <Tool label="Paste" text="Paste" icon="paste" big disabled={off} on={() => void pasteButton()} />
            <Rows
              a={<Tool label="Cut" icon="cut" keys="Ctrl+X" disabled={off} on={() => copyButton(true)} />}
              b={<Tool label="Copy" icon="copy" keys="Ctrl+C" on={() => copyButton(false)} />}
            />
          </Group>
          <Group label="Font">
            <Rows
              a={
                <>
                  <Pick
                    label="Font"
                    width={130}
                    disabled={off}
                    value={fmt.font ?? ""}
                    options={FONTS}
                    onPick={(v) => format({ font: v || undefined })}
                  />
                  <Pick
                    label="Font size"
                    disabled={off}
                    value={String(fmt.size ?? 14)}
                    options={[10, 12, 14, 16, 18, 20, 24, 28, 36, 48].map((n) => [String(n), String(n)])}
                    onPick={(v) => format({ size: v === "14" ? undefined : Number(v) })}
                  />
                </>
              }
              b={
                <>
                  <Tool label="Bold" keys="Ctrl+B" active={!!fmt.b} disabled={off} on={() => format({ b: !fmt.b })}>
                    <b>B</b>
                  </Tool>
                  <Tool label="Italic" keys="Ctrl+I" active={!!fmt.i} disabled={off} on={() => format({ i: !fmt.i })}>
                    <i>I</i>
                  </Tool>
                  <Tool
                    label="Underline"
                    keys="Ctrl+U"
                    active={!!fmt.u}
                    disabled={off}
                    on={() => format({ u: !fmt.u })}
                  >
                    <u>U</u>
                  </Tool>
                  <Tool label="Strikethrough" active={!!fmt.s} disabled={off} on={() => format({ s: !fmt.s })}>
                    <s>S</s>
                  </Tool>
                  <Tool
                    label="Borders"
                    icon="border"
                    active={!!fmt.border}
                    disabled={off}
                    on={() => format({ border: !fmt.border })}
                  />
                  <ColorPop
                    label="Fill colour"
                    none="No fill"
                    value={fmt.fill ?? null}
                    face={<Gi n="highlight" s={16} />}
                    disabled={off}
                    onPick={(c) => format({ fill: c ?? undefined })}
                  />
                  <ColorPop
                    label="Text colour"
                    none="Automatic"
                    value={fmt.color ?? null}
                    face={<b>A</b>}
                    disabled={off}
                    onPick={(c) => format({ color: c ?? undefined })}
                  />
                </>
              }
            />
          </Group>
          <Group label="Alignment">
            <Rows
              a={(["left", "center", "right"] as const).map((a) => (
                <Tool
                  key={a}
                  label={`Align ${a}`}
                  icon={a}
                  active={fmt.align === a}
                  disabled={off}
                  on={() => format({ align: fmt.align === a ? undefined : a })}
                />
              ))}
              b={
                <Tool
                  label="Wrap text"
                  text="Wrap text"
                  icon="wrap"
                  active={!!fmt.wrap}
                  disabled={off}
                  on={() => format({ wrap: !fmt.wrap })}
                />
              }
            />
          </Group>
          <Group label="Number">
            <Rows
              a={
                <Pick
                  label="Number format"
                  width={138}
                  disabled={off}
                  value={fmt.nf === "currency" ? `c:${fmt.cur ?? "USD"}` : (fmt.nf ?? "")}
                  options={[
                    ["", "General"],
                    ["number", "Number"],
                    ["percent", "Percent"],
                    ["text", "Text"],
                    ...CURRENCIES.map((c): [string, string] => [`c:${c}`, `Currency (${c})`]),
                  ]}
                  onPick={(v) =>
                    format(
                      v.startsWith("c:")
                        ? { nf: "currency", cur: v.slice(2) }
                        : { nf: (v || undefined) as CellFormat["nf"], cur: undefined, dp: undefined },
                    )
                  }
                />
              }
              b={
                <>
                  <Tool
                    label="Currency"
                    icon="currency"
                    active={fmt.nf === "currency"}
                    disabled={off}
                    on={() =>
                      format(fmt.nf === "currency" ? { nf: undefined, cur: undefined } : { nf: "currency", cur: "USD" })
                    }
                  />
                  <Tool
                    label="Percent"
                    active={fmt.nf === "percent"}
                    disabled={off}
                    on={() => format({ nf: fmt.nf === "percent" ? undefined : "percent" })}
                  >
                    <b>%</b>
                  </Tool>
                  <Tool
                    label="Thousands separator"
                    active={fmt.nf === "number"}
                    disabled={off}
                    on={() => format({ nf: fmt.nf === "number" ? undefined : "number" })}
                  >
                    <b>,</b>
                  </Tool>
                  <Tool label="Fewer decimals" disabled={off} on={() => digits(-1)}>
                    <small>.0</small>
                  </Tool>
                  <Tool label="More decimals" disabled={off} on={() => digits(1)}>
                    <small>.00</small>
                  </Tool>
                </>
              }
            />
          </Group>
          <Group label="Cells">
            {paneTool("rules", "Colour rules", "rules", "Colour rules")}
            <Rows
              a={
                <Pop label="Insert cells" icon="rowbelow" text="Insert" disabled={off}>
                  {(close) => (
                    <Choices
                      items={[
                        { value: "ra", label: "Row above" },
                        { value: "rb", label: "Row below" },
                        { value: "cl", label: "Column left" },
                        { value: "cr", label: "Column right" },
                      ]}
                      onPick={(v) => {
                        close();
                        lines(v[0] === "r" ? "row" : "col", v === "rb" || v === "cr", true);
                      }}
                    />
                  )}
                </Pop>
              }
              b={
                <Pop label="Delete cells" icon="rowdelete" text="Delete" disabled={off}>
                  {(close) => (
                    <Choices
                      items={[
                        { value: "row", label: "Delete rows" },
                        { value: "col", label: "Delete columns" },
                      ]}
                      onPick={(v) => {
                        close();
                        lines(v as "row" | "col", false, false);
                      }}
                    />
                  )}
                </Pop>
              }
            />
          </Group>
          <Group label="Editing">
            {sum}
            <Rows
              a={
                <Tool
                  label="Find and replace"
                  text="Find"
                  icon="find"
                  keys="Ctrl+F"
                  active={pane === "find"}
                  on={() => setPane(pane === "find" ? "" : "find")}
                />
              }
              b={
                <Pop label="Clear" icon="clear" text="Clear" disabled={off}>
                  {(close) => (
                    <Choices
                      items={[
                        { value: "all", label: "Clear all" },
                        { value: "text", label: "Clear contents" },
                        { value: "look", label: "Clear formats" },
                      ]}
                      onPick={(v) => {
                        close();
                        if (v === "text") clear();
                        else if (v === "look") format(null);
                        else {
                          const next = { ...cells };
                          for (const ref of refs(rect)) delete next[ref];
                          change({ cells: next, formats: setFormat(tab.formats, rect, null) });
                        }
                      }}
                    />
                  )}
                </Pop>
              }
            />
          </Group>
        </>
      ),
    },
    {
      key: "insert",
      label: "Insert",
      body: (
        <>
          <Group label="Tables">{paneTool("pivot", "PivotTable", "pivot")}</Group>
          <Group label="Charts">{paneTool("chart", "Chart", "chart")}</Group>
          <Group label="Comments">
            <Tool label="Comment on this file" text="Comment" icon="comment" big on={() => openPanel("comments")} />
          </Group>
        </>
      ),
    },
    {
      key: "layout",
      label: "Layout",
      body: (
        <>
          <Group label="Columns">
            <Tool
              label="Fit selected columns"
              text="AutoFit"
              icon="fit"
              big
              disabled={off}
              on={() => sizeColumns(false)}
            />
            <Tool
              label="Reset column width"
              text="Reset width"
              icon="textcols"
              big
              disabled={off}
              on={() => sizeColumns(true)}
            />
          </Group>
          <Group label="Rows">
            <Tool
              label="Insert row above"
              text="Above"
              icon="rowabove"
              big
              disabled={off}
              on={() => lines("row", false, true)}
            />
            <Tool
              label="Insert row below"
              text="Below"
              icon="rowbelow"
              big
              disabled={off}
              on={() => lines("row", true, true)}
            />
          </Group>
        </>
      ),
    },
    {
      key: "formulas",
      label: "Formulas",
      body: (
        <>
          <Group label="Add up">{sum}</Group>
          <Group label="Function library">
            {FUNCTION_HELP.map(([group, items]) => (
              <Pop key={group} label={group} icon="fx" text={group} big disabled={off} width={320}>
                {(close) => (
                  <Choices
                    items={items.map(([n, use, about]) => ({
                      value: n,
                      name: n,
                      label: (
                        <span className="rap-of-fn">
                          <b>{use}</b>
                          <small>{about}</small>
                        </span>
                      ),
                    }))}
                    onPick={(n) => {
                      close();
                      setEditing({ ref: sel, text: n === "TODAY" ? "=TODAY()" : `=${n}(`, typed: true });
                    }}
                  />
                )}
              </Pop>
            ))}
          </Group>
          <Group label="Check">
            <Tool
              label="Show formulas"
              text="Show formulas"
              icon="code"
              big
              active={formulas}
              on={() => setFormulas(!formulas)}
            />
          </Group>
        </>
      ),
    },
    {
      key: "data",
      label: "Data",
      body: (
        <>
          <Group label="Get data">
            <Tool
              label="Import .xlsx"
              text="From file"
              icon="importfile"
              big
              disabled={off}
              on={() => file.current?.click()}
            />
          </Group>
          <Group label="Sort and filter">
            <Rows
              a={<Tool label="Sort A to Z" text="A to Z" icon="sortaz" disabled={off} on={() => sort(false)} />}
              b={<Tool label="Sort Z to A" text="Z to A" icon="sortza" disabled={off} on={() => sort(true)} />}
            />
            <Tool
              label="Filter"
              text="Filter"
              icon="filter"
              big
              active={!!tab.filter}
              disabled={off}
              on={toggleFilter}
            />
          </Group>
          <Group label="Data tools">
            <Tool
              label="Remove duplicates"
              text="Remove duplicates"
              icon="dupes"
              big
              disabled={off}
              on={() => operate("duplicates")}
            />
            <Pop label="Text to columns" text="Text to columns" icon="textcols" big disabled={off} width={240}>
              {(close) => (
                <form
                  className="grid gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    close();
                    operate("split");
                  }}
                >
                  <label className="rap-of-popfield">
                    Split {range} at each
                    <input aria-label="Delimiter" value={delimiter} onChange={(e) => setDelimiter(e.target.value)} />
                  </label>
                  <Btn sm disabled={!delimiter}>
                    Split
                  </Btn>
                </form>
              )}
            </Pop>
            {paneTool("validation", "Data validation", "validate")}
          </Group>
        </>
      ),
    },
    reviewTab(openPanel),
    {
      key: "view",
      label: "View",
      body: (
        <>
          <Group label="Freeze">
            <Tool
              label={tab.freezeRow ? "Unfreeze first row" : "Freeze first row"}
              text="First row"
              icon="freezerow"
              big
              active={!!tab.freezeRow}
              disabled={off}
              on={() => change({ freezeRow: !tab.freezeRow })}
            />
            <Tool
              label={tab.freezeColumn ? "Unfreeze first column" : "Freeze first column"}
              text="First column"
              icon="freezecol"
              big
              active={!!tab.freezeColumn}
              disabled={off}
              on={() => change({ freezeColumn: !tab.freezeColumn })}
            />
          </Group>
          <Group label="Show">
            <Tool
              label="Gridlines"
              text="Gridlines"
              icon="gridlines"
              big
              active={!tab.noGrid}
              disabled={off}
              on={() => change({ noGrid: !tab.noGrid || undefined })}
            />
            <Tool
              label="Show formulas in cells"
              text="Formulas"
              icon="code"
              big
              active={formulas}
              on={() => setFormulas(!formulas)}
            />
          </Group>
          <Group label="Zoom">
            <Tool label="Zoom to 100%" text="100%" icon="zoomin" big on={() => setZoom(100)} />
          </Group>
        </>
      ),
    },
  ];
  const cellMenu: Action[] = [
    { label: "Cut", key: "Ctrl X", off, run: () => copyButton(true) },
    { label: "Copy", key: "Ctrl C", run: () => copyButton(false) },
    { label: "Paste", key: "Ctrl V", off, run: () => void pasteButton() },
    { label: "Insert row above", off, line: true, run: () => lines("row", false, true) },
    { label: "Insert column left", off, run: () => lines("col", false, true) },
    { label: rect.r1 > rect.r0 ? "Delete rows" : "Delete row", off, run: () => lines("row", false, false) },
    { label: rect.c1 > rect.c0 ? "Delete columns" : "Delete column", off, run: () => lines("col", false, false) },
    { label: "Clear contents", off, line: true, run: clear },
    { label: "Sort A to Z", off, run: () => sort(false) },
    { label: "Sort Z to A", off, run: () => sort(true) },
    { label: "Comment", icon: "comment", line: true, run: () => openPanel("comments") },
  ];
  const stats = useMemo(() => (rangeName(rect).includes(":") ? totals(values, rect) : null), [values, rect]);
  const short = (n: number) => (Math.round(n * 100) / 100).toLocaleString("en-US");
  const now = boxOf(rect);
  const editBox = editing ? boxOf(rectOf(editing.ref)) : null;
  const barText = bad?.ref === sel ? bad.text : editing ? editing.text : (cells[sel] ?? "");
  const rowProps = {
    tab,
    cols,
    values,
    remote,
    formulas,
  };
  const drawRow = (r: number, top?: number) => (
    <SheetRow
      key={r}
      r={r}
      {...rowProps}
      height={layout.tall.get(r) ?? ROW}
      firstSelected={r >= rect.r0 && r <= rect.r1 ? rect.c0 : -1}
      lastSelected={r >= rect.r0 && r <= rect.r1 ? rect.c1 : -1}
      active={parseRef(sel)!.r === r ? parseRef(sel)!.c : -1}
      top={top}
      filter={filterRect && filterRect.r0 === r && editable ? pairOf(filterRect.c0, filterRect.c1) : null}
    />
  );
  return (
    <div
      className="rap-of-app"
      onKeyDown={(e) => {
        if ((e.target as HTMLElement).closest("aside, [role=dialog]") || editing) return;
        const mod = e.ctrlKey || e.metaKey;
        const key = e.key.toLowerCase();
        if (mod && (key === "z" || key === "y")) {
          e.preventDefault();
          step(key === "y" || e.shiftKey ? book.redo() : book.undo());
        }
      }}
    >
      <Ribbon
        tabs={tabs}
        active={ribbon}
        onTab={setRibbon}
        file={[
          { label: "Open .xlsx or .csv", icon: "upload", off, run: () => file.current?.click() },
          { label: "Export as Excel (.xlsx)", icon: "download", run: () => void exportXlsx() },
          { label: "Export this sheet as .csv", icon: "download", run: exportCsv },
          { label: "Print or save as PDF", icon: "file", run: printSheet },
          { label: "Version history", icon: "history", line: true, run: () => openPanel("versions") },
          { label: "Share", icon: "users", off: doc.my_role !== "OWNER", run: () => openPanel("share") },
        ]}
      />
      <input
        ref={file}
        type="file"
        accept=".xlsx,.csv"
        hidden
        aria-label="Import an Excel workbook"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (
            f &&
            (!Object.keys(cells).length || (await sure("Replace this workbook with the file?", "Replace", "You can undo this.", true)))
          )
            void open(f);
        }}
      />
      <div className="rap-sh-bar">
        <input
          aria-label="Name box"
          className="is-name"
          value={name ?? range}
          onFocus={(e) => e.target.select()}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => setName(null)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            const x = parseRange(name ?? "", cols, rows);
            if (!x) return setError("Type a cell or range on this sheet, for example B4 or A1:C10.");
            select(at(x.c0, x.r0), at(x.c1, x.r1));
            reveal(at(x.c0, x.r0));
          }}
        />
        <span aria-hidden>
          <Gi n="fx" s={18} />
        </span>
        <label className="sr-only" htmlFor="formula-bar">
          Cell contents
        </label>
        <input
          ref={bar}
          id="formula-bar"
          autoComplete="off"
          spellCheck={false}
          placeholder={editable ? "Type a value or a formula such as =SUM(A1:A5)" : ""}
          value={barText}
          readOnly={!editable}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              setBad(null);
              select(sel);
              reveal(sel);
            }
          }}
          onBlur={() => book.seal()}
          onChange={(e) => {
            const text = e.target.value;
            setBad(put(sel, text, `bar:${sel}`) ? null : { ref: sel, text });
          }}
        />
      </div>
      {error && <Notice text={error} onDismiss={() => setError("")} />}
      <div className="rap-sh-main">
        <div
          ref={grid}
          className={cx("rap-sh-grid", tab.noGrid && "is-plain")}
          role="grid"
          aria-label={`Spreadsheet ${tab.name}`}
          aria-rowcount={rows + 1}
          aria-colcount={cols + 1}
          aria-multiselectable
          onScroll={measure}
          onPointerDown={onDown}
          onClick={onClick}
          onDoubleClick={(e) => {
            const h = (e.target as HTMLElement).closest<HTMLElement>("[data-resize]");
            if (h && editable) {
              const c = Number(h.dataset.resize);
              sizeColumns(false, c, c);
            } else if (cellAt(e.target)) startEdit();
          }}
          onKeyDown={onKey}
          onContextMenu={(e) => {
            const ref = cellAt(e.target);
            if (!ref) return;
            e.preventDefault();
            const p = parseRef(ref)!;
            if (p.r < rect.r0 || p.r > rect.r1 || p.c < rect.c0 || p.c > rect.c1) select(ref);
            setMenu({ x: e.clientX, y: e.clientY });
          }}
          onCopy={(e) => {
            if ((e.target as HTMLElement).closest("input")) return;
            e.preventDefault();
            e.clipboardData.setData("text/plain", toClip(false));
          }}
          onCut={(e) => {
            if ((e.target as HTMLElement).closest("input")) return;
            e.preventDefault();
            e.clipboardData.setData("text/plain", toClip(true));
          }}
          onPaste={(e) => {
            if ((e.target as HTMLElement).closest("input") || !editable) return;
            e.preventDefault();
            paste(e.clipboardData.getData("text/plain"));
          }}
        >
          <div className="rap-sh-sheet" style={{ width: layout.width + HEAD_W, zoom: z }}>
            <table role="presentation" style={{ width: layout.width + HEAD_W }}>
              <colgroup>
                <col style={{ width: HEAD_W }} />
                {Array.from({ length: cols }, (_, c) => (
                  <col key={c} style={{ width: widthOf(tab, c) }} />
                ))}
              </colgroup>
              <thead>
                <tr style={{ height: ROW }}>
                  <th>
                    <button
                      type="button"
                      tabIndex={-1}
                      aria-label="Select all"
                      onClick={() => select("A1", at(cols - 1, rows - 1))}
                    />
                  </th>
                  {Array.from({ length: cols }, (_, c) => (
                    <th
                      key={c}
                      scope="col"
                      className={tab.freezeColumn && c === 0 ? "is-pinned" : undefined}
                      data-col={c}
                      data-on={c >= rect.c0 && c <= rect.c1 ? "" : undefined}
                    >
                      {colName(c)}
                      {editable && <span data-resize={c} aria-hidden />}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {tab.freezeRow && !hidden.has(0) && drawRow(0, ROW)}
                {i0 > (tab.freezeRow ? 1 : 0) && (
                  <tr aria-hidden style={{ height: layout.tops[i0] - (tab.freezeRow ? (layout.tops[1] ?? 0) : 0) }} />
                )}
                {layout.visible.slice(i0, i1 + 1).map((r) => drawRow(r))}
                {i1 < layout.visible.length - 1 && (
                  <tr aria-hidden style={{ height: layout.height - layout.tops[i1 + 1] }} />
                )}
              </tbody>
            </table>
            <div className="rap-sh-sel" data-many={range.includes(":")} style={now} aria-hidden>
              {editable && !editing && <span className="rap-sh-fillgrip" />}
            </div>
            {fillTo && <div className="rap-sh-fillbox" style={boxOf(fillTo)} aria-hidden />}
            {clip && <div className="rap-sh-clip" style={boxOf(clip.from)} aria-hidden />}
            {editing && editBox && (
              <div
                className="rap-sh-edit"
                style={{ top: editBox.top, left: editBox.left, minWidth: editBox.width, height: editBox.height }}
              >
                <input
                  ref={editor}
                  aria-label={`Edit ${editing.ref}`}
                  autoComplete="off"
                  spellCheck={false}
                  list={listRule ? "rap-sh-options" : undefined}
                  size={Math.max(4, editing.text.length + 2)}
                  value={editing.text}
                  onChange={(e) => setEditing({ ...editing, text: e.target.value })}
                  onBlur={() => endEdit(true)}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    const plain = editing.typed && !editing.text.startsWith("=");
                    const arrows: Record<string, [number, number]> = {
                      ArrowRight: [1, 0],
                      ArrowLeft: [-1, 0],
                      ArrowDown: [0, 1],
                      ArrowUp: [0, -1],
                    };
                    if (e.key === "Tab" && hints.length) (e.preventDefault(), takeHint(hints[0][0]));
                    else if (e.key === "Enter") (e.preventDefault(), endEdit(true, 0, e.shiftKey ? -1 : 1));
                    else if (e.key === "Tab") (e.preventDefault(), endEdit(true, e.shiftKey ? -1 : 1, 0));
                    else if (e.key === "Escape") (e.preventDefault(), endEdit(false));
                    else if (plain && arrows[e.key] && !listRule) (e.preventDefault(), endEdit(true, ...arrows[e.key]));
                  }}
                />
                {listRule && (
                  <datalist id="rap-sh-options">
                    {listRule.options.split(",").map((o) => (
                      <option key={o} value={o.trim()} />
                    ))}
                  </datalist>
                )}
                {hints.length > 0 && (
                  <ul>
                    {hints.map(([n, use, about]) => (
                      <li key={n}>
                        <button
                          type="button"
                          tabIndex={-1}
                          onMouseDown={(e) => {
                            e.preventDefault();
                            takeHint(n);
                          }}
                        >
                          <b>{use}</b>
                          <small>{about}</small>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            {(tab.charts ?? []).map((chart, k) => {
              let chartValues: Cells = {};
              let chartRange = chart.range;
              try {
                const src = resolveRange(wb, all, tab, chart.range);
                chartValues = src.values;
                chartRange = src.range;
              } catch {
                // SheetChart reports the empty range.
              }
              const usedTo = Math.max(1, ...Object.keys(cells).map((ref) => parseRef(ref)!.c + 2));
              const x = chart.x ?? layout.lefts[Math.min(usedTo, cols - 1)] ?? 0;
              const y = chart.y ?? 24 + k * 340;
              return (
                <div
                  key={chart.id}
                  className="rap-sh-chart"
                  style={{ left: x + HEAD_W, top: y + ROW }}
                  onPointerDown={(e) => {
                    if (!editable || (e.target as HTMLElement).closest("button")) return;
                    e.preventDefault();
                    const tag = `chart:${uid()}`;
                    drag((m) =>
                      change(
                        {
                          charts: tab.charts!.map((c) =>
                            c.id === chart.id
                              ? {
                                  ...c,
                                  x: Math.max(0, Math.round(x + (m.clientX - e.clientX) / z)),
                                  y: Math.max(0, Math.round(y + (m.clientY - e.clientY) / z)),
                                }
                              : c,
                          ),
                        },
                        tag,
                      ),
                    );
                  }}
                >
                  <SheetChart
                    spec={{ ...chart, range: chartRange }}
                    label={chart.range}
                    values={chartValues}
                    editable={editable}
                    onRemove={() => change({ charts: tab.charts!.filter((c) => c.id !== chart.id) })}
                  />
                </div>
              );
            })}
          </div>
          {editable && rows < 5000 && (
            <button type="button" className="rap-sh-more" onClick={() => change({ rows: Math.min(rows + 100, 5000) })}>
              Add 100 rows
            </button>
          )}
        </div>
        {pane === "chart" && (
          <Pane title="New chart" onClose={() => setPane("")}>
            <ChartForm
              range={range.includes(":") ? range : rangeName(regionAround(values, sel, cols, rows))}
              onCancel={() => setPane("")}
              onInsert={(chart: ChartSpec) =>
                attempt(() => {
                  const src = resolveRange(wb, all, tab, chart.range);
                  readRange(src.range, cols, src.sheet.rows);
                  // Beside the data, under any chart already there.
                  const right = Math.max(1, ...Object.keys(cells).map((ref) => parseRef(ref)!.c + 2));
                  const place = {
                    x: layout.lefts[Math.min(right, cols - 1)],
                    y: 24 + (tab.charts?.length ?? 0) * 340,
                  };
                  if (change({ charts: [...(tab.charts ?? []), { ...chart, ...place }] })) setPane("");
                })
              }
            />
          </Pane>
        )}
        {pane === "pivot" && (
          <Pane title="New PivotTable" onClose={() => setPane("")}>
            <PivotForm
              range={range.includes(":") ? range : rangeName(regionAround(values, sel, cols, rows))}
              newSheetName={nextSheetName(wb.sheets, "Pivot")}
              headersFor={headersFor}
              onCancel={() => setPane("")}
              onInsert={(pivot: PivotSpec, placement: "new" | "range") =>
                attempt(() => {
                  const src = resolveRange(wb, all, tab, pivot.source);
                  readRange(src.range, cols, src.sheet.rows);
                  if (!pivot.rows.trim() || !pivot.values.trim())
                    throw new Error("Choose a rows field and a values field.");
                  // Qualify the source so the pivot keeps reading this tab wherever it is placed.
                  const spec = { ...pivot, source: `${quoteSheet(src.sheet.name)}!${src.range.toUpperCase()}` };
                  const ok =
                    placement === "new"
                      ? tabAction(() => {
                          const added = addSheet(wb, nextSheetName(wb.sheets, "Pivot"));
                          return {
                            book: {
                              ...added.book,
                              sheets: added.book.sheets.map((s) =>
                                s.id === added.id ? { ...s, pivots: [{ ...spec, target: "A1" }] } : s,
                              ),
                            },
                            active: added.id,
                          };
                        })
                      : change({ pivots: [...(tab.pivots ?? []), spec] });
                  if (ok) {
                    setPane("");
                    select("A1", "A1", false);
                  }
                })
              }
            />
          </Pane>
        )}
        {pane === "find" && (
          <Pane title="Find and replace" onClose={() => setPane("")}>
            <FindPane editable={editable} count={(w) => found(w).length} onFind={findNext} onReplace={replace} />
          </Pane>
        )}
        {pane === "validation" && (
          <Pane title="Data validation" onClose={() => setPane("")}>
            <ValidationPane
              range={range}
              rules={tab.validation ?? []}
              editable={editable}
              onAdd={(rule) =>
                attempt(() => {
                  officeRange(rule.range, cols, rows);
                  change({ validation: [...(tab.validation ?? []), rule] });
                })
              }
              onRemove={(i) => change({ validation: tab.validation!.filter((_, k) => k !== i) })}
            />
          </Pane>
        )}
        {pane === "rules" && (
          <Pane title="Colour rules" onClose={() => setPane("")}>
            <RulesPane
              range={range}
              rules={tab.rules ?? []}
              editable={editable}
              onAdd={(rule) => change({ rules: [...(tab.rules ?? []), rule] })}
              onRemove={(i) => change({ rules: tab.rules!.filter((_, k) => k !== i) })}
            />
          </Pane>
        )}
      </div>
      {(tab.pivots ?? []).map((p) => (
        <p key={p.id} className="rap-sh-pivotnote">
          PivotTable at {p.target.toUpperCase()} from {p.source}: {p.agg} of {p.values} by {p.rows}
          {p.columns && ` and ${p.columns}`}
          {editable && (
            <button
              type="button"
              onClick={() => {
                const next = { ...cells };
                for (const ref of p.area ?? []) delete next[ref];
                change({ cells: next, pivots: tab.pivots!.filter((x) => x.id !== p.id) });
              }}
            >
              Remove PivotTable
            </button>
          )}
        </p>
      ))}
      <footer className="rap-of-status is-sheet">
        <SheetTabs
          book={wb}
          activeId={tab.id}
          editable={editable}
          onSelect={(id) => {
            if (id === tab.id) return;
            setActiveId(id);
            select("A1", "A1", false);
            setClip(null);
            if (grid.current) grid.current.scrollTop = 0;
          }}
          onAdd={() => {
            tabAction(() => {
              const added = addSheet(wb);
              return { book: added.book, active: added.id };
            });
            select("A1", "A1", false);
          }}
          onCopy={(s) =>
            tabAction(() => {
              let n = 2;
              while (wb.sheets.some((x) => x.name === `${s.name.slice(0, 26)} (${n})`)) n++;
              const added = addSheet(wb, `${s.name.slice(0, 26)} (${n})`);
              return {
                book: {
                  ...added.book,
                  sheets: added.book.sheets.map((x) =>
                    x.id === added.id ? { ...structuredClone(s), id: x.id, name: x.name, pivots: undefined } : x,
                  ),
                },
                active: added.id,
              };
            })
          }
          onRename={(id, n) => tabAction(() => ({ book: renameSheet(wb, id, n) }))}
          onDelete={(id) => {
            const i = wb.sheets.findIndex((s) => s.id === id);
            tabAction(() => {
              const next = deleteSheet(wb, id);
              return { book: next, active: id === tab.id ? next.sheets[Math.max(0, i - 1)].id : tab.id };
            });
          }}
          onMove={(id, delta) => tabAction(() => ({ book: moveSheet(wb, id, delta) }))}
        />
        <i />
        <div className="rap-sh-summary">
          {hidden.size > 0 && (
            <span>
              {filterRect!.r1 - filterRect!.r0 - hidden.size} of {filterRect!.r1 - filterRect!.r0} rows shown
            </span>
          )}
          {stats && stats.numbers > 0 && (
            <>
              <span>Average: {short(stats.average)}</span>
              <span className="is-wide">Min: {short(stats.min)}</span>
              <span className="is-wide">Max: {short(stats.max)}</span>
            </>
          )}
          {stats && <span>Count: {stats.count}</span>}
          {stats && stats.numbers > 0 && <span>Sum: {short(stats.sum)}</span>}
        </div>
        <Zoom value={zoom} onChange={setZoom} />
      </footer>
      {menu && <Menu at={menu} label={`Cell ${range}`} items={cellMenu} onClose={() => setMenu(null)} />}
      {filterAt && filterRect && (
        <FilterBox
          key={filterAt.col}
          at={filterAt}
          editable={editable}
          hidden={tab.filter?.hide[filterAt.col] ?? []}
          values={[
            ...new Set(
              Array.from(
                { length: filterRect.r1 - filterRect.r0 },
                (_, k) => values[at(filterAt.col, filterRect.r0 + 1 + k)] ?? "",
              ),
            ),
          ].sort(new Intl.Collator(undefined, { numeric: true }).compare)}
          onClose={() => setFilterAt(null)}
          onSort={(down) => {
            setFilterAt(null);
            sort(down, filterAt.col, filterRect);
          }}
          onApply={(hide) => {
            setFilterAt(null);
            const next = { ...tab.filter!.hide };
            if (hide.length) next[filterAt.col] = hide;
            else delete next[filterAt.col];
            change({ filter: { ...tab.filter!, hide: next } });
          }}
        />
      )}
    </div>
  );
}

/** The same pair object for the same numbers, so memoised rows are not drawn again. */
const pairs = new Map<string, [number, number]>();
const pairOf = (a: number, b: number): [number, number] => {
  const k = `${a}:${b}`;
  if (!pairs.has(k)) pairs.set(k, [a, b]);
  return pairs.get(k)!;
};
