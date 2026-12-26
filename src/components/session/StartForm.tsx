import { useEffect, useRef, useState } from "react";
import { LinkButton } from "../LinkButton";
import type { NewSession } from "../../bindings/NewSession";
import { useDraft } from "../../lib/drafts";
import type { ContextLine } from "../../lib/focus";
import { SESSION_PRESETS } from "../../lib/session";
import { useSubmitKey } from "../../lib/shortcuts";
import { useRun } from "../../lib/useRun";
import { ErrorNote } from "../Page";
import { keyLabel } from "../../lib/platform";
import { NumberField } from "../NumberField";

/** The draft this form keeps: what you changed in it. */
export const START_DRAFT = "start";

export function StartForm({
  defaultMinutes,
  focusSignal,
  takeFocus = true,
  context = [],
  onStart,
}: {
  defaultMinutes: number;
  /** Changes when the tray or a shortcut asks to start: focus the intention field. */
  focusSignal: number;
  /** Whether the form takes the focus as it appears. */
  takeFocus?: boolean;
  /** Quiet facts from your record, shown above the form. */
  context?: ContextLine[];
  onStart: (session: NewSession) => Promise<unknown>;
}) {
  // Only what you changed is kept, so a new default length still reaches a kept draft.
  const typed = useDraft<Partial<NewSession>>(START_DRAFT, {});
  const draft: NewSession = {
    intention: "",
    location: "",
    rules: "",
    plannedMinutes: defaultMinutes,
    ...typed.value,
  };
  const { error, run } = useRun();
  // Keys the minutes field: a preset redraws it even when the minutes don't change (the
  // field was cleared, and the preset already chosen).
  const [presetClicks, setPresetClicks] = useState(0);
  const intention = useRef<HTMLTextAreaElement>(null);
  const form = useRef<HTMLFormElement>(null);
  useSubmitKey(() => form.current?.requestSubmit());
  const set = (patch: Partial<NewSession>) => typed.set((d) => ({ ...d, ...patch }));

  // What counts is how things were when the form appeared: it doesn't take the focus later.
  const [unasked] = useState(takeFocus ? undefined : focusSignal);
  useEffect(() => {
    if (focusSignal !== unasked) intention.current?.focus();
  }, [focusSignal, unasked]);

  const startNow = (fill: { intention: string }) => {
    // Not a submit, so ask for what a submit checks: a length out of range.
    if (!form.current?.reportValidity()) return;
    const used = !draft.intention.trim() || draft.intention === fill.intention;
    // Something else you had typed stays for later.
    void run(onStart({ ...draft, ...fill }).then(() => used && typed.saved(typed.value)));
  };

  return (
    <form
      ref={form}
      aria-label="Start a deep session"
      className="grid gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        void run(onStart(draft).then(() => typed.saved(typed.value)));
      }}
    >
      {context.length > 0 && (
        <ul className="text-muted grid gap-1 text-sm" data-testid="focus-context">
          {context.map((line) => (
            <li key={line.key} data-testid={`context-${line.key}`}>
              {line.text}
              {line.fill && (
                <>
                  <LinkButton
                    tone="deep"
                    className="ml-2"
                    title={`Start ${draft.plannedMinutes} min on this at once`}
                    onClick={() => line.fill && startNow(line.fill)}
                  >
                    Start now
                  </LinkButton>
                  <LinkButton
                    className="ml-3"
                    title="Fill the form with it, to change first"
                    onClick={() => {
                      set(line.fill ?? {});
                      intention.current?.focus();
                    }}
                  >
                    Continue this
                  </LinkButton>
                </>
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
          placeholder="A first draft of the introduction"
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
