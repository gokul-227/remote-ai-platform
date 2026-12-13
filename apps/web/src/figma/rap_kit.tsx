import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";
export { RichText } from "./richtext";
export const cx = (...a: unknown[]) => a.filter(Boolean).join(" ");

const P: Record<string, string> = {
  home: "M3 11l9-8 9 8|M5 10v10h5v-6h4v6h5V10",
  users:
    "M17 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2|M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8|M21 21v-2a4 4 0 0 0-3-3.9|M16 3.1a4 4 0 0 1 0 7.8",
  user: "M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2|M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8",
  briefcase: "M3 8h18v12H3z|M8 8V6a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2|M3 14h18",
  board: "M4 4h16v16H4z|M9 4v16|M15 4v16",
  map: "M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z|M9 4v14|M15 6v14",
  bell: "M18 8a6 6 0 0 0-12 0c0 7-3 8-3 8h18s-3-1-3-8|M10.3 20a2 2 0 0 0 3.4 0",
  chat: "M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14|M21 21l-4.3-4.3",
  plus: "M12 5v14|M5 12h14",
  more: "M5 12h.01|M12 12h.01|M19 12h.01",
  thumb: "M7 11v9H3v-9z|M7 11l4-8a2 2 0 0 1 2 2v4h6a2 2 0 0 1 2 2l-1.5 7a2 2 0 0 1-2 1.5H7",
  comment: "M21 15a3 3 0 0 1-3 3H8l-5 4V6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3z",
  share: "M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7|M16 6l-4-4-4 4|M12 2v13",
  repost: "M17 2l4 4-4 4|M3 11V9a3 3 0 0 1 3-3h15|M7 22l-4-4 4-4|M21 13v2a3 3 0 0 1-3 3H3",
  send: "M22 2L11 13|M22 2l-7 20-4-9-9-4z",
  star: "M12 2l3 6.5 7 1-5 5 1.2 7L12 18l-6.2 3.5L7 14.5l-5-5 7-1z",
  filter: "M3 5h18l-7 8v6l-4 2v-8z",
  check: "M20 6L9 17l-5-5",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18|M12 7v5l3 2",
  video: "M3 6h13v12H3z|M16 10l5-3v10l-5-3",
  image: "M3 4h18v16H3z|M8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3|M21 16l-5-5-8 8",
  calendar: "M4 5h16v16H4z|M4 10h16|M8 3v4|M16 3v4",
  bookmark: "M6 3h12v18l-6-4-6 4z",
  settings:
    "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6|M4 12h2|M18 12h2|M12 4v2|M12 18v2|M6.3 6.3l1.4 1.4|M16.3 16.3l1.4 1.4|M6.3 17.7l1.4-1.4|M16.3 7.7l1.4-1.4",
  dollar: "M12 2v20|M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6",
  shield: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z",
  chart: "M4 20V10|M10 20V4|M16 20v-7|M22 20H2",
  globe: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18|M3 12h18|M12 3a14 14 0 0 1 0 18 14 14 0 0 1 0-18",
  spark: "M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z",
  heart: "M12 21s-8-5-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 6-8 11-8 11z",
  link: "M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1|M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1",
  flag: "M4 22V4|M4 4h13l-2 4 2 4H4",
  menu: "M3 6h18|M3 12h18|M3 18h18",
  down: "M6 9l6 6 6-6",
  right: "M9 6l6 6-6 6",
  x: "M6 6l12 12|M18 6L6 18",
  car: "M5 16l1.5-6A2 2 0 0 1 8.4 8.5h7.2a2 2 0 0 1 1.9 1.5L19 16|M3 16h18v3H3z|M7 19v2|M17 19v2",
  pin: "M12 21s7-6 7-12a7 7 0 0 0-14 0c0 6 7 12 7 12z|M12 11.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5",
  lock: "M5 11h14v10H5z|M8 11V7a4 4 0 0 1 8 0v4",
  file: "M6 2h9l5 5v15H6z|M14 2v6h6",
  layers: "M12 2l10 5-10 5L2 7z|M2 12l10 5 10-5|M2 17l10 5 10-5",
  list: "M8 6h13|M8 12h13|M8 18h13|M3 6h.01|M3 12h.01|M3 18h.01",
  grid: "M3 3h7v7H3z|M14 3h7v7h-7z|M3 14h7v7H3z|M14 14h7v7h-7z",
  bolt: "M13 2L4 14h7l-1 8 9-12h-7z",
  edit: "M4 20h4L19 9l-4-4L4 16z",
  trash: "M4 7h16|M9 7V4h6v3|M6 7l1 14h10l1-14",
  eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z|M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6",
  phone: "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z",
  mail: "M3 5h18v14H3z|M3 6l9 7 9-7",
  award: "M12 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12|M8.5 14L7 22l5-3 5 3-1.5-8",
  target: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18|M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8|M12 12h.01",
  trend: "M3 17l6-6 4 4 8-8|M15 7h6v6",
  dot: "M12 12h.01",
  waffle: "M5 5h.01|M12 5h.01|M19 5h.01|M5 12h.01|M12 12h.01|M19 12h.01|M5 19h.01|M12 19h.01|M19 19h.01",
  question: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18|M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7|M12 17h.01",
  smile: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18|M8 14s1.5 2 4 2 4-2 4-2|M9 9h.01|M15 9h.01",
  paperclip: "M21 12l-9 9a5 5 0 0 1-7-7l9-9a3.5 3.5 0 0 1 5 5l-9 9a2 2 0 0 1-3-3l8-8",
  download: "M12 3v12|M7 10l5 5 5-5|M4 21h16",
  upload: "M12 21V9|M7 14l5-5 5 5|M5 3h14",
  external: "M14 3h7v7|M21 3l-9 9|M19 14v6H4V5h6",
  shieldcheck: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z|M9 12l2 2 4-4",
  building: "M4 21V4h11v17|M15 9h5v12|M8 8h3|M8 12h3|M8 16h3",
  wallet: "M3 7h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z|M3 7l2-3h12v3|M16 13h2",
  history: "M3 12a9 9 0 1 0 3-6.7L3 8|M3 3v5h5|M12 7v5l3 2",
  zap: "M13 2L4 14h7l-1 8 9-12h-7z",
  inbox: "M22 12h-6l-2 3h-4l-2-3H2|M5 5h14l3 7v7H2v-7z",
  bug: "M8 8h8v8a4 4 0 0 1-8 0z|M9 4l1.5 2|M15 4l-1.5 2|M3 12h5|M16 12h5|M4 19l4-2|M20 19l-4-2",
  compass: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18|M15.5 8.5l-2 5-5 2 2-5z",
  gift: "M3 8h18v4H3z|M5 12v9h14v-9|M12 8v13|M12 8a3 3 0 1 0-3-3c0 1.5 1.5 3 3 3z|M12 8a3 3 0 1 1 3-3c0 1.5-1.5 3-3 3z",
  play: "M6 4l14 8-14 8z",
  code: "M8 8l-5 4 5 4|M16 8l5 4-5 4|M14 5l-4 14",
  columns: "M3 4h6v16H3z|M15 4h6v16h-6z",
  timeline: "M3 6h9|M8 12h13|M5 18h10",
};
export function Ic({ n, s = 20, c = "" }: { n: string; s?: number; c?: string }) {
  const d = (P[n] || P.dot).split("|");
  return (
    <svg
      width={s}
      height={s}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cx("shrink-0", c)}
    >
      {d.map((x, i) => (
        <path key={i} d={x} />
      ))}
    </svg>
  );
}

const GR = [
  "from-blue-500 to-indigo-600",
  "from-emerald-500 to-teal-600",
  "from-rose-500 to-orange-500",
  "from-violet-500 to-fuchsia-600",
  "from-amber-500 to-orange-600",
  "from-cyan-500 to-blue-600",
  "from-teal-600 to-cyan-700",
  "from-pink-500 to-rose-600",
];
export const grad = (s: string) => GR[[...s].reduce((a, c) => a + c.charCodeAt(0), 0) % GR.length];
/** Initials colours: stable per name, so people are told apart at a glance (all pairs pass AA). */
const AV_TONES = [
  "bg-brand-soft text-link",
  "bg-accent-soft text-accent",
  "bg-emerald-50 text-emerald-700",
  "bg-amber-50 text-amber-700",
  "bg-red-50 text-red-700",
  "bg-slate-100 text-slate-700",
];
export function Av({
  name,
  s = 40,
  dot,
  ring,
  src,
}: {
  name: string;
  s?: number;
  dot?: boolean;
  ring?: boolean;
  /** Photo URL (https or the API's photo route); initials show when absent or it fails to load. */
  src?: string | null;
}) {
  const ini = name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("");
  const [failed, setFailed] = useState<string | null>(null);
  const photo = src && /^https?:\/\//.test(src) && failed !== src ? src : null;
  return (
    <div className="relative shrink-0" style={{ width: s, height: s }}>
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={photo}
          alt=""
          width={s}
          height={s}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(photo)}
          className={cx("h-full w-full rounded-full object-cover", ring && "ring-2 ring-brand ring-offset-2")}
        />
      ) : (
        <div
          className={cx(
            "flex h-full w-full items-center justify-center rounded-full font-semibold",
            AV_TONES[[...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % AV_TONES.length],
            ring && "ring-2 ring-brand ring-offset-2",
          )}
          style={{ fontSize: s * 0.36 }}
        >
          {ini}
        </div>
      )}
      {dot && (
        <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-surface bg-emerald-500" />
      )}
    </div>
  );
}
export function Lg({ name, s = 48, r = 8 }: { name: string; s?: number; r?: number }) {
  return (
    <div
      className="flex shrink-0 items-center justify-center border border-slate-200 bg-surface font-bold text-slate-600"
      style={{ width: s, height: s, borderRadius: Math.min(r, 6), fontSize: s * 0.34 }}
    >
      {name.trim() ? (
        name
          .trim()
          .split(/\s+/)
          .slice(0, 2)
          .map((w) => w[0])
          .join("")
          .toUpperCase()
      ) : (
        <Ic n="building" s={Math.round(s * 0.45)} />
      )}
    </div>
  );
}
export { Brand, Logo } from "@/components/Brand";
export function Btn({
  children,
  v = "primary",
  sm,
  onClick,
  icon,
  full,
  disabled,
  c = "",
  "aria-label": ariaLabel,
}: {
  children?: ReactNode;
  "aria-label"?: string;
  v?: string;
  sm?: boolean;
  onClick?: () => void;
  icon?: string;
  full?: boolean;
  disabled?: boolean;
  c?: string;
}) {
  // Facebook-calibrated buttons (reference-ui-spec §3): 8px radius, 36px (32px compact), 15/600.
  const base =
    "inline-flex items-center justify-center gap-1.5 rounded-lg font-semibold whitespace-nowrap transition-[background-color,box-shadow,opacity] duration-150";
  const vs: Record<string, string> = {
    primary: "bg-brand text-white hover:bg-brand-hover",
    outline: "bg-brand-soft text-link hover:brightness-95",
    ghost: "text-slate-600 hover:bg-slate-100",
    gray: "bg-[var(--rap-surface-3)] text-[var(--rap-text)] hover:bg-[var(--rap-surface-pressed)]",
    soft: "bg-brand-soft text-link hover:brightness-95",
    dark: "bg-[var(--rap-text)] text-[var(--rap-surface)] hover:opacity-90",
    green: "bg-[var(--rap-success-fill)] text-white hover:opacity-90",
    greenOutline: "border border-success text-success hover:bg-success-soft",
    danger: "bg-[var(--rap-danger-fill)] text-white hover:opacity-90",
    line: "bg-[var(--rap-surface-3)] text-[var(--rap-text)] hover:bg-[var(--rap-surface-pressed)]",
  };
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      className={cx(
        base,
        vs[v],
        sm ? "h-8 px-3 text-[13px]" : "h-9 px-4 text-[15px]",
        full && "w-full",
        "disabled:opacity-50 disabled:cursor-not-allowed",
        c,
      )}
    >
      {icon && <Ic n={icon} s={sm ? 14 : 16} />}
      {children}
    </button>
  );
}
/** `p`: true = default padding, false = none, or a padding class such as "p-5". */
export function Card({ children, c = "", p = true }: { children: ReactNode; c?: string; p?: boolean | string }) {
  return (
    <div className={cx("rap-card rounded-lg bg-surface", typeof p === "string" ? p : p && "p-4", c)}>{children}</div>
  );
}
/** Colour via `t` (or the `v` alias some screens use). */
export function Tag({ children, t, v }: { children: ReactNode; t?: string; v?: string }) {
  const tone = t ?? v ?? "gray";
  const m: Record<string, string> = {
    gray: "bg-slate-100 text-slate-700",
    blue: "bg-brand-soft text-link",
    primary: "bg-brand-soft text-link",
    green: "bg-emerald-50 text-emerald-700",
    amber: "bg-amber-50 text-amber-700",
    red: "bg-red-50 text-red-700",
    indigo: "bg-accent-soft text-accent",
    dark: "bg-[var(--rap-text)] text-[var(--rap-surface)]",
  };
  return (
    <span className={cx("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold", m[tone] ?? m.gray)}>
      {children}
    </span>
  );
}
/**
 * Outcome message (saved, sent, failed...). The polite live region is always
 * mounted, so screen readers announce each new message; the message has its
 * own Dismiss button.
 */
export function Notice({ text, onDismiss }: { text: string; onDismiss: () => void }) {
  return (
    <div role="status" aria-live="polite" aria-atomic="true">
      {text && (
        <div className="v2-toast flex items-center gap-4">
          <span>{text}</span>
          <button type="button" onClick={onDismiss} className="font-semibold underline underline-offset-2">
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
}

/** Horizontally scrollable table area that keyboard users can reach and screen readers can name. */
export function TableScroll({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="relative overflow-x-auto" tabIndex={0} role="region" aria-label={label}>
      {children}
    </div>
  );
}

/**
 * WAI-ARIA tabs: one tab stop for the whole list (the selected tab), Left/Right
 * move and select, Home/End jump to the ends. Panels are rendered by the caller.
 */
export function Tabs({
  items,
  v,
  set,
  c = "",
  label,
}: {
  items: string[];
  v: string;
  set: (x: string) => void;
  c?: string;
  label?: string;
}) {
  const list = useRef<HTMLDivElement>(null);
  const move = (e: React.KeyboardEvent, i: number) => {
    const last = items.length - 1;
    const next =
      e.key === "ArrowRight"
        ? i === last
          ? 0
          : i + 1
        : e.key === "ArrowLeft"
          ? i === 0
            ? last
            : i - 1
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? last
              : null;
    if (next === null) return;
    e.preventDefault();
    set(items[next]);
    list.current?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
  };
  return (
    <div
      ref={list}
      role="tablist"
      aria-label={label}
      className={cx("flex gap-1 overflow-x-auto border-b border-slate-200", c)}
    >
      {items.map((t, i) => (
        <button
          key={t}
          type="button"
          role="tab"
          onClick={() => set(t)}
          onKeyDown={(e) => move(e, i)}
          aria-selected={v === t}
          tabIndex={v === t || (!items.includes(v) && i === 0) ? 0 : -1}
          className={cx(
            "whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold",
            v === t ? "border-brand text-link" : "border-transparent text-slate-500 hover:text-slate-800",
          )}
        >
          {t}
        </button>
      ))}
    </div>
  );
}
/**
 * Dialog keyboard behaviour: move focus into `box` when it opens, keep Tab
 * inside it, close on Escape, and return focus to whatever opened it.
 */
export function useDialogFocus(box: RefObject<HTMLElement | null>, open: boolean, onClose: () => void) {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    const focusables = () =>
      Array.from(
        box.current?.querySelectorAll<HTMLElement>(
          'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])',
        ) ?? [],
      );
    (focusables()[1] ?? focusables()[0] ?? box.current)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close.current();
        return;
      }
      if (e.key !== "Tab") return;
      const items = focusables();
      if (!items.length) return;
      const first = items[0],
        last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      opener?.focus?.();
    };
  }, [open, box]);
}

export function Modal({
  open,
  onClose,
  title,
  children,
  w = "max-w-lg",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  w?: string;
}) {
  const titleId = useId();
  const box = useRef<HTMLDivElement>(null);
  useDialogFocus(box, open, onClose);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cx("max-h-[90vh] w-full overflow-y-auto rounded-xl bg-surface p-0 shadow-2xl outline-none", w)}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-surface px-5 py-3">
          <h3 id={titleId} className="text-xl font-bold">
            {title}
          </h3>
          <button type="button" aria-label="Close" onClick={onClose} className="rounded-full p-1.5 hover:bg-slate-100">
            <Ic n="x" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block text-sm font-semibold text-slate-700">
      {label}
      <div className="mt-1 font-normal">{children}</div>
    </label>
  );
}
export const inputCls =
  "h-10 w-full rounded-lg border border-slate-300 px-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20";
export function Bar({ v, c = "bg-brand" }: { v: number; c?: string }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-slate-100">
      <div className={cx("h-full rounded-full", c)} style={{ width: v + "%" }} />
    </div>
  );
}
export function Spark({
  d,
  c = "var(--rap-chart-1)",
  h = 36,
  w = 120,
}: {
  d: number[];
  c?: string;
  h?: number;
  w?: number;
}) {
  const mx = Math.max(...d),
    mn = Math.min(...d);
  const pts = d
    .map((y, i) => (i / (d.length - 1)) * w + "," + (h - ((y - mn) / (mx - mn || 1)) * (h - 4) - 2))
    .join(" ");
  return (
    <svg width={w} height={h}>
      <polyline points={pts} fill="none" stroke={c} strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}
export function Bars({ d, c = "var(--rap-chart-1)", h = 120 }: { d: number[]; c?: string; h?: number }) {
  const mx = Math.max(...d);
  return (
    <div className="flex items-end gap-1.5" style={{ height: h }}>
      {d.map((y, i) => (
        <div
          key={i}
          className="flex-1 rounded-t"
          style={{ height: (y / mx) * 100 + "%", background: c, opacity: 0.35 + (i / d.length) * 0.65 }}
        />
      ))}
    </div>
  );
}
export function Stars({ v }: { v: number }) {
  return (
    <span className="inline-flex items-center gap-0.5 text-amber-500">
      {[1, 2, 3, 4, 5].map((i) => (
        <Ic key={i} n="star" s={13} c={i <= Math.round(v) ? "fill-current" : "opacity-30"} />
      ))}
      <span className="ml-1 text-xs font-semibold text-slate-600">{v.toFixed(1)}</span>
    </span>
  );
}

/**
 * The one page header used on every member screen: a white card with the
 * page's h1, a short description and its primary actions on the right.
 */
export function PageHeader({
  title,
  sub,
  actions,
  children,
}: {
  title: ReactNode;
  sub?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="rap-page-head">
      <div className="min-w-0">
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
        {children}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
