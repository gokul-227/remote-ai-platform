import { useEffect, useRef } from "react";

const ENTRY = "rapWindow";

/**
 * Lets the browser's Back button (or the phone's back gesture) close an open window
 * instead of leaving the page underneath it. While the window is open there is one extra
 * history entry for the same address; closing it any other way removes that entry again.
 *
 * Use it in the component that owns the open state, not in the window itself.
 */
export function useBackToClose(open: boolean, onClose: () => void) {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    if (!open) return;
    window.history.pushState({ [ENTRY]: true }, "");
    let left = false;
    const onPop = () => {
      left = true;
      close.current();
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      // Another page may have been opened from inside the window: then the entry is not on top.
      if (!left && window.history.state?.[ENTRY]) window.history.back();
    };
  }, [open]);
}
