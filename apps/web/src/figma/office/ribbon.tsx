import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Menu, type Action } from "../files/parts";
import { cx, useDialogFocus } from "../rap_kit";
import { Gi } from "./icons";

export type RibbonTab = { key: string; label: string; body: ReactNode; context?: boolean };

/** Tabs of tools above an editor. The File tab opens a menu; the others swap the row of tools. */
export function Ribbon({
  tabs,
  active,
  onTab,
  file,
  children,
}: {
  tabs: RibbonTab[];
  active: string;
  onTab: (key: string) => void;
  file: Action[];
  /** Shown at the right end of the tab row, whatever tab is open. */
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(true);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const tabsBox = useRef<HTMLDivElement>(null);
  const now = tabs.find((t) => t.key === active) ?? tabs[0];
  return (
    <div className="rap-of-ribbon">
      <div ref={tabsBox} className="rap-of-tabs" role="group" aria-label="Ribbon tabs">
        <button
          type="button"
          className="is-file"
          aria-haspopup="menu"
          aria-expanded={!!menu}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setMenu({ x: r.left, y: r.bottom + 4 });
          }}
        >
          File
        </button>
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            data-ribbon-tab
            onKeyDown={(e) => {
              const keys = ["ArrowLeft", "ArrowRight", "Home", "End"];
              if (!keys.includes(e.key) || !tabsBox.current) return;
              e.preventDefault();
              const buttons = Array.from(tabsBox.current.querySelectorAll<HTMLButtonElement>("[data-ribbon-tab]"));
              const index = buttons.indexOf(e.currentTarget);
              const next =
                e.key === "Home"
                  ? 0
                  : e.key === "End"
                    ? buttons.length - 1
                    : (index + (e.key === "ArrowLeft" ? -1 : 1) + buttons.length) % buttons.length;
              buttons[next].focus();
              onTab(tabs[next].key);
              setOpen(true);
            }}
            aria-pressed={now.key === t.key}
            className={cx(t.context && "is-context")}
            onClick={() => {
              onTab(t.key);
              setOpen(true);
            }}
            onDoubleClick={() => setOpen(!open)}
          >
            {t.label}
          </button>
        ))}
        <span className="rap-of-tabs-end">
          {children}
          <button
            type="button"
            className="is-fold"
            aria-label={open ? "Hide ribbon" : "Show ribbon"}
            aria-expanded={open}
            title={open ? "Hide ribbon" : "Show ribbon"}
            data-open={open}
            onClick={() => setOpen(!open)}
          >
            <Gi n="caret" s={16} />
          </button>
        </span>
      </div>
      {open && (
        <div key={now.key} className="rap-of-tools" role="toolbar" aria-label={`${now.label} tools`}>
          {now.body}
        </div>
      )}
      {menu && <Menu at={menu} label="File" items={file} onClose={() => setMenu(null)} />}
    </div>
  );
}

export function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="rap-of-group" role="group" aria-label={label}>
      <div className="rap-of-group-body">{children}</div>
      <span aria-hidden>{label}</span>
    </div>
  );
}
/** Two short rows of small tools inside a group. */
export const Rows = ({ a, b }: { a: ReactNode; b: ReactNode }) => (
  <div className="rap-of-rows">
    <div>{a}</div>
    <div>{b}</div>
  </div>
);

/** One ribbon button. `big` puts the words under the icon. Pressing it keeps the editor's selection. */
export function Tool({
  label,
  icon,
  text,
  big,
  on,
  active,
  disabled,
  keys,
  children,
}: {
  label: string;
  icon?: string;
  /** Words shown next to or under the icon; leave out for an icon-only button. */
  text?: string;
  big?: boolean;
  on: () => void;
  active?: boolean;
  disabled?: boolean;
  keys?: string;
  children?: ReactNode;
}) {
  return (
    <button
      type="button"
      className={cx("rap-of-tool", big && "is-big")}
      aria-label={label}
      title={keys ? `${label} (${keys})` : label}
      aria-pressed={active === undefined ? undefined : active}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={on}
    >
      {children ?? (icon && <Gi n={icon} s={big ? 24 : 18} />)}
      {text && <span>{text}</span>}
    </button>
  );
}

/** A ribbon button that opens a small panel under itself. */
export function Pop({
  label,
  icon,
  text,
  big,
  disabled,
  face,
  width,
  children,
}: {
  label: string;
  icon?: string;
  text?: string;
  big?: boolean;
  disabled?: boolean;
  face?: ReactNode;
  width?: number;
  children: (close: () => void) => ReactNode;
}) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const close = () => setAt(null);
  useLayoutEffect(() => {
    if (!at || !box.current) return;
    const r = box.current.getBoundingClientRect();
    const x = Math.max(8, Math.min(at.x, window.innerWidth - r.width - 8));
    const y = Math.max(8, Math.min(at.y, window.innerHeight - r.height - 8));
    if (x !== at.x || y !== at.y) queueMicrotask(() => setAt((current) => (current === at ? { x, y } : current)));
  }, [at]);
  const isOpen = !!at;
  useDialogFocus(box, isOpen, close);
  useEffect(() => {
    if (!isOpen) return;
    const away = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!box.current?.contains(t) && !btn.current?.contains(t)) setAt(null);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [isOpen]);
  return (
    <>
      <button
        ref={btn}
        type="button"
        className={cx("rap-of-tool has-caret", big && "is-big")}
        aria-label={label}
        title={label}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        disabled={disabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setAt(isOpen ? null : { x: r.left, y: r.bottom + 4 });
        }}
      >
        {face ?? (icon && <Gi n={icon} s={big ? 24 : 18} />)}
        {text && <span>{text}</span>}
        <Gi n="caret" s={12} />
      </button>
      {at && (
        <div
          ref={box}
          tabIndex={-1}
          role="dialog"
          aria-label={label}
          className="rap-of-pop"
          style={{ left: at.x, top: at.y, width }}
        >
          {children(close)}
        </div>
      )}
    </>
  );
}

/** A list of choices inside a Pop. */
export function Choices<T extends string | number>({
  items,
  value,
  onPick,
}: {
  items: { value: T; label: ReactNode; name?: string }[];
  value?: T;
  onPick: (v: T) => void;
}) {
  return (
    <div className="rap-of-choices">
      {items.map((i) => (
        <button
          key={i.value}
          type="button"
          aria-label={i.name}
          aria-pressed={value === i.value}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onPick(i.value)}
        >
          {i.label}
        </button>
      ))}
    </div>
  );
}

const HUES: [string, string][] = [
  ["Grey", "#5f6b7a"],
  ["Blue", "#0866ff"],
  ["Teal", "#0f8b8d"],
  ["Green", "#2e9e47"],
  ["Yellow", "#f2b600"],
  ["Orange", "#f07b1a"],
  ["Red", "#d9263e"],
  ["Pink", "#d63384"],
  ["Purple", "#7448d8"],
];
const mix = (hex: string, with_: number, k: number) =>
  `#${[1, 3, 5]
    .map((i) =>
      Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - k) + with_ * k)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
const SHADES: [string, (h: string) => string][] = [
  ["lightest", (h) => mix(h, 255, 0.85)],
  ["lighter", (h) => mix(h, 255, 0.62)],
  ["light", (h) => mix(h, 255, 0.35)],
  ["", (h) => h],
  ["dark", (h) => mix(h, 0, 0.45)],
];
const NEUTRALS: [string, string][] = [
  ["White", "#ffffff"],
  ["Grey 10%", "#f2f3f5"],
  ["Grey 20%", "#dadde1"],
  ["Grey 40%", "#a8adb5"],
  ["Grey 60%", "#6b7280"],
  ["Grey 80%", "#374151"],
  ["Black", "#000000"],
];

export function Swatches({
  none,
  value,
  onPick,
}: {
  none: string;
  value?: string | null;
  onPick: (color: string | null) => void;
}) {
  const one = (name: string, c: string) => (
    <button
      key={c}
      type="button"
      aria-label={name}
      title={name}
      aria-pressed={value?.toLowerCase() === c}
      style={{ background: c }}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => onPick(c)}
    />
  );
  return (
    <div className="rap-of-swatches">
      <button type="button" className="is-none" onMouseDown={(e) => e.preventDefault()} onClick={() => onPick(null)}>
        {none}
      </button>
      <div>{NEUTRALS.map(([n, c]) => one(n, c))}</div>
      <div>{SHADES.flatMap(([s, f]) => HUES.map(([n, h]) => one(s ? `${n}, ${s}` : n, f(h))))}</div>
      <label>
        Other colour
        <input type="color" defaultValue={value ?? "#0866ff"} onChange={(e) => onPick(e.target.value)} />
      </label>
    </div>
  );
}

/** A colour button: the letter or icon over a bar of the current colour. */
export function ColorPop({
  label,
  face,
  value,
  none,
  onPick,
  disabled,
}: {
  label: string;
  face: ReactNode;
  value?: string | null;
  none: string;
  onPick: (c: string | null) => void;
  disabled?: boolean;
}) {
  return (
    <Pop
      label={label}
      disabled={disabled}
      face={
        <span className="rap-of-inkface">
          {face}
          <i style={{ background: value ?? "transparent" }} />
        </span>
      }
    >
      {(close) => (
        <Swatches
          none={none}
          value={value}
          onPick={(c) => {
            onPick(c);
            close();
          }}
        />
      )}
    </Pop>
  );
}

export function Pick({
  label,
  value,
  options,
  onPick,
  disabled,
  width,
}: {
  label: string;
  value: string;
  options: [value: string, label: string][];
  onPick: (v: string) => void;
  disabled?: boolean;
  width?: number;
}) {
  return (
    <select
      className="rap-of-pick"
      aria-label={label}
      title={label}
      value={value}
      disabled={disabled}
      style={{ width }}
      onChange={(e) => onPick(e.target.value)}
    >
      {!options.some(([v]) => v === value) && <option value={value}>{value || "—"}</option>}
      {options.map(([v, l]) => (
        <option key={v} value={v}>
          {l}
        </option>
      ))}
    </select>
  );
}

export function Zoom({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const set = (v: number) => onChange(Math.max(50, Math.min(200, Math.round(v / 10) * 10)));
  return (
    <span className="rap-of-zoom">
      <button type="button" aria-label="Zoom out" onClick={() => set(value - 10)} disabled={value <= 50}>
        −
      </button>
      <input
        type="range"
        aria-label="Zoom"
        min={50}
        max={200}
        step={10}
        value={value}
        onChange={(e) => set(Number(e.target.value))}
      />
      <button type="button" aria-label="Zoom in" onClick={() => set(value + 10)} disabled={value >= 200}>
        +
      </button>
      <button type="button" aria-label={`${value}%, reset zoom`} title="Reset zoom" onClick={() => onChange(100)}>
        {value}%
      </button>
    </span>
  );
}

export const FONTS: [string, string][] = [
  ["", "Default font"],
  ["Arial, Helvetica, sans-serif", "Arial"],
  ["Verdana, Geneva, sans-serif", "Verdana"],
  ["'Trebuchet MS', sans-serif", "Trebuchet MS"],
  ["Georgia, serif", "Georgia"],
  ["'Times New Roman', Times, serif", "Times New Roman"],
  ["Garamond, 'EB Garamond', serif", "Garamond"],
  ["'Courier New', Courier, monospace", "Courier New"],
  ["'Comic Sans MS', 'Comic Sans', cursive", "Comic Sans MS"],
];
export const fontName = (css?: string | null) => css?.split(",")[0].replace(/['"]/g, "").trim() || undefined;
