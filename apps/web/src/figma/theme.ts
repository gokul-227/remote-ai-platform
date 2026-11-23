// Appearance: light, dark or follow the device ("system", the default).
// The choice is stored per browser in localStorage("rap-theme"). Guests always
// see the light marketing look; "rap-member" marks a signed-in browser so the
// inline boot script in app/layout.tsx can paint the right theme before React
// hydrates (no flash of the wrong theme).
import { useEffect, useState } from "react";

import { MEMBER_KEY, THEME_KEY } from "./theme_boot";

export type ThemeChoice = "light" | "dark" | "system";
const EVENT = "rap-theme-change";

export function readTheme(): ThemeChoice {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

export function resolveDark(choice: ThemeChoice, member: boolean): boolean {
  if (!member) return false;
  if (choice === "dark") return true;
  if (choice === "light") return false;
  return !!window.matchMedia?.("(prefers-color-scheme: dark)")?.matches;
}

export function applyTheme(choice: ThemeChoice, member: boolean) {
  const dark = resolveDark(choice, member);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.documentElement.style.colorScheme = dark ? "dark" : "light";
}

export function saveTheme(choice: ThemeChoice) {
  try {
    localStorage.setItem(THEME_KEY, choice);
  } catch {}
  window.dispatchEvent(new CustomEvent(EVENT, { detail: choice }));
}

export function markMember(member: boolean) {
  try {
    if (member) localStorage.setItem(MEMBER_KEY, "1");
    else localStorage.removeItem(MEMBER_KEY);
  } catch {}
}

/** Current choice, kept in sync across every toggle on the page. */
export function useTheme(): [ThemeChoice, (t: ThemeChoice) => void] {
  const [theme, setTheme] = useState<ThemeChoice>(readTheme);
  useEffect(() => {
    const on = (e: Event) => setTheme((e as CustomEvent<ThemeChoice>).detail);
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  return [theme, saveTheme];
}
