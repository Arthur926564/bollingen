import { useEffect, useRef, useState } from "react";
import type { NewSession } from "../../bindings/NewSession";
import type { ContextLine } from "../../lib/focus";
import { SESSION_PRESETS } from "../../lib/session";
import { ErrorNote } from "../Page";
import { keyLabel } from "../../lib/platform";
import { NumberField } from "../NumberField";

export function StartForm({
  defaultMinutes,
  initial,
  focusSignal,
  context = [],
  onStart,
}: {
  defaultMinutes: number;
  initial?: Partial<NewSession>;
  /** Changes when the tray or a shortcut asks to start: focus the intention field. */
  focusSignal: number;
  /** Quiet facts from your record, shown above the form. */
  context?: ContextLine[];
  onStart: (session: NewSession) => Promise<unknown>;
}) {
  const [draft, setDraft] = useState<NewSession>({
    intention: "",
    location: "",
    rules: "",
    plannedMinutes: defaultMinutes,
    ...initial,
  });
  const [error, setError] = useState<string>();
  // Keys the minutes field: a preset redraws it even when the minutes don't change (the
  // field was cleared, and the preset already chosen).
  const [presetClicks, setPresetClicks] = useState(0);
  const intention = useRef<HTMLTextAreaElement>(null);
  const set = (patch: Partial<NewSession>) => setDraft((d) => ({ ...d, ...patch }));

  useEffect(() => intention.current?.focus(), [focusSignal]);

  const submit = () => {
    setError(undefined);
    onStart(draft).catch((e: unknown) => setError(String((e as Error).message ?? e)));
  };

  return (
    <form
      aria-label="Start a deep session"
      className="grid gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          // Through the form, so its fields are checked first (a minutes field over 720).
          e.currentTarget.requestSubmit();
        }
      }}
    >
      {context.length > 0 && (
        <ul className="text-muted grid gap-1 text-sm" data-testid="focus-context">
          {context.map((line) => (
            <li key={line.key} data-testid={`context-${line.key}`}>
              {line.text}
              {line.fill && (
                <button
                  type="button"
                  className="text-deep ml-2 cursor-pointer underline-offset-2 hover:underline"
                  onClick={() => {
                    set(line.fill ?? {});
                    intention.current?.focus();
                  }}
                >
                  Continue this
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <label className="grid gap-1.5">
        <span className="font-medium">What will you produce?</span>
        <textarea
          ref={intention}
          name="intention"
          rows={2}
          className="field words text-xl"
          placeholder="A finished draft of the methods section"
          value={draft.intention}
          onChange={(e) => set({ intention: e.target.value })}
        />
      </label>
      <div className="grid grid-cols-2 gap-5">
        <label className="grid gap-1.5">
          Where
          <input
            name="location"
            className="field"
            placeholder="Desk, headphones on"
            value={draft.location}
            onChange={(e) => set({ location: e.target.value })}
          />
        </label>
        <label className="grid gap-1.5">
          Rules
          <input
            name="rules"
            className="field"
            placeholder="No email, phone in the other room"
            value={draft.rules}
            onChange={(e) => set({ rules: e.target.value })}
          />
        </label>
      </div>
      <fieldset className="grid gap-1.5">
        <legend className="mb-1.5">Length</legend>
        <div className="flex flex-wrap items-center gap-2">
          {SESSION_PRESETS.map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={draft.plannedMinutes === m}
              className="btn aria-pressed:border-deep aria-pressed:bg-wash"
              onClick={() => {
                set({ plannedMinutes: m });
                setPresetClicks((n) => n + 1);
              }}
            >
              {m} min
            </button>
          ))}
          <label className="text-muted ml-2 flex items-center gap-2">
            <NumberField
              key={presetClicks}
              name="plannedMinutes"
              min={1}
              max={720}
              className="field w-20"
              value={draft.plannedMinutes}
              onChange={(n) => set({ plannedMinutes: n })}
            />
            minutes
          </label>
        </div>
      </fieldset>
      <ErrorNote message={error} />
      <div className="flex items-center gap-3">
        <button type="submit" className="btn btn-primary">
          Start session
        </button>
        <span className="text-muted text-sm">
          <kbd>{keyLabel("Ctrl")}</kbd> <kbd>Enter</kbd>
        </span>
      </div>
    </form>
  );
}
