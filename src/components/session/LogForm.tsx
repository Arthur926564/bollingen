import { useRef, useState } from "react";
import { LinkButton } from "../LinkButton";
import type { EndedSession } from "../../bindings/EndedSession";
import type { SessionLog } from "../../bindings/SessionLog";
import { useDraft } from "../../lib/drafts";
import { keyLabel } from "../../lib/platform";
import { formatMinutes } from "../../lib/session";
import { useSubmitKey } from "../../lib/shortcuts";
import { useRun } from "../../lib/useRun";
import { ErrorNote } from "../Page";
import { NumberField } from "../NumberField";

const QUALITY = ["Scattered", "Shallow", "Steady", "Focused", "Absorbed"] as const;

export function LogForm({
  ended,
  onLog,
}: {
  ended: EndedSession;
  onLog: (entry: SessionLog) => Promise<unknown>;
}) {
  const { session } = ended;
  const measured = Math.floor((session.focusedMs ?? 0) / 60_000);
  // Untouched, the next step follows the pause note, which can arrive a moment after the end.
  const typed = useDraft<Partial<SessionLog>>(`log:${session.id}`, {});
  const entry: SessionLog & { nextStep: string } = {
    minutes: Math.min(measured, ended.maxMinutes),
    quality: 3,
    accomplished: "",
    distractionNotes: "",
    nextStep: ended.pauseNote ?? "",
    ...typed.value,
  };
  const [opened, setOpened] = useState(false);
  const askNextStep = opened || ended.asksNextStep || typed.value.nextStep !== undefined;
  const { error, run } = useRun();
  const form = useRef<HTMLFormElement>(null);
  useSubmitKey(() => form.current?.requestSubmit());
  const set = (patch: Partial<SessionLog>) => typed.set((e) => ({ ...e, ...patch }));

  return (
    <form
      ref={form}
      aria-label="Log the session"
      className="grid gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        void run(onLog(entry).then(() => typed.saved(typed.value)));
      }}
    >
      <div>
        <h2>{session.status === "abandoned" ? "Session ended early" : "Session ended"}</h2>
        <p className="words mt-1 text-xl">{session.intention}</p>
        <p className="text-muted mt-1">
          The timer measured {formatMinutes(measured)} of focus
          {ended.distractionCount > 0 &&
            `, with ${ended.distractionCount} urge${ended.distractionCount === 1 ? "" : "s"} resisted`}
          .
        </p>
      </div>
      <label className="grid max-w-xs gap-1.5">
        Deep minutes to count
        <NumberField
          name="minutes"
          min={0}
          max={ended.maxMinutes}
          value={entry.minutes}
          onChange={(n) => set({ minutes: n })}
        />
        {entry.minutes !== measured && (
          <span className="text-muted text-sm" data-testid="counted-hint">
            Timer: {formatMinutes(measured)}. You're counting {formatMinutes(entry.minutes)}.
          </span>
        )}
      </label>
      <fieldset>
        <legend className="mb-1.5">How focused did it feel?</legend>
        <div className="flex flex-wrap gap-2">
          {QUALITY.map((label, i) => (
            <button
              key={label}
              type="button"
              aria-pressed={entry.quality === i + 1}
              className="btn aria-pressed:border-deep aria-pressed:bg-wash"
              onClick={() => set({ quality: i + 1 })}
            >
              <span className="text-muted">{i + 1}</span> {label}
            </button>
          ))}
        </div>
      </fieldset>
      <label className="grid gap-1.5">
        What got done
        <textarea
          name="accomplished"
          rows={3}
          className="field"
          value={entry.accomplished}
          onChange={(e) => set({ accomplished: e.target.value })}
        />
      </label>
      <label className="grid gap-1.5">
        {session.status === "abandoned" ? "What got in the way? (optional)" : "Urges you noticed"}
        <textarea
          name="distractionNotes"
          rows={2}
          className="field"
          placeholder="Checked chat twice when the proof got hard"
          value={entry.distractionNotes}
          onChange={(e) => set({ distractionNotes: e.target.value })}
        />
      </label>
      {askNextStep ? (
        <label className="grid gap-1.5">
          Where you stopped, what's next (optional)
          <textarea
            name="nextStep"
            rows={2}
            maxLength={280}
            className="field"
            placeholder="Halfway through the proof of lemma 4; next, the base case."
            value={entry.nextStep}
            onChange={(e) => set({ nextStep: e.target.value })}
          />
        </label>
      ) : (
        <LinkButton className="justify-self-start" onClick={() => setOpened(true)}>
          Add a next step
        </LinkButton>
      )}
      <ErrorNote message={error} />
      <div>
        <button type="submit" className="btn btn-primary">
          Save log <kbd>{keyLabel("Ctrl")}</kbd> <kbd>Enter</kbd>
        </button>
      </div>
    </form>
  );
}
