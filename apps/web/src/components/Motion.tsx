"use client";
/**
 * Small in-house motion pieces (no library). See figma/styles/motion.css for the rules:
 * long-running motion stops off-screen and when the tab is hidden, the visitor can pause it, and
 * prefers-reduced-motion turns it off. Everything renders its final state on the server, so crawlers
 * and visitors without JavaScript see the content.
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { flushSync } from "react-dom";

const PAUSE_KEY = "rap.motion";

function subscribeReduced(cb: () => void) {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener?.("change", cb);
  return () => mq.removeEventListener?.("change", cb);
}
/** True when the person asked the system for less motion. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReduced,
    () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );
}

const pauseListeners = new Set<() => void>();
function readPaused(): boolean {
  try {
    return typeof window !== "undefined" && window.localStorage.getItem(PAUSE_KEY) === "paused";
  } catch {
    return false;
  }
}
function applyPaused(p: boolean) {
  if (typeof document !== "undefined") {
    if (p) document.documentElement.dataset.motion = "paused";
    else delete document.documentElement.dataset.motion;
  }
}
/** The visitor's "Pause motion" choice, shared by every moving piece and kept across visits. */
export function useMotionPaused(): [boolean, (p: boolean) => void] {
  const paused = useSyncExternalStore(
    (cb) => {
      pauseListeners.add(cb);
      return () => pauseListeners.delete(cb);
    },
    readPaused,
    () => false,
  );
  useEffect(() => applyPaused(paused), [paused]);
  const set = (p: boolean) => {
    try {
      if (p) window.localStorage.setItem(PAUSE_KEY, "paused");
      else window.localStorage.removeItem(PAUSE_KEY);
    } catch {
      /* storage unavailable: the choice lasts for this page */
    }
    applyPaused(p);
    pauseListeners.forEach((l) => l());
  };
  return [paused, set];
}

/** A button that pauses and restarts all long-running motion (WCAG 2.2.2). Hidden under reduced motion. */
export function MotionToggle({ className }: { className?: string }) {
  const [paused, setPaused] = useMotionPaused();
  return (
    <button
      type="button"
      className={["rap-motion-toggle", className].filter(Boolean).join(" ")}
      aria-pressed={paused}
      onClick={() => setPaused(!paused)}
    >
      <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" fill="currentColor">
        {paused ? <path d="M3 1.5v9l7-4.5z" /> : <path d="M2.5 1.5h2.5v9H2.5zM7 1.5h2.5v9H7z" />}
      </svg>
      {paused ? "Play motion" : "Pause motion"}
    </button>
  );
}

/** Whether an element is on screen (and the tab visible). Starts true so nothing waits to appear. */
export function useInView<T extends Element>(rootMargin = "120px"): [React.RefObject<T | null>, boolean] {
  const ref = useRef<T | null>(null);
  const [seen, setSeen] = useState(true);
  const [visibleTab, setVisibleTab] = useState(true);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setSeen(e.isIntersecting), { rootMargin });
    io.observe(el);
    return () => io.disconnect();
  }, [rootMargin]);
  useEffect(() => {
    const f = () => setVisibleTab(document.visibilityState !== "hidden");
    document.addEventListener("visibilitychange", f);
    return () => document.removeEventListener("visibilitychange", f);
  }, []);
  return [ref, seen && visibleTab];
}

/**
 * A wrapper whose long-running motion plays only while on screen: sets data-playing for the CSS, and
 * with `parallax` follows the pointer lightly (pointer devices only; --px/--py between -1 and 1).
 */
export function MotionScope({
  as: Tag = "div",
  className,
  style,
  parallax,
  children,
  ...rest
}: {
  as?: "div" | "section" | "aside" | "figure";
  className?: string;
  style?: CSSProperties;
  parallax?: boolean;
  children: ReactNode;
} & Partial<Record<`aria-${string}` | `data-${string}` | "id" | "role", string>>) {
  const [ref, inView] = useInView<HTMLElement>();
  const reduced = useReducedMotion();
  useEffect(() => {
    const el = ref.current;
    if (!parallax || !el || reduced || !window.matchMedia?.("(pointer: fine)").matches) return;
    let raf = 0;
    const move = (e: PointerEvent) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect();
        el.style.setProperty("--px", (((e.clientX - r.left) / r.width) * 2 - 1).toFixed(3));
        el.style.setProperty("--py", (((e.clientY - r.top) / r.height) * 2 - 1).toFixed(3));
      });
    };
    const leave = () => {
      el.style.setProperty("--px", "0");
      el.style.setProperty("--py", "0");
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", leave);
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerleave", leave);
    };
  }, [parallax, reduced, ref]);
  return (
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    <Tag ref={ref as any} className={className} style={style} data-playing={inView ? "true" : "false"} {...rest}>
      {children}
    </Tag>
  );
}

/**
 * Counts up to a true number once, when it first comes into view. Server and no-JS render the final
 * figure; screen readers always get the final figure.
 */
export function CountUp({ value, format = (n) => n.toLocaleString("en-US"), duration = 700 }: {
  value: number;
  format?: (n: number) => string;
  duration?: number;
}) {
  const [ref, inView] = useInView<HTMLSpanElement>("0px");
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(value);
  const done = useRef(false);
  useEffect(() => {
    if (done.current || !inView || reduced || value <= 0) return;
    done.current = true;
    let raf = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / duration);
      setShown(Math.round(value * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    setShown(0);
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [inView, reduced, value, duration]);
  return (
    <span ref={ref}>
      <span aria-hidden="true">{format(shown)}</span>
      <span className="sr-only">{format(value)}</span>
    </span>
  );
}

/** A progress or match ring that fills once when it first appears (CSS @starting-style). `pct` is a true value from 0 to 100. */
export function ProgressRing({ pct, size = 56, stroke = 6, label, cat, title }: {
  pct: number;
  size?: number;
  stroke?: number;
  label?: ReactNode;
  cat?: string;
  title: string;
}) {
  const r = (size - stroke) / 2;
  const len = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(100, pct));
  return (
    <span className="rap-ring" data-cat={cat} style={{ width: size, height: size, ["--len" as string]: len }} role="img" aria-label={title}>
      <svg width={size} height={size} aria-hidden="true">
        <circle className="rap-ring-track" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} />
        <circle
          className="rap-ring-value"
          cx={size / 2}
          cy={size / 2}
          r={r}
          strokeWidth={stroke}
          strokeDasharray={len}
          strokeDashoffset={len * (1 - p / 100)}
        />
      </svg>
      {label != null ? <span className="rap-ring-label" aria-hidden="true">{label}</span> : null}
    </span>
  );
}

/** A marquee of real items. Duplicates the row for a seamless loop; the copy is hidden from readers. */
export function Marquee({ children, label, seconds = 40 }: { children: ReactNode; label: string; seconds?: number }) {
  return (
    <MotionScope className="rap-marquee" aria-label={label} role="region" style={{ ["--rap-marquee-time" as string]: `${seconds}s` }}>
      <div className="rap-marquee-track">
        <div style={{ display: "flex", gap: 12 }}>{children}</div>
        <div style={{ display: "flex", gap: 12 }} aria-hidden="true" inert>
          {children}
        </div>
      </div>
    </MotionScope>
  );
}

/** Runs a state change inside a View Transition where supported (hash-routed app screens). */
export function withViewTransition(change: () => void) {
  type Transition = { ready?: Promise<unknown>; finished?: Promise<unknown>; updateCallbackDone?: Promise<unknown> };
  const d = typeof document !== "undefined" ? (document as Document & { startViewTransition?: (cb: () => void) => Transition | undefined }) : null;
  const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (!d?.startViewTransition || reduced) {
    change();
    return;
  }
  try {
    const t = d.startViewTransition(() => flushSync(change));
    // A quick second navigation skips the first transition; its promises then reject with AbortError.
    // That is expected, not an error: swallow it so it never surfaces as an uncaught page error.
    for (const pr of [t?.ready, t?.finished, t?.updateCallbackDone]) pr?.catch(() => {});
  } catch {
    change();
  }
}
