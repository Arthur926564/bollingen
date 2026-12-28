import { keyLabel } from "../lib/platform";
import { shortcutRows, useHelpShortcuts, type Scope } from "../lib/shortcuts";
import { Dialog } from "./Dialog";

const GROUPS: [string, Scope[]][] = [
  ["Everywhere", ["everywhere", "form", "undo"]],
  ["During a session", ["session"]],
  ["Ending a session (after E)", ["ending"]],
  ["Plan", ["plan"]],
  ["Plan, the whole week", ["week"]],
];

/** Every shortcut. */
export function KeyboardHelp({ onClose }: { onClose: () => void }) {
  useHelpShortcuts({ close: onClose });
  return (
    <Dialog title="Keyboard shortcuts" onClose={onClose}>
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
    </Dialog>
  );
}
