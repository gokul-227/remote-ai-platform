"use client";

import { useEffect } from "react";

/** Pages outside the console shell (404) still follow the theme the staff member chose. */
export function StoredTheme() {
  useEffect(() => {
    try {
      if (localStorage.getItem("rap-theme") === "dark") document.documentElement.dataset.theme = "dark";
    } catch {}
  }, []);
  return null;
}
