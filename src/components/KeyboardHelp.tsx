import { useLayoutEffect, useRef } from "react";
import { keyLabel } from "../lib/platform";
import { shortcutRows, useHelpShortcuts, type Scope } from "../lib/shortcuts";

const GROUPS: [string, Scope[]][] = [
  ["Everywhere", ["everywhere", "form"]],
  ["During a session", ["session"]],
  ["Ending a session (after E)", ["ending"]],
  ["Plan", ["plan", "undo"]],
];

/** Every shortcut, in a modal dialog: the page behind it is inert until it closes. */
export function KeyboardHelp({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  // Closed before it leaves the page, so the browser gives the focus back.
  useLayoutEffect(() => {
    const el = dialog.current;
    if (el && !el.open) el.showModal();
    return () => el?.close();
  }, []);
  useHelpShortcuts({ close: onClose });
  return (
    <dialog
      ref={dialog}
      aria-labelledby="help-heading"
      className="help-dialog bg-sheet text-ink border-rule m-auto max-h-[85vh] w-[36rem] overflow-y-auto rounded-lg border p-6 shadow-lg"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      // The dialog fills its box, so a click on the element itself is on the backdrop or its edge.
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="mb-4 flex items-baseline justify-between">
        <h2 id="help-heading" className="text-lg">
          Keyboard shortcuts
        </h2>
        <button type="button" className="btn px-2.5 py-1 text-sm" onClick={onClose}>
          Close <kbd>Esc</kbd>
        </button>
      </div>
      <div className="grid gap-5">
        {GROUPS.map(([title, scopes]) => (
          <section key={title}>
            <h3 className="text-muted mb-1.5 text-sm">{title}</h3>
            <dl className="grid grid-cols-[8rem_1fr] gap-x-4 gap-y-1">
              {scopes.flatMap(shortcutRows).map((s) => (
                <div key={s.show + s.label} className="contents">
                  <dt>
                    <kbd>{keyLabel(s.show)}</kbd>
                  </dt>
                  <dd>{s.label}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
        <p className="text-muted text-sm">
          Global shortcuts (start, log an urge, open the app) are set in Settings.
        </p>
      </div>
    </dialog>
  );
}
