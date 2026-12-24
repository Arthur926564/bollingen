import { useCallback, useEffect, useState } from "react";
import type { Theme } from "../bindings/Theme";
import { api } from "./api";
import { errorMessage } from "./errors";
import { useChanged } from "./useChanged";

// The database is the source of truth; this copy only lets the first paint use the right
// colours before the settings arrive. Both windows share it.
const CACHE_KEY = "bollingen.theme";

export const THEMES: { id: Theme; label: string }[] = [
  { id: "system", label: "System" },
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
];

export function isTheme(value: unknown): value is Theme {
  return THEMES.some((t) => t.id === value);
}

const systemDark = () => window.matchMedia?.("(prefers-color-scheme: dark)");

/** Sets `data-theme` on <html> to the palette in index.css: "system" becomes the system's. */
export function applyTheme(theme: Theme) {
  const dark = theme === "system" ? systemDark()?.matches : theme === "dark";
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  try {
    // The choice, not what it came to: the system may differ next time.
    localStorage.setItem(CACHE_KEY, theme);
  } catch {
    // Storage can be unavailable; the stored setting still applies once loaded.
  }
}

function applyCachedTheme() {
  let cached: string | null = null;
  try {
    cached = localStorage.getItem(CACHE_KEY);
  } catch {
    // Fall through to the system theme.
  }
  applyTheme(isTheme(cached) ? cached : "system");
}

/** Once per window, before the first paint: the theme used last, then whatever the system
 * changes to while "system" is chosen (the cache holds the choice, for both windows). */
export function startTheme() {
  applyCachedTheme();
  systemDark()?.addEventListener("change", applyCachedTheme);
}

/** The saved theme, kept applied to the document; `choose` saves a new one right away. */
export function useTheme() {
  const [theme, setTheme] = useState<Theme>();
  const [error, setError] = useState<string>();

  const load = useCallback(() => {
    api.getSettings().then(
      (s) => {
        setTheme(s.theme);
        applyTheme(s.theme);
      },
      (e: unknown) => setError(errorMessage(e)),
    );
  }, []);
  useEffect(load, [load]);
  useChanged(["settings"], load);

  const choose = useCallback(async (next: Theme) => {
    setTheme(next);
    applyTheme(next);
    setError(undefined);
    try {
      // Only the theme: a half-edited settings form is left alone.
      await api.updateSettings({ theme: next });
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);

  return { theme, choose, error };
}
