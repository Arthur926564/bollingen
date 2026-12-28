import { useEffect, useRef, useState } from "react";
import type { SessionByHand } from "../../bindings/SessionByHand";
import { addDays, shortDate } from "../../lib/dates";
import { useDraft } from "../../lib/drafts";
import { focusHeading } from "../../lib/nav";
import { keyLabel } from "../../lib/platform";
import { useSubmitKey } from "../../lib/shortcuts";
import { parseClock } from "../../lib/timeline";
import { useRun } from "../../lib/useRun";
import { Checkbox } from "../Checkbox";
import { NumberField } from "../NumberField";
import { ErrorNote } from "../Page";
import { QUALITY_AT_FIRST, QualityField } from "./QualityField";

const TITLE = "by-hand-heading";
const WARNING = "by-hand-warning";
const NIGHT = "by-hand-night";

interface Typed {
  intention: string;
  date: string;
  startedAt: string;
  /** Empty at first, as the time is: an hour suggested would be an hour invented. */
  minutes: number | undefined;
  quality: number;
  accomplished: string;
  noTimerReason: string;
}

/** A session you forgot to time (D62). It asks for more than a log does, on purpose. */
export function ByHandForm({
  today,
  dayStartHour,
  onAdd,
  onCancel,
}: {
  today: string;
  dayStartHour: number;
  onAdd: (session: SessionByHand) => Promise<unknown>;
  onCancel: () => void;
}) {
  // The date, not "today": left open overnight, it is still about the same day.
  const typed = useDraft<Typed>("by-hand", {
    intention: "",
    date: today,
    startedAt: "",
    minutes: undefined,
    quality: QUALITY_AT_FIRST,
    accomplished: "",
    noTimerReason: "",
  });
  const { intention, date, startedAt, minutes, quality, accomplished, noTimerReason } = typed.value;
  const set = (patch: Partial<Typed>) => typed.set((t) => ({ ...t, ...patch }));
  // Not kept with the rest: a promise is made each time.
  const [promised, setPromised] = useState(false);
  const { error, setError, run } = useRun();
  const form = useRef<HTMLFormElement>(null);
  useSubmitKey(() => form.current?.requestSubmit(), true);
  useEffect(() => {
    focusHeading(TITLE);
    form.current?.scrollIntoView({ block: "start" });
  }, []);
  // The form is long: what it says at its end could be out of sight.
  useEffect(() => {
    if (error) form.current?.scrollIntoView({ block: "end" });
  }, [error]);
  const startMin = parseClock(startedAt, { start: 0, end: 1439 });
  const night = startMin !== undefined && startMin < dayStartHour * 60;
  const start = useRef<HTMLInputElement>(null);
  useEffect(() => {
    start.current?.setCustomValidity(startMin === undefined ? "Use a time like 14:00." : "");
  }, [startMin]);

  return (
    <form
      ref={form}
      aria-labelledby={TITLE}
      className="border-rule mt-6 grid scroll-my-6 gap-5 border-t pt-6"
      onSubmit={(e) => {
        e.preventDefault();
        // A submit checked both.
        if (startMin === undefined || minutes === undefined) return;
        setError(undefined); // The same refusal again is scrolled to again.
        const log = { minutes, quality, accomplished, distractionNotes: "" };
        const session = { intention, date, startMin, noTimerReason, log };
        void run(onAdd(session).then(() => typed.saved(typed.value)));
      }}
    >
      <div>
        <h2 id={TITLE} aria-describedby={WARNING}>
          Add a session by hand
        </h2>
        <p id={WARNING} className="mt-1">
          Add only work you really did. An invented hour fools nobody but you, and a record you
          can't trust is no use. This session will always say it was added by hand.
        </p>
      </div>
      <label className="grid gap-1.5">
        What did you work on?
        <input
          name="byHandIntention"
          className="field words text-xl"
          required
          value={intention}
          onChange={(e) => set({ intention: e.target.value })}
        />
      </label>
      <fieldset>
        <legend className="mb-1.5">Day</legend>
        <div className="flex flex-wrap gap-2">
          {(["Today", "Yesterday"] as const).map((label, i) => {
            const day = addDays(today, -i);
            return (
              <button
                key={label}
                type="button"
                aria-pressed={date === day}
                className="btn aria-pressed:border-deep aria-pressed:bg-wash"
                onClick={() => set({ date: day })}
              >
                {label} <span className="text-muted">{shortDate(day)}</span>
              </button>
            );
          })}
        </div>
      </fieldset>
      <div className="grid grid-cols-2 gap-5">
        <label className="grid content-start gap-1.5">
          Started at
          <input
            ref={start}
            name="byHandStart"
            className="field"
            placeholder="14:00"
            autoComplete="off"
            required
            aria-describedby={night ? NIGHT : undefined}
            value={startedAt}
            onChange={(e) => set({ startedAt: e.target.value })}
          />
          {night && (
            // Hidden from the label around it, or it would join the field's name.
            <span id={NIGHT} aria-hidden className="text-muted text-sm">
              In the night after {shortDate(date)}.
            </span>
          )}
        </label>
        <label className="grid content-start gap-1.5">
          Deep minutes
          <NumberField
            name="byHandMinutes"
            min={1}
            max={720}
            value={minutes}
            onChange={(n) => set({ minutes: n })}
          />
        </label>
      </div>
      <QualityField value={quality} onChange={(q) => set({ quality: q })} />
      <label className="grid gap-1.5">
        What got done
        <textarea
          name="byHandAccomplished"
          rows={3}
          className="field"
          required
          value={accomplished}
          onChange={(e) => set({ accomplished: e.target.value })}
        />
      </label>
      <label className="grid gap-1.5">
        Why didn't the timer run?
        <input
          name="noTimerReason"
          className="field"
          placeholder="In the library, without my laptop"
          maxLength={280}
          required
          value={noTimerReason}
          onChange={(e) => set({ noTimerReason: e.target.value })}
        />
      </label>
      <label className="flex items-center gap-2">
        <Checkbox name="promised" required checked={promised} onChange={setPromised} />I really did
        this work.
      </label>
      <ErrorNote message={error} />
      <div className="flex items-center gap-2">
        <button type="submit" className="btn btn-primary">
          Add session <kbd>{keyLabel("Ctrl")}</kbd> <kbd>Enter</kbd>
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            typed.saved(typed.value);
            onCancel();
          }}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
