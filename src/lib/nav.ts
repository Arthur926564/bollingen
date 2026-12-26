export const VIEWS = [
  { id: "focus", label: "Focus" },
  { id: "plan", label: "Plan" },
  { id: "scoreboard", label: "Scoreboard" },
  { id: "shutdown", label: "Shutdown" },
  { id: "review", label: "Weekly review" },
  { id: "blocking", label: "Blocking" },
  { id: "settings", label: "Settings" },
] as const;

export type ViewId = (typeof VIEWS)[number]["id"];

interface KeyLike {
  key: string;
  code?: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  target: EventTarget | null;
}

export function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
  );
}

/** Leave the field being typed in, if any: one that saves when left (a block's title) then saves
 * before its page goes. */
export function leaveField() {
  if (isTyping(document.activeElement)) (document.activeElement as HTMLElement).blur();
}

/** Put the focus on a heading, when the button that had it is gone. Not on a field: the page's
 * shortcuts, such as undo, work from here. */
export function focusHeading(id: string) {
  const heading = document.getElementById(id);
  if (!heading) return;
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
}

/** Digits switch views when not typing; Alt+digit switches from anywhere. */
export function viewForKey(event: KeyLike): ViewId | undefined {
  if (event.ctrlKey || event.metaKey) return undefined;
  if (!event.altKey && isTyping(event.target)) return undefined;
  // With Alt held, `key` may be a layout-specific symbol; `code` is stable.
  const digit = /^Digit([1-9])$/.exec(event.code ?? "")?.[1] ?? /^[1-9]$/.exec(event.key)?.[0];
  if (!digit) return undefined;
  return VIEWS[Number(digit) - 1]?.id;
}

/** A control that keeps keyboard focus (a button, link, checkbox…). */
function isControl(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    target.closest("button, a[href], summary, [role=button], [role=checkbox], [role=tab]") !== null
  );
}

/** Enter or Space on a focused control: it belongs to that control (the browser activates
 * it), not to the page's shortcuts. A mouse click leaves no focus on a button
 * (`keepFocusOffClickedButtons`), so a focused control was reached with the keyboard (plan 2.6). */
export function forFocusedControl(event: Pick<KeyLike, "key" | "target">): boolean {
  return (event.key === "Enter" || event.key === " ") && isControl(event.target);
}

/** A mouse press on a button clicks it without taking the focus, so Space and Enter keep
 * going to the page's shortcuts afterwards (click "Urge resisted", then Space still pauses).
 * A text field you were typing in is left first, so it saves. Keyboard focus (Tab) is
 * untouched. Returns the uninstaller. */
export function keepFocusOffClickedButtons(doc: Document): () => void {
  const onDown = (e: MouseEvent) => {
    if (e.target instanceof Element && e.target.closest("button:not(:disabled)")) {
      // A field that saves when you leave it (a block's title or time) still saves: leave it
      // first, as the default would have.
      const active = doc.activeElement;
      if (isTyping(active)) (active as HTMLElement).blur();
      e.preventDefault();
    }
  };
  doc.addEventListener("mousedown", onDown, true);
  return () => doc.removeEventListener("mousedown", onDown, true);
}
