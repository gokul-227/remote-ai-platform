"use client";

import {
  Children,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { api, ApiError } from "@/lib/client";
import { Ic } from "./icons";
import { EmptyStateArt, Monogram } from "./illustrations";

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

/**
 * Areas this staff member's roles may read (`read_areas` from /admin/me/permissions); null while
 * unknown, which hides nothing. Display only: the API checks every request itself.
 */
export const EmptyDestination = createContext<{ key: string; label: string } | null>({
  key: "overview",
  label: "Dashboard",
});
export const AreasContext = createContext<string[] | null>(null);
export function useCan() {
  const areas = useContext(AreasContext);
  return (area: string) => !areas || areas.includes(area);
}

export const errText = (e: unknown) =>
  e instanceof ApiError
    ? e.status === 403
      ? e.message || "Your staff role does not cover this area."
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
  lead,
  noInput,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  shown: number;
  total: number;
  children?: ReactNode;
  /** Filter chips or other controls shown before the search box. */
  lead?: ReactNode;
  /** Short lists show only the lead controls and the count. */
  noInput?: boolean;
}) {
  return (
    <div className="toolbar" role="search">
      {lead}
      {(!noInput || value.length > 0) && (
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
      )}
      {children}
      <span className="muted toolbar-count" aria-live="polite">
        {value.trim() ? `${shown.toLocaleString()} of ${total.toLocaleString()}` : `${total.toLocaleString()} total`}
      </span>
    </div>
  );
}

/** Filter chips (one choice from a short list): grey pills, the chosen one pale blue. */
export function Chips<K extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: [key: K, text: string, count?: number | null][];
  value: K;
  onChange: (k: K) => void;
}) {
  return (
    <div className="chips" role="group" aria-label={label}>
      {options.map(([k, text, count]) => (
        <button key={k} type="button" className="chip" aria-pressed={value === k} onClick={() => onChange(k)}>
          {text}
          {count != null && <span className="chip-count">{count.toLocaleString()}</span>}
        </button>
      ))}
    </div>
  );
}

type SortValue = string | number | boolean | null | undefined;
type SortState = { key: string; dir: "asc" | "desc" } | null;

/** Compare two cell values: numbers by size, text by locale (numeric aware), blanks last. */
export function compareValues(a: SortValue, b: SortValue) {
  const blankA = a == null || a === "";
  const blankB = b == null || b === "";
  if (blankA || blankB) return blankA === blankB ? 0 : blankA ? 1 : -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  if (typeof a === "boolean" && typeof b === "boolean") return Number(a) - Number(b);
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" });
}

/**
 * Client-side sorting for rows already loaded. `columns` maps a column key to the value it sorts by;
 * `th(key, label)` renders a header button with aria-sort. Server-paged lists sort the current page only.
 */
export function useSort<T>(rows: T[] | undefined, columns: Record<string, (row: T) => SortValue>, initial?: SortState) {
  const [sort, setSort] = useState<SortState>(initial ?? null);
  const colsRef = useRef(columns);
  colsRef.current = columns;
  const sorted = useMemo(() => {
    const list = rows ?? [];
    const get = sort && colsRef.current[sort.key];
    if (!sort || !get) return list;
    const dir = sort.dir === "asc" ? 1 : -1;
    // Blanks stay last in both directions.
    return [...list].sort((x, y) => {
      const a = get(x);
      const b = get(y);
      const blank = (v: SortValue) => v == null || v === "";
      if (blank(a) || blank(b)) return compareValues(a, b);
      return compareValues(a, b) * dir;
    });
  }, [rows, sort]);
  const th = (key: string, label: ReactNode, className?: string) => {
    const active = sort?.key === key;
    return (
      <th className={className} aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
        <button
          type="button"
          className={`sort-btn${active ? " active" : ""}`}
          onClick={() => setSort(active ? (sort.dir === "asc" ? { key, dir: "desc" } : null) : { key, dir: "asc" })}
        >
          {label}
          <Ic n={active ? (sort.dir === "asc" ? "chevronUp" : "chevronDown") : "sort"} s={14} />
        </button>
      </th>
    );
  };
  return { sorted, th, sort };
}

/** Shown in place of a table when a filter hides every row. */
/** The green bar that says a change went through, used after every staff decision. */
export function DoneBar({ children, onClose }: { children: ReactNode; onClose?: () => void }) {
  return (
    <p className="decision-done" role="status">
      <Ic n="check" s={18} /> <span>{children}</span>
      {onClose && (
        <button type="button" className="btn" onClick={onClose}>
          OK
        </button>
      )}
    </p>
  );
}

export function NoMatches({ onClear }: { onClear: () => void }) {
  return (
    <div className="card module-state empty-state" role="status">
      <EmptyStateArt variant="search" />
      <h3>No matching rows</h3>
      <p className="muted">Nothing on this page matches. Try a shorter search term.</p>
      <button className="btn primary" onClick={onClear}>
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
  action,
}: {
  loading?: boolean;
  error?: string;
  empty?: boolean;
  retry?: () => void;
  /** Empty state: what is missing and the next step to take. */
  emptyTitle?: string;
  emptyHint?: string;
  emptyIcon?: string;
  action?: ReactNode;
}) {
  const destination = useContext(EmptyDestination);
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
        <EmptyStateArt variant={emptyIcon ?? "inbox"} />
        <h3>{emptyTitle ?? "Nothing here yet"}</h3>
        <p className="muted">{emptyHint ?? "New records show up here as soon as they are created."}</p>
        {action ?? (destination && (
          <a className="btn empty-action" href={`#${destination.key}`}>
            {destination.key === "overview" ? "Go to dashboard" : `Open ${destination.label}`}
          </a>
        ))}
      </div>
    );
  return null;
}

/** Whole number with thousands separators ("277,025"); "—" when unknown. */
export const fmt = (v: number | null | undefined) => (v == null || Number.isNaN(v) ? "–" : v.toLocaleString());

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
      "EXECUTED",
      "SIGNED",
    ],
  ],
  [
    "red",
    [
      "FAILED",
      "FAILURE",
      "DEAD",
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
      "RETRYING",
      "QUEUED",
      "IN_REVIEW",
      "SEV3",
      "WARNING",
      "MEDIUM",
      "PARTIALLY_REFUNDED",
      "STALE",
      "SELF_REPORTED",
    ],
  ],
  [
    "blue",
    [
      "COMPLETED",
      "IN_PROGRESS",
      "STARTED",
      "ACKNOWLEDGED",
      "INVESTIGATING",
      "MONITORING",
      "TRIALING",
      "NEW",
      "INFO",
      "LOW",
      "DRAFT",
      "OFFERED",
      "DISMISSED",
    ],
  ],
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

/** Names and abbreviations that keep their own capitals. */
const NAMES: Record<string, string> = {
  ai: "AI",
  api: "API",
  github: "GitHub",
  linkedin: "LinkedIn",
  sev1: "SEV1",
  sev2: "SEV2",
  sev3: "SEV3",
  sev4: "SEV4",
};

/** Plain words for an internal code: "partially_refunded" -> "Partially refunded", "USER_LOGIN" -> "User login". */
/** Plain words for recorded staff and system actions; unknown codes fall back to human(). */
const ACTIONS: Record<string, string> = {
  "admin.user.status": "Changed account access",
  "admin.user.role": "Changed account type",
  "admin.user.revoke_sessions": "Signed a member out everywhere",
  "admin.job.status": "Hid or restored a job",
  "admin.job.delete": "Deleted a job",
  "admin.moderation.decision": "Decided a report",
  "admin.risk_flag.decision": "Decided a risk flag",
  "admin.announcement.create": "Created an announcement",
  "admin.announcement.update": "Changed an announcement",
  "admin.project.status": "Changed a project's status",
  "admin.incident.create": "Declared an incident",
  "admin.bootstrap": "Set up the first staff account",
  "incident.opened": "Opened an incident",
  "incident.resolved": "Resolved an incident",
  "feature_flag.update": "Changed a feature switch",
  "staff.roles.update": "Changed staff roles",
  "staff.member_content_access": "Opened a member's private content",
  "support.ticket.update": "Updated a support ticket",
  "trust.verification.verified": "Verified a member",
  "company.domain.confirmed": "Confirmed a company domain",
  "company.domain.removed": "Removed a company domain",
  "company.domain.revoked": "Revoked a company domain",
  "background.dead_letter.retry": "Retried a failed task",
  "background.source.update": "Changed an import source",
  "background.source.manual_import": "Started an import",
  "background.source.board_update": "Changed import boards",
  "background.source.validate_boards": "Checked import boards",
  "plan.edit": "Changed a price",
  "slack.identity.unlink": "Unlinked a Slack account",
  "auth.staff_sign_in": "Staff sign-in",
  "auth.sign_in_failed": "Failed sign-in",
  "auth.staff_access_denied": "Staff access refused",
  "auth.erasure": "Deleted an account",
  "security.permission_change": "Permission change",
  "security.staff_new_device": "Staff sign-in from a new device",
  "security.staff_denied": "Staff access refused",
  "security.auth_failures": "Repeated failed sign-ins",
  "security.signup_spike": "Unusual number of sign-ups",
  "security.identity_conflict": "Sign-in identity conflict",
};
export const actionLabel = (code?: string | null) =>
  (code && ACTIONS[code]) || human(code?.replace(/^admin\./, ""));

export const human = (code?: string | null) => {
  if (!code) return "—";
  const t = code.replace(/[_.]+/g, " ").trim().toLowerCase();
  const words = t.split(" ").map((w) => NAMES[w] ?? w).join(" ");
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/**
 * Sensitive actions: a reason is required (it goes into the audit trail), and
 * destructive ones also need the target typed back.
 */
export function ReasonDialog({
  title,
  confirmWord,
  danger,
  field,
  onCancel,
  onConfirm,
}: {
  title: string;
  confirmWord?: string;
  danger?: boolean;
  /** One value to edit along with the reason (for example a schedule); passed to onConfirm. */
  field?: { label: string; initial: string; hint?: string };
  onCancel: () => void;
  onConfirm: (reason: string, value: string) => Promise<void>;
}) {
  const dialog = useRef<HTMLDivElement>(null);
  const [opener] = useState(() =>
    typeof document === "undefined" ? null : (document.activeElement as HTMLElement | null),
  );
  useEffect(() => {
    dialog.current?.querySelector<HTMLElement>("input, textarea")?.focus();
    return () => {
      if (opener?.isConnected) opener.focus();
    };
  }, [opener]);
  const [reason, setReason] = useState("");
  const [typed, setTyped] = useState("");
  const [value, setValue] = useState(field?.initial ?? "");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const changed = !field || (!!value.trim() && value.trim() !== field.initial);
  const ok = changed && reason.trim().length >= 3 && (!confirmWord || typed === confirmWord) && !busy;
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
        <div className="dialog-head">
          <h3>{title}</h3>
          <button type="button" className="round-close" aria-label="Close" disabled={busy} onClick={onCancel}>
            <Ic n="x" s={20} />
          </button>
        </div>
        {field && (
          <label className="field dialog-value">
            {field.label}
            <input className="input" value={value} onChange={(e) => setValue(e.target.value)} />
            {field.hint && <span className="setting-hint">{field.hint}</span>}
          </label>
        )}
        <label className="field">
          Reason (recorded in the audit log)
          <textarea
            className="input"
            value={reason}
            aria-invalid={reason.length > 0 && reason.trim().length < 3}
            onChange={(e) => setReason(e.target.value)}
          />
          {reason.length > 0 && reason.trim().length < 3 && (
            <span className="field-error">Give at least 3 characters so the audit entry is useful.</span>
          )}
        </label>
        {confirmWord && (
          <label className="field confirm-field">
            <span>
              Type <code>{confirmWord}</code> to confirm
            </span>
            <input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} />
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
                await onConfirm(reason.trim(), value.trim());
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
          // A confirmation dialog opened from inside the panel handles its own keys.
          if ((e.target as HTMLElement).closest?.('[aria-modal="true"]') !== panel.current) return;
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
          <button ref={closeButton} className="round-close" onClick={onClose} aria-label="Close">
            <Ic n="x" s={18} />
          </button>
        </div>
        {children}
      </aside>
    </div>
  );
}

/** Who a row is about: name over email. The raw id stays in the tooltip and shows only when nothing else is known. */
export function Person({
  id,
  name,
  email,
  gone = "Deleted account",
}: {
  id?: string | null;
  name?: string | null;
  email?: string | null;
  gone?: string;
}) {
  const title = name || email;
  return (
    <div className="person-cell" title={id ?? undefined}>
      <Monogram name={title || "?"} size={30} />
      <div className="person-text">
        <strong>{title || gone}</strong>
        {email && email !== title ? (
          <div className="muted" title={email}>
            {email}
          </div>
        ) : (
          !title && id && <div className="muted mono-id">{id}</div>
        )}
      </div>
    </div>
  );
}

/** Choose an active staff member by name (GET /admin/staff-directory). */
export function StaffPicker({
  label,
  name,
  defaultValue,
  disabled,
  onPick,
}: {
  label: string;
  name?: string;
  defaultValue?: string | null;
  disabled?: boolean;
  /** Act on each choice (the control then resets); without it the select is a plain form field. */
  onPick?: (id: string, label: string) => void;
}) {
  const staff = useLoad<{ id: string; name: string; email: string }[]>("/admin/staff-directory");
  const rows = Array.isArray(staff.data) ? staff.data : [];
  return (
    <select
      // Remount once the list arrives so the default choice is applied.
      key={rows.length}
      className="input"
      aria-label={label}
      name={name}
      disabled={disabled || !!staff.error}
      {...(onPick
        ? { value: "", onChange: (e) => e.target.value && onPick(e.target.value, e.target.selectedOptions[0].text) }
        : { defaultValue: defaultValue ?? "" })}
    >
      <option value="">{staff.error ? "Staff list unavailable" : onPick ? "Assign to…" : "Unassigned"}</option>
      {!onPick && defaultValue && !rows.some((s) => s.id === defaultValue) && (
        <option value={defaultValue}>Current assignee</option>
      )}
      {rows.map((s) => (
        <option key={s.id} value={s.id}>
          {s.name === s.email ? s.email : `${s.name} (${s.email})`}
        </option>
      ))}
    </select>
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
  useLayoutEffect(() => {
    if (!open) return;
    const rect = trigger.current!.getBoundingClientRect();
    setPosition({
      top: Math.max(8, Math.min(rect.bottom + 4, window.innerHeight - (popup.current?.offsetHeight ?? 0) - 8)),
      right: Math.max(8, window.innerWidth - rect.right),
    });
    popup.current?.querySelector<HTMLButtonElement>("button:not([disabled])")?.focus({ preventScroll: true });
    const away = (e: MouseEvent) => {
      if (!trigger.current?.contains(e.target as Node) && !popup.current?.contains(e.target as Node)) setOpen(false);
    };
    const dismiss = () => setOpen(false);
    // Close once the button really moves; the last event of a scroll that already ended is ignored.
    const scrolled = () => {
      const now = trigger.current?.getBoundingClientRect();
      if (!now || Math.abs(now.top - rect.top) > 4 || Math.abs(now.left - rect.left) > 4) dismiss();
    };
    document.addEventListener("mousedown", away);
    window.addEventListener("resize", dismiss);
    window.addEventListener("scroll", scrolled, true);
    return () => {
      document.removeEventListener("mousedown", away);
      window.removeEventListener("resize", dismiss);
      window.removeEventListener("scroll", scrolled, true);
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

export interface FunnelStep {
  key: string;
  label: string;
  /** The figure the bar is drawn from; null when it was not measured. */
  value: number | null;
  /** Word after the figure, for example "people" or "events". */
  unit?: string;
  /** A second true figure shown small, for example the event count next to people. */
  extra?: string;
}

/**
 * Funnel drawn as one row per step: a gradient bar sized against the largest step, the figure, and the
 * share kept from the previous step when both were measured in the same unit. No figure is invented:
 * an unmeasured step shows "–" and no bar.
 */
export function FunnelBars({ steps, label }: { steps: FunnelStep[]; label: string }) {
  const max = Math.max(1, ...steps.map((s) => s.value ?? 0));
  return (
    <ol className="funnel-viz" aria-label={label}>
      {steps.map((s, i) => {
        const prev = steps[i - 1];
        const kept =
          prev && prev.value && s.value != null && prev.unit === s.unit
            ? Math.round((s.value / prev.value) * 100)
            : null;
        const width = s.value ? Math.max(2, (s.value / max) * 100) : 0;
        return (
          <li key={s.key} style={{ ["--step" as string]: i, ["--w" as string]: `${width}%` }}>
            <span className="funnel-label">{s.label}</span>
            {kept != null ? <span className="funnel-kept" title={`${kept}% of previous step`}>
                {kept}%<span className="funnel-kept-words"> of previous step</span>
              </span> : <span />}
            <span className="funnel-figure num">
              <strong>{s.value == null ? "–" : s.value.toLocaleString()}</strong>
              {s.value != null && s.unit ? <span className="muted"> {s.unit}</span> : null}
              {s.extra ? <span className="muted"> · {s.extra}</span> : null}
            </span>
            <span className="funnel-track" aria-hidden="true">
              <span className="funnel-fill" />
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** Secondary explanation behind a small "How this is counted" switch, so the card leads with the picture. */
export function MoreInfo({ summary = "How this is counted", children }: { summary?: string; children: ReactNode }) {
  return (
    <details className="more-info">
      <summary>{summary}</summary>
      <div className="muted">{children}</div>
    </details>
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

/**
 * Waiting-work counts for the left rail and top tabs, read from the same endpoints the screens use.
 * Each figure is fetched on its own; one that fails is simply left out. Refreshed when the screen changes.
 */
export function useRailCounts(enabled: boolean, screen: string, areas: string[] | null) {
  const [counts, setCounts] = useState<Record<string, number | undefined>>({});
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    const put = (key: string, value: number | null | undefined) => {
      if (live && typeof value === "number") setCounts((c) => (c[key] === value ? c : { ...c, [key]: value }));
    };
    const can = (area: string) => !areas || areas.includes(area);
    const total = (key: string, path: string) =>
      api<unknown[]>(path)
        .then((r) => put(key, r.total))
        .catch(() => {});
    if (can("support")) {
      void total("tickets", "/admin/support/tickets?status=active&limit=1");
      void total("mytickets", "/admin/support/tickets?assignee=me&status=active&limit=1");
    }
    if (can("moderation"))
      api<{ status: string }[]>("/moderation/reports")
        .then((r) => put("reports", r.data.filter((x) => x.status === "OPEN").length))
        .catch(() => {});
    if (can("trust")) void total("verifications", "/trust/verifications?status=WAITING&limit=1");
    if (can("background"))
      api<{ dead_letters_open: number }>("/admin/background/overview")
        .then((r) => put("background", r.data.dead_letters_open))
        .catch(() => {});
    return () => {
      live = false;
    };
  }, [enabled, screen, areas]);
  return counts;
}

/**
 * Phones show tables as stacked cards: each cell gets its column name in `data-label`
 * (read from the table's header row) so CSS can print it beside the value.
 */
export function useCellLabels(root: { current: HTMLElement | null }) {
  useEffect(() => {
    const el = root.current;
    if (!el || typeof MutationObserver === "undefined") return;
    let frame = 0;
    const label = () => {
      frame = 0;
      el.querySelectorAll("table").forEach((table) => {
        const heads = Array.from(table.querySelectorAll("thead th")).map((th) => th.textContent?.trim() ?? "");
        if (!heads.length) return;
        table.querySelectorAll("tbody tr").forEach((tr) => {
          Array.from(tr.children).forEach((cell, i) => {
            const name = heads[i] ?? "";
            if (cell.getAttribute("data-label") !== name) cell.setAttribute("data-label", name);
          });
        });
      });
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(label);
    };
    label();
    const observer = new MutationObserver(schedule);
    observer.observe(el, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  });
}

/**
 * On wide screens a screen's actions float inside the page header (see globals.css). Reserve their width on the
 * header text so the description wraps beside them instead of running underneath.
 */
export function useHeadActionSpace(root: { current: HTMLElement | null }) {
  useEffect(() => {
    const el = root.current;
    if (!el || typeof MutationObserver === "undefined") return;
    let frame = 0;
    const fit = () => {
      frame = 0;
      const copy = el.querySelector<HTMLElement>(".page-head-copy");
      if (!copy) return;
      const head = el.querySelector<HTMLElement>(".page > section:first-child > .module-head");
      const floating = !!head && head.childElementCount > 1 && getComputedStyle(head).position === "absolute";
      const space = floating ? `${Math.ceil(head!.getBoundingClientRect().width) + 16}px` : "";
      if (copy.style.paddingRight !== space) copy.style.paddingRight = space;
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(fit);
    };
    fit();
    const observer = new MutationObserver(schedule);
    observer.observe(el, { childList: true, subtree: true });
    window.addEventListener("resize", schedule);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", schedule);
      if (frame) cancelAnimationFrame(frame);
    };
  });
}
