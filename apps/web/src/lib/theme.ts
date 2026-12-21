import { useSyncExternalStore } from "react";

export type ThemePreference = "light" | "dark" | "system";
const KEY = "plyntiq-theme";
const listeners = new Set<() => void>();

function read(): ThemePreference {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

let preference: ThemePreference = typeof window === "undefined" ? "system" : read();
const mq = typeof window === "undefined" ? undefined : window.matchMedia?.("(prefers-color-scheme: dark)");

function apply() {
  const dark = preference === "dark" || (preference === "system" && !!mq?.matches);
  document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
}

/** Call once at start-up: applies the theme, follows the OS in "system" mode, enables fades after first paint. */
export function startTheme() {
  apply();
  mq?.addEventListener("change", () => preference === "system" && apply());
  requestAnimationFrame(() => document.documentElement.classList.add("theme-ready"));
}

export function setThemePreference(pref: ThemePreference) {
  preference = pref;
  try {
    if (pref === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, pref);
  } catch {
    /* private mode: still applies for this visit */
  }
  apply();
  listeners.forEach((l) => l());
}

export function useThemePreference(): ThemePreference {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => preference,
    () => "system",
  );
}
