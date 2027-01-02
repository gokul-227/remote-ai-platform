import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";
export { RichText } from "./richtext";
import { Art, PLACE_CAT, type ArtName } from "@/components/Art";
export const cx = (...a: unknown[]) => a.filter(Boolean).join(" ");

export { Ic } from "./icons";
import { Ic } from "./icons";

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
  "rap-av rap-av-0",
  "rap-av rap-av-1",
  "rap-av rap-av-2",
  "rap-av rap-av-3",
  "rap-av rap-av-4",
  "rap-av rap-av-5",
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
  // Someone who has not added a name yet gets a person, not the letters of "Name not set".
  const unnamed = !name.trim() || name === "Name not set" || name === "Member";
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
          // On server-rendered pages the photo can fail before React attaches onError.
          ref={(el) => {
            if (el?.complete && el.naturalWidth === 0 && el.currentSrc) setFailed(photo);
          }}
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
          // Decorative like the photo (alt=""): the control or the name next to it carries the label.
          // The initials are drawn by CSS (.rap-av-ini::after) so a labelled button such as "Your account"
          // holds no text node that would differ from its name (WCAG 2.5.3, axe label-content-name-mismatch).
          aria-hidden="true"
        >
          {unnamed ? <Ic n="user" s={Math.round(s * 0.48)} /> : <span className="rap-av-ini" data-ini={ini} />}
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
      className={cx(
        "flex shrink-0 items-center justify-center font-bold",
        AV_TONES[[...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % AV_TONES.length],
      )}
      style={{ width: s, height: s, borderRadius: Math.max(Math.min(r, 12), 8), fontSize: s * 0.34 }}
      // Decorative like Av: the letters are drawn by CSS so labelled buttons keep a matching name (WCAG 2.5.3).
      aria-hidden="true"
    >
      {name.trim() ? (
        <span
          className="rap-av-ini"
          data-ini={name
            .trim()
            .split(/\s+/)
            .slice(0, 2)
            .map((w) => w[0])
            .join("")
            .toUpperCase()}
        />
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
  type,
  "aria-label": ariaLabel,
  "aria-expanded": ariaExpanded,
}: {
  children?: ReactNode;
  /** "button" inside a form so a click does not submit it; unset keeps the browser default. */
  type?: "button" | "submit";
  "aria-label"?: string;
  "aria-expanded"?: boolean;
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
      type={type}
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      aria-expanded={ariaExpanded}
      data-control={v}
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
    <span
      className={cx(
        "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold [overflow-wrap:break-word]",
        m[tone] ?? m.gray,
      )}
    >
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
  const dismiss = useRef(onDismiss);
  useEffect(() => {
    dismiss.current = onDismiss;
  }, [onDismiss]);
  useEffect(() => {
    if (!text) return;
    const timeout = window.setTimeout(() => dismiss.current(), 5000);
    return () => window.clearTimeout(timeout);
  }, [text]);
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
    <div ref={list} role="tablist" aria-label={label} className={cx("rap-tabs flex gap-1 overflow-x-auto", c)}>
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
    (
      box.current?.querySelector<HTMLElement>("[data-autofocus]") ??
      focusables()[1] ??
      focusables()[0] ??
      box.current
    )?.focus();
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
    <div
      className="rap-modal fixed inset-0 z-[100] !m-0 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cx("max-h-[90vh] w-full overflow-y-auto rounded-xl bg-surface p-0 shadow-2xl outline-none", w)}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="rap-modal-head sticky top-0 z-10 border-b border-slate-200 bg-surface">
          <h3 id={titleId} className="text-xl font-bold">
            {title}
          </h3>
          <button type="button" aria-label="Close" onClick={onClose} className="rap-modal-close">
            <Ic n="x" />
          </button>
        </div>
        <div className="rap-modal-body p-4">{children}</div>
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

/** The bold title of a place: colour, picture and its one main action. */
export function TitleBand({
  title,
  tone,
  art,
  action,
}: {
  title: string;
  tone?: "violet" | "green" | "orange" | "pink" | "teal";
  art: ArtName;
  action?: ReactNode;
}) {
  return (
    <header className="rap-ac-hero rap-band" data-tone={tone}>
      <div>
        <h1>{title}</h1>
        {action && <div className="rap-band-do">{action}</div>}
      </div>
      <Art name={art} className="rap-ac-art" />
    </header>
  );
}

/**
 * The one page header used on every member screen: a soft brand-tint gradient with the page's h1,
 * a short description, its primary actions, and (with `art`) a picture of the place on the right.
 */
export function PageHeader({
  title,
  sub,
  actions,
  children,
  art,
}: {
  title: ReactNode;
  sub?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
  art?: ArtName;
}) {
  return (
    <header className="rap-page-head rap-head-visual" data-cat={art ? PLACE_CAT[art] : undefined}>
      <div className="min-w-0 rap-head-copy">
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
        {children}
      </div>
      {actions && <div className="rap-head-actions flex flex-wrap items-center gap-2">{actions}</div>}
      {art && <Art name={art} className="rap-head-art" />}
    </header>
  );
}
