import { useState } from "react";
import type { EndedSession } from "../../bindings/EndedSession";
import type { SessionLog } from "../../bindings/SessionLog";
import { formatMinutes } from "../../lib/session";
import { ErrorNote } from "../Page";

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
  const [entry, setEntry] = useState<SessionLog>({
    minutes: Math.min(measured, ended.maxMinutes),
    quality: 3,
    accomplished: "",
    distractionNotes: "",
  });
  // Untouched, the next step follows the pause note, which can arrive a moment after the end.
  const [nextStep, setNextStep] = useState<string | null>(null);
  const shownNextStep = nextStep ?? ended.pauseNote ?? "";
  const [opened, setOpened] = useState(false);
  const askNextStep = opened || ended.asksNextStep;
  const [error, setError] = useState<string>();
  const set = (patch: Partial<SessionLog>) => setEntry((e) => ({ ...e, ...patch }));

  return (
    <form
      aria-label="Log the session"
      className="grid gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        onLog({ ...entry, nextStep: shownNextStep }).catch((err: unknown) =>
          setError(String((err as Error).message ?? err)),
        );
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
        <input
          name="minutes"
          type="number"
          min={0}
          max={ended.maxMinutes}
          className="field"
          value={entry.minutes}
          onChange={(e) => set({ minutes: Number(e.target.value) })}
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
        {session.status === "abandoned"
          ? "What got in the way? (optional)"
          : "Distractions you noticed"}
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
            value={shownNextStep}
            onChange={(e) => setNextStep(e.target.value)}
          />
        </label>
      ) : (
        <button
          type="button"
          className="text-muted cursor-pointer justify-self-start text-sm underline-offset-2 hover:underline"
          onClick={() => setOpened(true)}
        >
          Add a next step
        </button>
      )}
      <ErrorNote message={error} />
      <div>
        <button type="submit" className="btn btn-primary">
          Save log
        </button>
      </div>
    </form>
  );
}
