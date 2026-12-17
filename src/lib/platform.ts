// Which system the app runs on (D35). The shell sets it in every window before the page
// loads, so the first paint already shows the right keys and wording.

export type Platform = "linux" | "macos" | "windows";

declare global {
  interface Window {
    __BOLLINGEN_PLATFORM__?: string;
  }
}

/** Anything unknown counts as Linux, where the app was made. */
export function toPlatform(value: unknown): Platform {
  return value === "macos" || value === "windows" ? value : "linux";
}

export const PLATFORM: Platform = toPlatform(
  typeof window === "undefined" ? undefined : window.__BOLLINGEN_PLATFORM__,
);

// The app's Ctrl shortcuts also answer to ⌘, and Backspace deletes like Delete.
const MAC_KEYS: Record<string, string> = { Ctrl: "⌘", Alt: "⌥", Shift: "⇧", Del: "⌫" };

/**
 * Keys as this system's keyboards print them: "Ctrl Enter" is "⌘ Enter" and "Alt+1" is "⌥1"
 * on a Mac (Macs write a combination without the plus).
 */
export function keyLabel(keys: string, platform: Platform = PLATFORM): string {
  if (platform !== "macos") return keys;
  return keys
    .split(" ")
    .map((group) =>
      group
        // Only a "+" between two keys joins them: "Alt+1", not a "+" key on its own.
        .split(/(?<=.)\+(?=.)/)
        .map((k) => MAC_KEYS[k] ?? k)
        .join(""),
    )
    .join(" ");
}
