"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { api, ApiError } from "@/lib/client";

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
  return (
    <section>
      <div className="module-head">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function State({
  loading,
  error,
  empty,
  retry,
}: {
  loading?: boolean;
  error?: string;
  empty?: boolean;
  retry?: () => void;
}) {
  if (error)
    return (
      <div className="card error">
        {error}{" "}
        {retry && (
          <button className="btn" onClick={retry}>
            Retry
          </button>
        )}
      </div>
    );
  if (loading)
    return (
      <div className="card module-state muted" role="status">
        Loading…
      </div>
    );
  if (empty)
    return (
      <div className="card module-state">
        <h3>Nothing to review yet</h3>
        <p className="muted">
          Records will appear here when available. Check the current filters or choose another view from the navigation.
        </p>
      </div>
    );
  return null;
}

export const when = (iso?: string | null) => (iso ? new Date(iso).toLocaleString() : "—");

/**
 * Sensitive actions: a reason is required (it goes into the audit trail), and
 * destructive ones also need the target typed back.
 */
export function ReasonDialog({
  title,
  confirmWord,
  danger,
  onCancel,
  onConfirm,
}: {
  title: string;
  confirmWord?: string;
  danger?: boolean;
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
        <label>
          Reason (recorded in the audit log)
          <textarea
            className="input"
            style={{ width: "100%", height: 70 }}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            autoFocus
          />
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
        <div className="row" style={{ justifyContent: "flex-end", marginTop: 12 }}>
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
  useEffect(() => {
    const close = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onClose]);
  return (
    <div className="drawer" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <aside role="dialog" aria-modal="true" aria-label={title}>
        <div className="drawer-head">
          <h2>{title}</h2>
          <button className="btn" onClick={onClose}>
            Close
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
    <dl>
      {items.map(([k, v]) => (
        <div key={k} style={{ display: "contents" }}>
          <dt>{k}</dt>
          <dd>{v ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}
