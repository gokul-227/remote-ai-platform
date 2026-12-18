import { useEffect, useRef, useState } from "react";
import { useDialogFocus } from "../rap_kit";
import { SlideView, type Slide } from "./SlideView";

const MOVES: Record<string, Keyframe[]> = {
  fade: [{ opacity: 0 }, { opacity: 1 }],
  slide: [
    { transform: "translateX(12%)", opacity: 0 },
    { transform: "translateX(0)", opacity: 1 },
  ],
  zoom: [
    { transform: "scale(0.86)", opacity: 0 },
    { transform: "scale(1)", opacity: 1 },
  ],
};
const linesOf = (s: Slide) =>
  `${s.body}\n${s.layout === "two" ? (s.body2 ?? "") : ""}`.split("\n").filter(Boolean).length;

/** Full-screen slide show, with optional notes, the next slide and a clock. */
export function Presenter({
  slides,
  theme,
  start,
  withNotes,
  onExit,
}: {
  slides: Slide[];
  theme?: string;
  start: number;
  withNotes?: boolean;
  onExit: () => void;
}) {
  const [i, setI] = useState(start);
  const box = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  useDialogFocus(box, true, onExit);
  const [notes, setNotes] = useState(!!withNotes);
  const [revealed, setRevealed] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const s = slides[i];
  const go = (k: number) => {
    setI(Math.max(0, Math.min(slides.length - 1, k)));
    setRevealed(0);
  };
  const advance = () => {
    if (s.animation === "by-point" && revealed < linesOf(s)) setRevealed((n) => n + 1);
    else if (i < slides.length - 1) go(i + 1);
  };
  useEffect(() => {
    const timer = window.setInterval(() => setSeconds((n) => n + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    const now = slides[i];
    const frames = MOVES[now.transition ?? "none"];
    if (!frames || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const run = stage.current?.animate?.(frames, {
      duration: Math.min(2000, Math.max(100, now.duration ?? 300)),
      easing: "ease-out",
    });
    return () => run?.cancel();
  }, [i, slides]);
  useEffect(() => {
    const element = box.current;
    element?.requestFullscreen?.().catch(() => undefined);
    return () => {
      if (element && document.fullscreenElement === element) document.exitFullscreen().catch(() => undefined);
    };
  }, []);
  // Some engines consume Escape themselves when leaving native fullscreen.
  useEffect(() => {
    const onChange = () => {
      if (!document.fullscreenElement) onExit();
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, [onExit]);
  const next = slides[i + 1];
  return (
    <div
      ref={box}
      tabIndex={-1}
      role="dialog"
      aria-label="Presentation"
      aria-modal="true"
      className="rap-show"
      data-notes={notes}
      onKeyDown={(e) => {
        if (e.key === " " && e.target !== e.currentTarget) return;
        if (["ArrowRight", "ArrowDown", " ", "PageDown"].includes(e.key)) (e.preventDefault(), advance());
        if (["ArrowLeft", "ArrowUp", "PageUp"].includes(e.key)) (e.preventDefault(), go(i - 1));
        if (e.key === "Home") go(0);
        if (e.key === "End") go(slides.length - 1);
      }}
    >
      <div className="rap-show-stage" onClick={advance}>
        <div ref={stage}>
          <SlideView
            slide={s}
            theme={theme}
            heading="h1"
            revealed={s.animation === "by-point" ? revealed : undefined}
          />
        </div>
      </div>
      {notes && (
        <aside aria-label="Presenter view">
          <p className="rap-show-clock">
            {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
          </p>
          <b>Next slide</b>
          {next ? (
            <div className="rap-show-next">
              <SlideView slide={next} theme={theme} />
            </div>
          ) : (
            <p>End of presentation</p>
          )}
          <b>Speaker notes</b>
          <p className="rap-show-notes">{s.notes || "No notes for this slide."}</p>
          <small>
            This view is on the same screen as your slides. People who can see this screen can see your notes.
          </small>
        </aside>
      )}
      <div className="rap-show-bar">
        <button onClick={() => go(i - 1)} disabled={i === 0}>
          Previous
        </button>
        <span>
          {i + 1} / {slides.length}
        </span>
        <button data-autofocus onClick={advance}>
          Next
        </button>
        <i />
        <button onClick={() => setNotes(!notes)}>{notes ? "Hide presenter view" : "Presenter view"}</button>
        <button onClick={onExit}>Exit (Esc)</button>
      </div>
    </div>
  );
}
