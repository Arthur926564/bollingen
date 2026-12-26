import { useCallback, useRef, useState } from "react";

// What you typed and haven't saved, by form. In memory only: it goes when the app closes.
const kept = new Map<string, unknown>();

/** Forget every draft: an import replaced what they were about. */
export function clearDrafts() {
  kept.clear();
}

/** What is kept for the form `key`, if anything. */
export function keptDraft<T>(key: string): T | undefined {
  return kept.get(key) as T | undefined;
}

/** Fill the form `key` in for the next time it opens. */
export function keepDraft(key: string, value: unknown) {
  kept.set(key, value);
}

/** Forget it again, unless something was typed since. */
export function dropDraft(key: string, value: unknown) {
  if (kept.get(key) === value) kept.delete(key);
}

/**
 * A `useState` for a form, whose value outlives the component: leave the page with something
 * typed, come back, and it is still there (the owner's Q7). `key` names the form and what it is
 * about; give the component a React `key` if that can change while it is mounted.
 *
 * `saved(value)` forgets what is kept once `value` is stored (or given up), unless you typed
 * more since. It never changes what is on screen. `unsaved()` says whether something is kept.
 */
export function useDraft<T>(key: string, initial: T | (() => T)) {
  const [value, setValue] = useState<T>(() => {
    if (kept.has(key)) return kept.get(key) as T;
    return initial instanceof Function ? initial() : initial;
  });
  // Two changes in one event both count.
  const latest = useRef(value);
  const set = useCallback(
    (next: T | ((now: T) => T)) => {
      latest.current = next instanceof Function ? next(latest.current) : next;
      kept.set(key, latest.current);
      setValue(latest.current);
    },
    [key],
  );
  const saved = useCallback((what: T) => dropDraft(key, what), [key]);
  const unsaved = useCallback(() => kept.has(key), [key]);
  return { value, set, saved, unsaved };
}
