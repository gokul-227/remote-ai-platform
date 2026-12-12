"use client";

import { Children, useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { api, ApiError } from "@/lib/client";
import { Ic } from "./icons";

/** Load an admin endpoint; keeps the last good data while reloading. */
export function useLoad<T>(path: string | null) {
  const [state, setState] = useState<{ data?: T; total?: number | null; error?: string; loading: boolean }>({
    loading: !!path,
  });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!path) return;
    let live = true;
    setState((s) => ({ ...s, loading: true }));
    api<T>(path)
      .then((r) => live && setState({ data: r.data, total: r.total, loading: false }))
      .catch(
        (e: unknown) =>
          live &&
          setState((s) => ({
            ...(e instanceof ApiError && [401, 403].includes(e.status) ? {} : s),
            loading: false,
            error: errText(e),
          })),
      );
    return () => {
      live = false;
    };
  }, [path, tick]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { ...state, reload };
}

export const errText = (e: unknown) =>
  e instanceof ApiError
    ? e.status === 403
      ? "Staff access required."
      : e.message
    : "Network error — is the API reachable?";

export function Section({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <div className="module-head">
        <h2 id={id}>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Client-side text filter over rows already loaded (no extra API calls). */
export function useFilter<T>(rows: T[] | undefined, text: (row: T) => string) {
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const textRef = useRef(text);
  textRef.current = text;
  const shown = useMemo(
    () => (rows && needle ? rows.filter((r) => textRef.current(r).toLowerCase().includes(needle)) : rows),
    [rows, needle],
  );
  return { q, setQ, shown: shown ?? [], filtering: !!needle };
}

/** Search box above a table, with a live count of matching rows. */
export function FilterBar({
  label,
  value,
  onChange,
  shown,
  total,
  children,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  shown: number;
  total: number;
  children?: ReactNode;
}) {
  return (
    <div className="toolbar" role="search">
      <input
        className="input"
        type="search"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && value) {
            e.preventDefault();
            onChange("");
          }
        }}
      />
      {children}
      <span className="muted toolbar-count" aria-live="polite">
        {value.trim() ? `${shown.toLocaleString()} of ${total.toLocaleString()}` : `${total.toLocaleString()} total`}
      </span>
    </div>
  );
}

/** Shown in place of a table when a filter hides every row. */
export function NoMatches({ onClear }: { onClear: () => void }) {
  return (
    <div className="card module-state empty-state" role="status">
      <span className="empty-icon" aria-hidden>
        <Ic n="search" s={24} />
      </span>
      <h3>No matching rows</h3>
      <p className="muted">Try a shorter search term.</p>
      <button className="btn" onClick={onClear}>
        Clear search
      </button>
    </div>
  );
}

export function State({
  loading,
  error,
  empty,
  retry,
  emptyTitle,
  emptyHint,
  emptyIcon,
}: {
  loading?: boolean;
  error?: string;
  empty?: boolean;
  retry?: () => void;
  /** Empty state: what is missing and the next step to take. */
  emptyTitle?: string;
  emptyHint?: string;
  emptyIcon?: string;
}) {
  if (error)
    return (
      <div className="card error-state" role="alert">
        <span className="error-icon" aria-hidden>
          <Ic n="alert" s={20} />
        </span>
        <div className="error-body">
          <strong>Couldn&apos;t load this</strong>
          <span className="error">{error}</span>
        </div>
        {retry && (
          <button className="btn" onClick={retry}>
            Retry
          </button>
        )}
      </div>
    );
  if (loading)
    return (
      <div className="card module-state skeleton" role="status" aria-busy="true">
        <span className="sr-only">Loading…</span>
        <i aria-hidden />
        <i aria-hidden />
        <i aria-hidden />
      </div>
    );
  if (empty)
    return (
      <div className="card module-state empty-state" role="status">
        <span className="empty-icon" aria-hidden>
          <Ic n={emptyIcon ?? "inbox"} s={24} />
        </span>
        <h3>{emptyTitle ?? "Nothing here yet"}</h3>
        <p className="muted">{emptyHint ?? "New records show up here as soon as they are created."}</p>
      </div>
    );
  return null;
}

/** Whole number with thousands separators ("277,025"); "—" when unknown. */
export const fmt = (v: number | null | undefined) => (v == null || Number.isNaN(v) ? "—" : v.toLocaleString());

/** "5 min ago", "in 3 h", "2 days ago"; `now` is injectable for tests. */
export function relTime(iso: string, now = Date.now()) {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "—";
  const s = Math.round((t - now) / 1000);
  const a = Math.abs(s);
  if (a < 45) return "just now";
  const [v, u] =
    a < 3600
      ? [Math.round(a / 60), "min"]
      : a < 86400
        ? [Math.round(a / 3600), "h"]
        : a < 86400 * 30
          ? [Math.round(a / 86400), Math.round(a / 86400) === 1 ? "day" : "days"]
          : a < 86400 * 365
            ? [Math.round(a / (86400 * 30)), Math.round(a / (86400 * 30)) === 1 ? "month" : "months"]
            : [Math.round(a / (86400 * 365)), Math.round(a / (86400 * 365)) === 1 ? "year" : "years"];
  return s < 0 ? `${v} ${u} ago` : `in ${v} ${u}`;
}

/** Relative time with the absolute date/time beside it (and in the tooltip). */
export function At({ iso }: { iso?: string | null }) {
  if (!iso) return <span className="muted">—</span>;
  const abs = when(iso);
  return (
    <time className="at" dateTime={iso} title={abs}>
      <span>{relTime(iso)}</span>
      <small className="muted">{abs}</small>
    </time>
  );
}

type Tone = "green" | "red" | "amber" | "blue" | "";
const TONES: [Tone, string[]][] = [
  [
    "green",
    [
      "ACTIVE",
      "OPERATIONAL",
      "SUCCESS",
      "SUCCEEDED",
      "OK",
      "HEALTHY",
      "VERIFIED",
      "RESOLVED",
      "CLOSED",
      "PAID",
      "LIVE",
      "ON",
      "ENABLED",
    ],
  ],
  [
    "red",
    [
      "FAILED",
      "FAILURE",
      "DOWN",
      "ERROR",
      "REJECTED",
      "TERMINATED",
      "CANCELLED",
      "CANCELED",
      "UNHEALTHY",
      "SUSPENDED",
      "SEV1",
      "SEV2",
      "URGENT",
      "HIGH",
      "CRITICAL",
      "PAST_DUE",
      "REFUNDED",
      "DISPUTED",
    ],
  ],
  [
    "amber",
    [
      "OPEN",
      "PENDING",
      "WAITING",
      "WAITING_ON_USER",
      "DEGRADED",
      "RUNNING",
      "QUEUED",
      "IN_REVIEW",
      "SEV3",
      "WARNING",
      "MEDIUM",
      "PARTIALLY_REFUNDED",
      "STALE",
    ],
  ],
  ["blue", ["COMPLETED", "IN_PROGRESS", "INVESTIGATING", "MONITORING", "TRIALING", "NEW", "INFO", "LOW", "DRAFT"]],
];
/** One tone per status word across every screen. Unknown codes are neutral. */
export const toneOf = (code?: string | null): Tone => {
  const k = (code ?? "").toUpperCase().replace(/[\s-]+/g, "_");
  return TONES.find(([, codes]) => codes.includes(k))?.[0] ?? "";
};

/** Status badge: consistent tone from `toneOf` (override with `tone`), plain-words label. */
export function Badge({ status, tone, children }: { status?: string | null; tone?: Tone; children?: ReactNode }) {
  return <span className={`pill ${tone ?? toneOf(status)}`.trim()}>{children ?? human(status)}</span>;
}

export const when = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "—";

/** Plain words for an internal code: "partially_refunded" -> "Partially refunded", "USER_LOGIN" -> "User login". */
export const human = (code?: string | null) => {
  if (!code) return "—";
  const t = code.replace(/[_.]+/g, " ").trim().toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
};

/**
 * Sensitive actions: a reason is required (it goes into the audit trail), and
 * destructive ones also need the target typed back.
 */
export function ReasonDialog({
  title,
  confirmWord,
  danger,
  reasonStored = true,
  onCancel,
  onConfirm,
}: {
  title: string;
  confirmWord?: string;
  danger?: boolean;
  reasonStored?: boolean;
  onCancel: () => void;
  onConfirm: (reason: string) => Promise<void>;
}) {
  const dialog = useRef<HTMLDivElement>(null);
  const [opener] = useState(() =>
    typeof document === "undefined" ? null : (document.activeElement as HTMLElement | null),
  );
  useEffect(
    () => () => {
      if (opener?.isConnected) opener.focus();
    },
    [opener],
  );
  const [reason, setReason] = useState("");
  const [typed, setTyped] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const ok = reason.trim().length >= 3 && (!confirmWord || typed === confirmWord) && !busy;
  return (
    <div
      ref={dialog}
      className="dialog"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          if (!busy) onCancel();
        }
        if (e.key !== "Tab") return;
        const fields = dialog.current?.querySelectorAll<HTMLElement>(
          "button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), a[href]",
        );
        const first = fields?.[0];
        const last = fields?.[fields.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }}
    >
      <div>
        <h3 style={{ marginTop: 0 }}>{title}</h3>
        <label className="field">
          {reasonStored ? "Reason (recorded in the audit log)" : "Confirmation note (not stored by this endpoint)"}
          <textarea
            className="input"
            style={{ width: "100%", height: 70 }}
            value={reason}
            aria-invalid={reason.length > 0 && reason.trim().length < 3}
            onChange={(e) => setReason(e.target.value)}
            autoFocus
          />
          {reason.length > 0 && reason.trim().length < 3 && (
            <span className="field-error">Give at least 3 characters so the audit entry is useful.</span>
          )}
        </label>
        {confirmWord && (
          <label style={{ display: "block", marginTop: 8 }}>
            Type <code>{confirmWord}</code> to confirm
            <input
              className="input"
              style={{ width: "100%" }}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
            />
          </label>
        )}
        {err && (
          <p role="alert" className="error">
            {err}
          </p>
        )}
        <div className="row dialog-actions">
          <button className="btn" disabled={busy} onClick={onCancel}>
            Cancel
          </button>
          <button
            className={`btn ${danger ? "danger" : "primary"}`}
            disabled={!ok}
            onClick={async () => {
              setBusy(true);
              setErr("");
              try {
                await onConfirm(reason.trim());
              } catch (e) {
                setErr(errText(e));
                setBusy(false);
              }
            }}
          >
            Confirm
          </button>
        </div>
      </div>
    </div>
  );
}

/** Right-side detail drawer (closes on Escape, the backdrop or the close button). */
export function Drawer({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const panel = useRef<HTMLElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    closeButton.current?.focus();
    return () => {
      if (opener?.isConnected) opener.focus();
    };
  }, []);
  return (
    <div className="drawer" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <aside
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onKeyDown={(e) => {
          if (e.key === "Escape" && !e.defaultPrevented) {
            e.preventDefault();
            onClose();
          }
          if (e.key !== "Tab") return;
          const fields = panel.current?.querySelectorAll<HTMLElement>(
            "button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), a[href]",
          );
          const first = fields?.[0],
            last = fields?.[fields.length - 1];
          if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            last?.focus();
          } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first?.focus();
          }
        }}
      >
        <div className="drawer-head">
          <h2>{title}</h2>
          <button ref={closeButton} className="btn icon-btn" onClick={onClose} aria-label="Close">
            <Ic n="x" s={18} />
          </button>
        </div>
        {children}
      </aside>
    </div>
  );
}

/** Label/value list for drawers. */
export function Facts({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="facts">
      {items.map(([k, v]) => (
        <div key={k} style={{ display: "contents" }}>
          <dt>{k}</dt>
          <dd>{v ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Row actions behind a "…" button; children are `menu-item` buttons. Closes on Escape, outside click or a pick. */
export function RowMenu({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ top: 0, right: 0 });
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };
  useEffect(() => {
    if (!open) return;
    const rect = trigger.current!.getBoundingClientRect();
    setPosition({
      top: Math.max(8, Math.min(rect.bottom + 4, window.innerHeight - (popup.current?.offsetHeight ?? 0) - 8)),
      right: Math.max(8, window.innerWidth - rect.right),
    });
    popup.current?.querySelector<HTMLButtonElement>("button:not([disabled])")?.focus();
    const away = (e: MouseEvent) => {
      if (!trigger.current?.contains(e.target as Node) && !popup.current?.contains(e.target as Node)) setOpen(false);
    };
    const dismiss = () => setOpen(false);
    document.addEventListener("mousedown", away);
    window.addEventListener("resize", dismiss);
    window.addEventListener("scroll", dismiss, true);
    return () => {
      document.removeEventListener("mousedown", away);
      window.removeEventListener("resize", dismiss);
      window.removeEventListener("scroll", dismiss, true);
    };
  }, [open]);
  if (!Children.toArray(children).length) return <span className="muted">—</span>;
  return (
    <div className="row-menu">
      <button
        ref={trigger}
        className="btn icon-btn"
        aria-label={label}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <Ic n="more" s={20} />
      </button>
      {open &&
        createPortal(
          <div
            ref={popup}
            className="row-menu-pop"
            role="group"
            aria-label={label}
            style={{ position: "fixed", top: position.top, right: position.right }}
            onClickCapture={(e) => {
              const button = (e.target as HTMLElement).closest("button");
              if (button && !button.disabled) trigger.current?.focus();
            }}
            onClick={(e) => {
              const button = (e.target as HTMLElement).closest("button");
              if (button && !button.disabled) setOpen(false);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                close();
              }
              if (e.key === "Tab") {
                e.preventDefault();
                close();
              }
              if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
              e.preventDefault();
              const items = Array.from(
                popup.current?.querySelectorAll<HTMLButtonElement>("button:not([disabled])") ?? [],
              );
              const index = items.indexOf(document.activeElement as HTMLButtonElement);
              const next =
                e.key === "Home"
                  ? 0
                  : e.key === "End"
                    ? items.length - 1
                    : (index + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
              items[next]?.focus();
            }}
          >
            {children}
          </div>,
          document.body,
        )}
    </div>
  );
}

/** Previous/Next pager under a table; `count` is the rows on this page. */
export function Pager({
  page,
  size,
  count,
  total,
  onPage,
}: {
  page: number;
  size: number;
  count: number;
  total?: number | null;
  onPage: (p: number) => void;
}) {
  const from = count ? page * size + 1 : 0;
  const to = count ? page * size + count : 0;
  return (
    <nav className="pager" aria-label="Pagination">
      <span className="muted">
        {from.toLocaleString()}–{to.toLocaleString()}
        {total != null ? ` of ${total.toLocaleString()}` : ""}
      </span>
      <div className="row">
        <button className="btn" disabled={page === 0} onClick={() => onPage(page - 1)}>
          Previous
        </button>
        <button
          className="btn"
          disabled={total != null ? page * size + count >= total : count < size}
          onClick={() => onPage(page + 1)}
        >
          Next
        </button>
      </div>
    </nav>
  );
}

/** Detail header card: entity name, status pill and primary actions. */
export function DetailHeader({
  title,
  subtitle,
  status,
  actions,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  status?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="detail-head">
      <div>
        <div className="detail-title">
          <strong>{title}</strong>
          {status}
        </div>
        {subtitle && <div className="muted">{subtitle}</div>}
      </div>
      {actions && <div className="row">{actions}</div>}
    </div>
  );
}

/** Simple tab strip; the caller owns the selected key. */
export function Tabs<K extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: [K, string][];
  value: K;
  onChange: (k: K) => void;
}) {
  return (
    <div className="tabs" role="group" aria-label="Views">
      {tabs.map(([k, label]) => (
        <button key={k} aria-pressed={value === k} className="tab" onClick={() => onChange(k)}>
          {label}
        </button>
      ))}
    </div>
  );
}

/** Status dot + label, coloured by tone. */
export function StatusDot({ tone, children }: { tone: "ok" | "warn" | "bad" | "off"; children: ReactNode }) {
  return (
    <span className={`status-dot ${tone}`}>
      <i aria-hidden />
      {children}
    </span>
  );
}
