import { useEffect, useRef } from "react";
import { VIEWS, forFocusedControl, isTyping, viewForKey, type ViewId } from "./nav";

/**
 * Every keyboard shortcut, once: the pages bind them from here (`useShortcuts`) and the
 * keyboard help and the planner's panel list them from here, so neither can miss one.
 */
interface Key {
  /** `KeyboardEvent.key`, in lower case. */
  key: string;
  /** Must be held. Not said: Shift is ignored; Alt must be up, except for a symbol, which
   * some layouts type with it. */
  shift?: true;
  alt?: true;
  /** Ctrl, or ⌘ on a Mac. Not said: must be up. */
  ctrl?: true;
}

interface Shortcut {
  /** The keys as shown (`keyLabel` words them for the platform). */
  show: string;
  label: string;
  /** Empty for keys matched elsewhere; the comment says where. */
  keys: Key[];
  /** Shorter words for the planner's panel, which lists only the shortcuts that have them. */
  panel?: string;
  /** Held down, it goes on: it moves something. The others count once, however long the press. */
  repeats?: true;
}

const k = (key: string, held: Omit<Key, "key"> = {}): Key => ({ key, ...held });

/** Within a scope the first match wins, so Shift ↑ comes before ↑. */
export const SHORTCUTS = {
  everywhere: {
    // `viewForKey`, which knows the views.
    view: { show: `1–${VIEWS.length}`, label: "Switch screen", keys: [] },
    viewTyping: {
      show: `Alt 1–${VIEWS.length}`,
      label: "Switch screen, even while typing",
      keys: [],
    },
    leave: { show: "Esc", label: "Leave a text field", keys: [k("escape")] },
    help: { show: "?", label: "Show this list", keys: [k("?")] },
  },
  // In the help itself, the one place a dialog is open (`openDialog`).
  help: {
    close: { show: "Esc", label: "Close this list", keys: [k("escape"), k("?")] },
  },
  form: {
    submit: {
      show: "Ctrl Enter",
      label: "Start, log or add a session, complete the shutdown, or next review step",
      keys: [k("enter", { ctrl: true })],
    },
  },
  session: {
    toggle: { show: "Space", label: "Pause or resume", keys: [k(" ")] },
    note: { show: "N", label: "Note where you stopped (while paused)", keys: [k("n")] },
    urge: { show: "D", label: "Log an urge you resisted", keys: [k("d")] },
    end: { show: "E", label: "End the session", keys: [k("e")] },
    mini: { show: "M", label: "Show or hide the mini window", keys: [k("m")] },
  },
  ending: {
    log: { show: "Enter", label: "End it and log it", keys: [k("enter")] },
    abandon: { show: "A", label: "End it early", keys: [k("a")] },
    keepGoing: { show: "Esc", label: "Keep going", keys: [k("escape")] },
  },
  plan: {
    add: { show: "N", label: "New block", panel: "New block", keys: [k("n")] },
    moveLater: {
      show: "Shift ↑↓",
      label: "Move 15 min",
      panel: "Move 15 min",
      keys: [k("arrowdown", { shift: true })],
      repeats: true,
    },
    moveEarlier: {
      sameRowAs: "moveLater",
      keys: [k("arrowup", { shift: true })],
      repeats: true,
    },
    longer: {
      show: "Alt ↑↓",
      label: "Resize 15 min",
      panel: "Resize 15 min",
      keys: [k("arrowdown", { alt: true })],
      repeats: true,
    },
    shorter: { sameRowAs: "longer", keys: [k("arrowup", { alt: true })], repeats: true },
    next: {
      show: "J K",
      label: "Next, previous block",
      panel: "Next, previous",
      keys: [k("j"), k("arrowdown")],
      repeats: true,
    },
    previous: { sameRowAs: "next", keys: [k("k"), k("arrowup")], repeats: true },
    rename: { show: "Enter", label: "Rename the block", panel: "Rename", keys: [k("enter")] },
    kind: { show: "T", label: "Change kind", panel: "Change kind", keys: [k("t")] },
    remove: {
      show: "Del",
      label: "Delete the block",
      panel: "Delete",
      keys: [k("delete"), k("backspace")],
    },
    start: {
      show: "S",
      label: "Start a session from a deep block",
      panel: "Start session",
      keys: [k("s")],
    },
    replan: { show: "R", label: "Re-plan from now", panel: "Re-plan from now", keys: [k("r")] },
    previousDay: {
      show: "[ ] .",
      label: "Previous, next day, today",
      panel: "Previous, next day, today",
      keys: [k("[")],
      repeats: true,
    },
    nextDay: { sameRowAs: "previousDay", keys: [k("]")], repeats: true },
    today: { sameRowAs: "previousDay", keys: [k(".")] },
    week: { show: "W", label: "See the whole week", panel: "The whole week", keys: [k("w")] },
    deselect: { show: "Esc", label: "Back to the day's summary", keys: [k("escape")] },
  },
  week: {
    day: { show: "W", label: "Back to the day", keys: [k("w")] },
    previousWeek: {
      show: "[ ] .",
      label: "Previous, next, this week",
      keys: [k("[")],
      repeats: true,
    },
    nextWeek: { sameRowAs: "previousWeek", keys: [k("]")], repeats: true },
    thisWeek: { sameRowAs: "previousWeek", keys: [k(".")] },
  },
  undo: {
    undo: {
      show: "Ctrl Z",
      label: "Undo a delete, while its note shows",
      keys: [k("z", { ctrl: true })],
    },
  },
} as const satisfies Record<
  string,
  Record<string, Shortcut | ({ sameRowAs: string } & Pick<Shortcut, "keys" | "repeats">)>
>;

export type Scope = keyof typeof SHORTCUTS;
export type ShortcutId<S extends Scope> = keyof (typeof SHORTCUTS)[S] & string;

type Entry = { keys: readonly Key[] } & Partial<Shortcut>;
const entries = (scope: Scope) => Object.entries(SHORTCUTS[scope]) as [string, Entry][];

/** The scope's rows for a list on screen. */
export function shortcutRows(scope: Scope): Pick<Shortcut, "show" | "label" | "panel">[] {
  return entries(scope).flatMap(([, s]) =>
    s.show && s.label ? [{ show: s.show, label: s.label, panel: s.panel }] : [],
  );
}

type KeyPress = Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">;

function matches(want: Key, e: KeyPress): boolean {
  if (e.key.toLowerCase() !== want.key) return false;
  if ((want.ctrl ?? false) !== (e.ctrlKey || e.metaKey)) return false;
  if (want.shift && !e.shiftKey) return false;
  const symbol = want.key.length === 1 && !/[a-z ]/.test(want.key);
  return want.alt ? e.altKey : symbol || !e.altKey;
}

/** Which of the scope's shortcuts a key press is, if any. */
export function shortcutFor<S extends Scope>(scope: S, e: KeyPress): ShortcutId<S> | undefined {
  const hit = entries(scope).find(([, s]) => s.keys.some((want) => matches(want, e)));
  return hit?.[0] as ShortcutId<S> | undefined;
}

/** Whether a press is one too many: the key is held down, and its shortcut counts once. */
export function heldTooLong<S extends Scope>(
  scope: S,
  id: ShortcutId<S>,
  e: Pick<KeyboardEvent, "repeat">,
): boolean {
  return e.repeat && !(SHORTCUTS[scope] as Record<string, Entry>)[id]?.repeats;
}

/** Forms open over the page's own, and when the last one closed (`useSubmitKey`). */
let corrections = 0;
let closedAt = -Infinity;
/** A second press this soon was meant for the form that the first one closed. */
const SECOND_PRESS_MS = 500;

/** Ctrl Enter anywhere on the page, fields included. In a form it submits that form, which checks
 * its fields first; elsewhere it runs `otherwise`. While a `correction` is open it is meant: with
 * the start form above it, the key must not start a session, nor just after, pressed twice. Held
 * down, it counts once. */
export function useSubmitKey(otherwise: () => unknown, correction = false) {
  useEffect(() => {
    if (!correction) return;
    corrections++;
    return () => {
      corrections--;
      closedAt = performance.now();
    };
  }, [correction]);
  useKeyDown((e) => {
    if (!shortcutFor("form", e)) return;
    const form = e.target instanceof Element ? e.target.closest("form") : null;
    const another = corrections > 0 || performance.now() - closedAt < SECOND_PRESS_MS;
    if (!form && !correction && another) return;
    e.preventDefault();
    if (e.repeat) return;
    if (form) form.requestSubmit();
    else otherwise();
  });
}

/** What each shortcut of a scope does; `false` when it doesn't apply now, so the key keeps
 * its usual effect. Every id is required, so a listed key always does something. */
export type Handlers<S extends Scope> = Record<ShortcutId<S>, () => unknown>;

/** Listen to a scope's shortcuts while the component is mounted. Keys typed in a field and
 * Enter or Space on a focused control are left alone. Bound once; always the latest handlers. */
export function useShortcuts<S extends Scope>(scope: S, handlers: Handlers<S>) {
  useKeyDown((e) => {
    if (isTyping(e.target) || forFocusedControl(e)) return;
    const id = shortcutFor(scope, e);
    if (id && (heldTooLong(scope, id, e) || handlers[id]() !== false)) e.preventDefault();
  });
}

/** The keys that work on every screen: Esc leaves a field, `?` shows the help, digits
 * switch screens. */
export function useAppShortcuts(does: { showHelp: () => void; goTo: (view: ViewId) => void }) {
  useKeyDown((e) => {
    const id = shortcutFor("everywhere", e);
    // Leaving a field makes the single-key shortcuts work again.
    if (id === "leave" && isTyping(e.target)) return (e.target as HTMLElement).blur();
    const view = viewForKey(e);
    if (id === "help" && !isTyping(e.target)) does.showHelp();
    else if (view) does.goTo(view);
    else return;
    e.preventDefault();
  });
}

/** The help's own keys; every other shortcut waits until it closes. */
export function useHelpShortcuts(handlers: Handlers<"help">) {
  useKeyDown((e) => {
    const id = shortcutFor("help", e);
    if (!id) return;
    // Else `?` held down would open and close it by turns.
    if (!heldTooLong("help", id, e)) handlers[id]();
    e.preventDefault();
  }, true);
}

const dialogOpen = () => document.querySelector("dialog[open]") !== null;

/** Behind an open dialog the page is inert, but the window still hears its keys: only a
 * listener `inDialog` gets them. */
function useKeyDown(handler: (e: KeyboardEvent) => void, inDialog = false) {
  const latest = useRef(handler);
  useEffect(() => {
    latest.current = handler;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (dialogOpen() === inDialog && !e.defaultPrevented) latest.current(e);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [inDialog]);
}
