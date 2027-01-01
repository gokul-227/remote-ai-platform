import { useEffect, useState } from "react";

/**
 * The shell's left-panel slot (`#rap-panel-slot`, rap_shell.tsx) on computers (1100 px and wider), where a
 * page can show its own controls under the place's menu (Jobs: the filters). Null on smaller screens, where
 * the panel is an icon rail or a drawer, so the page keeps its own sheet.
 */
export function usePanelSlot(): HTMLElement | null {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const media = typeof window.matchMedia === "function" ? window.matchMedia("(min-width: 1100px)") : null;
    const pick = () => setSlot(media?.matches ? document.getElementById("rap-panel-slot") : null);
    pick();
    media?.addEventListener?.("change", pick);
    return () => media?.removeEventListener?.("change", pick);
  }, []);
  return slot;
}
