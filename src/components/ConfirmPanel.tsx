import { useEffect, useId, useRef, type ReactNode } from "react";

/**
 * A question asked in the page before something that matters. It takes the focus itself, never its
 * main button, so Enter can't confirm by accident; Esc cancels. Closed, it gives the focus back to
 * where you were, or to the section's title if that is gone. Give it a `key` when it can ask about
 * another thing without closing.
 */
export function ConfirmPanel({
  label,
  confirm,
  onConfirm,
  onCancel,
  testId,
  children,
}: {
  label: string;
  /** The main button's words; without it there is only Cancel. */
  confirm?: string;
  onConfirm: () => void;
  onCancel: () => void;
  testId?: string;
  children: ReactNode;
}) {
  const text = useId();
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const opener = document.activeElement;
    const title = panel.current?.closest("section")?.getAttribute("aria-labelledby");
    panel.current?.focus();
    return () => {
      // A click leaves no focus behind (`keepFocusOffClickedButtons`): then there is none to give
      // back. Nor when you have moved on to something else.
      if (!(opener instanceof HTMLElement) || opener === document.body) return;
      if (document.activeElement !== document.body) return;
      const heading = title ? document.getElementById(title) : null;
      if (!opener.isConnected && heading) heading.tabIndex = -1;
      (opener.isConnected ? opener : heading)?.focus();
    };
  }, []);

  return (
    <div
      ref={panel}
      tabIndex={-1}
      role="alertdialog"
      aria-label={label}
      aria-describedby={text}
      data-testid={testId}
      className="border-rule grid gap-3 rounded-md border p-4"
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        onCancel();
      }}
    >
      <div id={text} className="grid gap-3">
        {children}
      </div>
      <div className="flex gap-2">
        {confirm && (
          <button type="button" className="btn btn-primary" onClick={onConfirm}>
            {confirm}
          </button>
        )}
        <button type="button" className="btn" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
