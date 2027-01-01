import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CountUp, Marquee, MotionToggle, ProgressRing, withViewTransition } from "./Motion";

const css = readFileSync(join(__dirname, "..", "figma", "styles", "motion.css"), "utf8");

afterEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.motion;
});

describe("motion pieces", () => {
  it("Pause motion pauses every long-running animation and is remembered", () => {
    render(<MotionToggle />);
    const btn = screen.getByRole("button", { name: "Pause motion" });
    expect(btn).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(btn);
    expect(document.documentElement.dataset.motion).toBe("paused");
    expect(localStorage.getItem("rap.motion")).toBe("paused");
    expect(screen.getByRole("button", { name: "Play motion" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Play motion" }));
    expect(document.documentElement.dataset.motion).toBeUndefined();
  });

  it("CountUp always gives readers the true final number", () => {
    render(<CountUp value={1234} />);
    expect(screen.getByText("1,234", { selector: ".sr-only" })).toBeInTheDocument();
  });

  it("ProgressRing is labelled and draws the true share", () => {
    render(<ProgressRing pct={50} size={40} stroke={4} title="Profile 50% complete" label="50%" />);
    const ring = screen.getByRole("img", { name: "Profile 50% complete" });
    const value = ring.querySelector(".rap-ring-value")!;
    const len = 2 * Math.PI * 18;
    expect(Number(value.getAttribute("stroke-dashoffset"))).toBeCloseTo(len / 2, 3);
  });

  it("Marquee hides its loop copy from readers and keyboards", () => {
    render(<Marquee label="This week">{<a href="https://example.com/x">Job</a>}</Marquee>);
    expect(screen.getAllByRole("link", { name: "Job" })).toHaveLength(1);
  });

  it("withViewTransition uses the API when present and falls back otherwise", () => {
    const change = vi.fn();
    withViewTransition(change);
    expect(change).toHaveBeenCalledTimes(1);
    const start = vi.fn((cb: () => void) => cb());
    (document as unknown as { startViewTransition: unknown }).startViewTransition = start;
    act(() => withViewTransition(change));
    expect(start).toHaveBeenCalledTimes(1);
    expect(change).toHaveBeenCalledTimes(2);
    delete (document as unknown as { startViewTransition?: unknown }).startViewTransition;
  });

  it("withViewTransition handles a skipped transition without an unhandled rejection", async () => {
    const skipped = () => {
      const pr = Promise.reject(new DOMException("Transition was skipped", "AbortError"));
      return pr;
    };
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    (document as unknown as { startViewTransition: unknown }).startViewTransition = (cb: () => void) => {
      cb();
      return { ready: skipped(), finished: skipped(), updateCallbackDone: skipped() };
    };
    act(() => withViewTransition(() => {}));
    await new Promise((r) => setTimeout(r, 20));
    process.off("unhandledRejection", unhandled);
    delete (document as unknown as { startViewTransition?: unknown }).startViewTransition;
    expect(unhandled).not.toHaveBeenCalled();
  });
});

describe("motion.css rules", () => {
  it("turns every moving pattern off under reduced motion", () => {
    const reduced = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));
    for (const cls of [".rap-aurora::after", ".rap-float", ".rap-marquee-track", ".rap-map-ping", ".rap-demo-progress", ".rap-draw-check path"])
      expect(reduced).toContain(cls);
  });
  it("pauses long-running motion off-screen and on the visitor's switch", () => {
    expect(css).toContain('[data-playing="false"]');
    expect(css).toContain('html[data-motion="paused"]');
  });
  it("uses the shared duration tokens", () => {
    const tokens = readFileSync(join(__dirname, "..", "figma", "brand-tokens.css"), "utf8");
    for (const [k, v] of [["fast", "120ms"], ["normal", "200ms"], ["slow", "400ms"], ["slower", "700ms"]])
      expect(tokens).toContain(`--rap-duration-${k}: ${v};`);
  });
});
