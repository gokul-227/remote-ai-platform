import { useEffect, useRef } from "react";

const ENTRY = "rapWindow";

/**
 * Lets the browser's Back button (or the phone's back gesture) close an open window
 * instead of leaving the page underneath it. While the window is open there is one extra
 * history entry for the same address; closing it any other way removes that entry again.
 *
 * Use it in the component that owns the open state, not in the window itself.
 */
export function useBackToClose(open: boolean, onClose: () => void, hashParam?: string) {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    if (!open) return;
    // Keep a deep link on the dialog entry and the plain board underneath it.
    const hash = window.location.hash;
    const [path, query] = hash.split("?");
    const params = new URLSearchParams(query);
    if (hashParam && params.has(hashParam)) {
      params.delete(hashParam);
      window.history.replaceState(window.history.state, "", path + (params.size ? "?" + params : ""));
    }
    window.history.pushState({ [ENTRY]: true }, "", hash || undefined);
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
  }, [open, hashParam]);
}
