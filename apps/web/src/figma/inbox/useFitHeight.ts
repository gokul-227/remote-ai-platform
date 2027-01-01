import { useLayoutEffect, useRef } from "react";

/**
 * Size a chat pane to the space left on screen: from its top edge down to the bottom bar
 * (phones) or the window edge, so the message box is always in view without scrolling the page.
 */
export function useFitHeight<T extends HTMLElement>(gap = 12) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      const bar = document.querySelector<HTMLElement>(".rap-mobile");
      const barH = bar && getComputedStyle(bar).position === "fixed" ? bar.getBoundingClientRect().height : 0;
      const top = el.getBoundingClientRect().top + window.scrollY;
      const h = Math.max(360, window.innerHeight - Math.max(top - window.scrollY, 0) - barH - gap);
      el.style.height = `${h}px`;
    };
    fit();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);
    ro?.observe(document.body);
    window.addEventListener("resize", fit);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, [gap]);
  return ref;
}
