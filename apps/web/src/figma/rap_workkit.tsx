"use client";
/**
 * Small shared building blocks for the Work and Workspace areas:
 * an accessible tab row (WAI-ARIA tabs with arrow-key navigation) and
 * consistent loading / error states with a primary action.
 */
import { useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { cx } from "./rap_kit";
import { ErrorState as KitError, LoadingState as KitLoading } from "./States";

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
  // Keep the selected tab visible when the row scrolls sideways on small screens.
  useEffect(() => {
    const r = row.current;
    const t = r?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    if (!r || !t) return;
    const left = t.getBoundingClientRect().left - r.getBoundingClientRect().left + r.scrollLeft;
    if (left < r.scrollLeft || left + t.offsetWidth > r.scrollLeft + r.clientWidth) {
      r.scrollLeft = Math.max(0, left - 16);
    }
  }, [v]);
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

/** Loading and error states: the shared set in States.tsx. */
export function LoadingState({ label }: { label: string }) {
  return <KitLoading text={label} />;
}
/** Error state with a retry action; never shows raw server text. */
export function ErrorState({ title, onRetry }: { title: string; onRetry: () => void }) {
  return <KitError title={title} onRetry={onRetry} />;
}
