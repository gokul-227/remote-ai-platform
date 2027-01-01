import { useEffect, useRef, useState, type ReactNode } from "react";
import { Menu, type Action } from "../files/parts";
import { Btn, Field, cx, inputCls } from "../rap_kit";
import type { Book, ColorRule, SheetRule, SheetTab } from "../sheet_book";
import { Gi } from "./icons";
import { sure } from "../sure";

/** A tool panel at the right of the grid. */
export function Pane({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <aside className="rap-of-pane" aria-label={title} onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <header>
        <h2>{title}</h2>
        <button type="button" className="rap-of-act" aria-label={`Close ${title.toLowerCase()}`} onClick={onClose}>
          <Gi n="close" s={18} />
        </button>
      </header>
      <div>{children}</div>
    </aside>
  );
}

export function FindPane({
  count,
  editable,
  onFind,
  onReplace,
}: {
  count: (what: string) => number;
  editable: boolean;
  onFind: (what: string, back: boolean) => void;
  onReplace: (what: string, by: string, all: boolean) => void;
}) {
  const [what, setWhat] = useState("");
  const [by, setBy] = useState("");
  const n = what ? count(what) : 0;
  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (n) onFind(what, false);
      }}
    >
      <Field label="Find">
        <input autoFocus className={inputCls} value={what} onChange={(e) => setWhat(e.target.value)} />
      </Field>
      {what && <p aria-live="polite">{n === 1 ? "1 cell" : `${n} cells`}</p>}
      <div className="rap-of-row">
        <button type="button" className="rap-fl-new" disabled={!n} onClick={() => onFind(what, true)}>
          Previous
        </button>
        <Btn disabled={!n}>Next</Btn>
      </div>
      {editable && (
        <>
          <Field label="Replace with">
            <input className={inputCls} value={by} onChange={(e) => setBy(e.target.value)} />
          </Field>
          <div className="rap-of-row">
            <button type="button" className="rap-fl-new" disabled={!n} onClick={() => onReplace(what, by, false)}>
              Replace
            </button>
            <button type="button" className="rap-fl-new" disabled={!n} onClick={() => onReplace(what, by, true)}>
              Replace all
            </button>
          </div>
        </>
      )}
    </form>
  );
}

export function ValidationPane({
  range,
  rules,
  editable,
  onAdd,
  onRemove,
}: {
  range: string;
  rules: SheetRule[];
  editable: boolean;
  onAdd: (r: SheetRule) => void;
  onRemove: (i: number) => void;
}) {
  const [kind, setKind] = useState<SheetRule["kind"]>("list");
  const [options, setOptions] = useState("");
  return (
    <div className="grid gap-3">
      <p>
        Cells <b>{range}</b> accept:
      </p>
      <Field label="Validation">
        <select className={inputCls} value={kind} onChange={(e) => setKind(e.target.value as SheetRule["kind"])}>
          <option value="list">Values from a list</option>
          <option value="number">Numbers only</option>
        </select>
      </Field>
      {kind === "list" && (
        <Field label="Allowed values, comma separated">
          <input
            className={inputCls}
            placeholder="To do, Doing, Done"
            value={options}
            onChange={(e) => setOptions(e.target.value)}
          />
        </Field>
      )}
      <Btn disabled={!editable || (kind === "list" && !options.trim())} onClick={() => onAdd({ range, kind, options })}>
        Apply validation
      </Btn>
      {rules.length > 0 && <h3>Rules on this sheet</h3>}
      <ul className="rap-of-rules">
        {rules.map((r, i) => (
          <li key={i}>
            <span>
              <b>{r.range}</b> {r.kind === "number" ? "Numbers only" : r.options}
            </span>
            <button
              type="button"
              aria-label={`Remove rule ${r.range}`}
              disabled={!editable}
              onClick={() => onRemove(i)}
            >
              <Gi n="trash" s={16} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

const RULE_COLORS: [string, string][] = [
  ["#c9f0d2", "Green"],
  ["#ffd9d9", "Red"],
  ["#fff0b8", "Yellow"],
  ["#cfe3ff", "Blue"],
];
const OPS: [ColorRule["op"], string][] = [
  [">", "is more than"],
  ["<", "is less than"],
  ["=", "is equal to"],
  ["contains", "contains"],
];
export function RulesPane({
  range,
  rules,
  editable,
  onAdd,
  onRemove,
}: {
  range: string;
  rules: ColorRule[];
  editable: boolean;
  onAdd: (r: ColorRule) => void;
  onRemove: (i: number) => void;
}) {
  const [op, setOp] = useState<ColorRule["op"]>(">");
  const [value, setValue] = useState("");
  const [color, setColor] = useState(RULE_COLORS[0][0]);
  return (
    <div className="grid gap-3">
      <p>
        Colour cells in <b>{range}</b> when the value
      </p>
      <Field label="Condition">
        <select className={inputCls} value={op} onChange={(e) => setOp(e.target.value as ColorRule["op"])}>
          {OPS.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Value">
        <input className={inputCls} value={value} onChange={(e) => setValue(e.target.value)} />
      </Field>
      <div className="rap-of-rulecolors" role="group" aria-label="Colour">
        {RULE_COLORS.map(([c, n]) => (
          <button
            key={c}
            type="button"
            aria-label={n}
            aria-pressed={color === c}
            style={{ background: c }}
            onClick={() => setColor(c)}
          />
        ))}
      </div>
      <Btn disabled={!editable || !value.trim()} onClick={() => onAdd({ range, op, value: value.trim(), color })}>
        Add colour rule
      </Btn>
      {rules.length > 0 && <h3>Rules on this sheet</h3>}
      <ul className="rap-of-rules">
        {rules.map((r, i) => (
          <li key={i}>
            <i style={{ background: r.color }} />
            <span>
              <b>{r.range}</b> {OPS.find(([v]) => v === r.op)?.[1]} {r.value}
            </span>
            <button
              type="button"
              aria-label={`Remove colour rule ${r.range}`}
              disabled={!editable}
              onClick={() => onRemove(i)}
            >
              <Gi n="trash" s={16} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Choose which values of a column stay visible. */
export function FilterBox({
  at,
  values,
  hidden,
  editable,
  onSort,
  onApply,
  onClose,
}: {
  at: { x: number; y: number };
  values: string[];
  hidden: string[];
  editable: boolean;
  onSort: (down: boolean) => void;
  onApply: (hidden: string[]) => void;
  onClose: () => void;
}) {
  const [off, setOff] = useState(new Set(hidden));
  const [q, setQ] = useState("");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && onClose();
    document.addEventListener("pointerdown", away);
    box.current?.querySelector("input")?.focus();
    return () => document.removeEventListener("pointerdown", away);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const list = values.filter((v) => v.toLowerCase().includes(q.toLowerCase()));
  return (
    <div
      ref={box}
      role="dialog"
      aria-label="Filter"
      className="rap-of-pop rap-sh-filterbox"
      style={{ left: Math.min(at.x, window.innerWidth - 268), top: Math.min(at.y, window.innerHeight - 400) }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") onClose();
      }}
    >
      <div className="rap-of-choices">
        <button type="button" disabled={!editable} onClick={() => onSort(false)}>
          <Gi n="sortaz" /> Sort A to Z
        </button>
        <button type="button" disabled={!editable} onClick={() => onSort(true)}>
          <Gi n="sortza" /> Sort Z to A
        </button>
      </div>
      <input
        className={inputCls}
        placeholder="Search values"
        aria-label="Search values"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      <div className="rap-sh-values">
        <label>
          <input
            type="checkbox"
            checked={!list.some((v) => off.has(v))}
            onChange={(e) => {
              const next = new Set(off);
              for (const v of list)
                if (e.target.checked) next.delete(v);
                else next.add(v);
              setOff(next);
            }}
          />
          Select all
        </label>
        {list.slice(0, 500).map((v) => (
          <label key={v}>
            <input
              type="checkbox"
              checked={!off.has(v)}
              onChange={() => {
                const next = new Set(off);
                if (!next.delete(v)) next.add(v);
                setOff(next);
              }}
            />
            {v || "(Blanks)"}
          </label>
        ))}
      </div>
      <div className="rap-of-row">
        <button type="button" className="rap-fl-new" onClick={onClose}>
          Cancel
        </button>
        <Btn sm disabled={!editable || off.size >= values.length} onClick={() => onApply([...off])}>
          Apply
        </Btn>
      </div>
    </div>
  );
}

/** Excel-style sheet tabs. The menu of the open tab renames, moves and deletes it. */
export function SheetTabs({
  book,
  activeId,
  editable,
  onSelect,
  onAdd,
  onCopy,
  onRename,
  onDelete,
  onMove,
}: {
  book: Book;
  activeId: string;
  editable: boolean;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onCopy: (tab: SheetTab) => void;
  onRename: (id: string, name: string) => boolean;
  onDelete: (id: string) => void;
  onMove: (id: string, delta: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const active = book.sheets.find((s) => s.id === activeId)!;
  const index = book.sheets.indexOf(active);
  const rename = () => editable && setDraft(active.name);
  const finish = () => {
    if (draft !== null && (draft.trim() === active.name || onRename(active.id, draft))) setDraft(null);
  };
  const items: Action[] = [
    { label: "Rename sheet", icon: "edit", run: rename },
    { label: "Duplicate sheet", icon: "layers", run: () => onCopy(active) },
    { label: "Move sheet left", off: index === 0, run: () => onMove(active.id, -1), line: true },
    { label: "Move sheet right", off: index === book.sheets.length - 1, run: () => onMove(active.id, 1) },
    {
      label: "Delete sheet",
      icon: "trash",
      danger: true,
      line: true,
      off: book.sheets.length <= 1,
      run: async () => {
        if (
          !Object.keys(active.cells).length ||
          (await sure(`Delete “${active.name}” and everything on it?`, "Delete sheet"))
        )
          onDelete(active.id);
      },
    },
  ];
  return (
    <div className="rap-sh-tabs">
      {editable && (
        <button type="button" className="rap-of-act" aria-label="Add sheet" title="Add sheet" onClick={onAdd}>
          <Gi n="plus" s={18} />
        </button>
      )}
      <div role="tablist" aria-label="Sheets">
        {book.sheets.map((s) =>
          draft !== null && s.id === activeId ? (
            <input
              key={s.id}
              autoFocus
              aria-label="Sheet name"
              maxLength={31}
              value={draft}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={finish}
              onKeyDown={(e) => {
                if (e.key === "Enter") finish();
                else if (e.key === "Escape") setDraft(null);
              }}
            />
          ) : (
            <button
              key={s.id}
              role="tab"
              aria-selected={s.id === activeId}
              className={cx(s.id === activeId && "is-on")}
              onClick={() => onSelect(s.id)}
              onDoubleClick={() => s.id === activeId && rename()}
              onContextMenu={(e) => {
                e.preventDefault();
                onSelect(s.id);
                if (editable) setMenu({ x: e.clientX, y: e.clientY - 220 });
              }}
            >
              {s.name}
            </button>
          ),
        )}
      </div>
      {editable && (
        <button
          type="button"
          className="rap-of-act"
          aria-label={`Options for ${active.name}`}
          aria-haspopup="menu"
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setMenu({ x: r.left, y: r.top - 220 });
          }}
        >
          <Gi n="caret" s={16} />
        </button>
      )}
      {menu && <Menu at={menu} label={active.name} items={items} onClose={() => setMenu(null)} />}
    </div>
  );
}
