"use client";
/**
 * Small shared building blocks for the Work and Workspace areas:
 * an accessible tab row (WAI-ARIA tabs with arrow-key navigation) and
 * consistent loading / error states with a primary action.
 */
import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { Btn, Ic, cx } from "./rap_kit";

export function SectionTabs({
  items,
  v,
  set,
  label,
  c = "",
}: {
  items: [string, ReactNode][];
  v: string;
  set: (k: string) => void;
  label: string;
  c?: string;
}) {
  const row = useRef<HTMLDivElement>(null);
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const n = items.length;
    const next =
      e.key === "ArrowRight"
        ? (i + 1) % n
        : e.key === "ArrowLeft"
          ? (i - 1 + n) % n
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? n - 1
              : -1;
    if (next < 0) return;
    e.preventDefault();
    set(items[next][0]);
    row.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
  };
  return (
    <div ref={row} role="tablist" aria-label={label} className={cx("rap-ws-tabs", c)}>
      {items.map(([k, l], i) => (
        <button
          key={k}
          type="button"
          role="tab"
          aria-selected={v === k}
          tabIndex={v === k ? 0 : -1}
          onClick={() => set(k)}
          onKeyDown={(e) => onKey(e, i)}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

/** Polite loading placeholder that screen readers announce once. */
export function LoadingState({ label }: { label: string }) {
  return (
    <div className="rap-ws-state" role="status" aria-live="polite">
      <span className="rap-ws-spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

/** Error state with a retry action; never shows raw server text. */
export function ErrorState({ title, onRetry }: { title: string; onRetry: () => void }) {
  return (
    <div className="rap-ws-state rap-ws-error" role="alert">
      <Ic n="flag" s={20} />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{title}</p>
        <p className="text-sm text-slate-500">Check your connection and try again.</p>
      </div>
      <Btn v="outline" sm onClick={onRetry}>
        Try again
      </Btn>
    </div>
  );
}
