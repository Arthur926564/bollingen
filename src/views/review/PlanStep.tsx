import { useState } from "react";
import type { ReviewData } from "../../bindings/ReviewData";
import { LinkButton } from "../../components/LinkButton";
import { NumberField } from "../../components/NumberField";
import { ErrorNote } from "../../components/Page";
import { UndoNote, useUndo } from "../../components/UndoNote";
import { api } from "../../lib/api";
import { shortDate } from "../../lib/dates";
import { formatMinutes } from "../../lib/session";
import { clockLabel, parseClock } from "../../lib/timeline";
import { useRun } from "../../lib/useRun";

export function PlanStep({ data, onSeeWeek }: { data: ReviewData; onSeeWeek: () => void }) {
  const { error, run } = useRun();
  const undo = useUndo<{ date: string; id: string; title: string }>();
  const remove = (date: string, { id, title }: { id: string; title: string }) =>
    run(api.removeBlock(date, id).then(() => undo.offer({ date, id, title })));
  const total = data.nextWeek.reduce(
    (sum, d) => sum + d.deepBlocks.reduce((s, b) => s + b.endMin - b.startMin, 0),
    0,
  );
  return (
    <div className="grid gap-4">
      <p>
        Deep blocks planned for the week of {shortDate(data.nextWeekStart)}:{" "}
        <strong data-testid="planned-total">{formatMinutes(total)}</strong>
        {" · "}
        <LinkButton onClick={onSeeWeek}>See the week</LinkButton>
      </p>
      <ul className="divide-rule border-rule divide-y border-y">
        {data.nextWeek.map((day) => (
          <li key={day.date} className="grid grid-cols-[7rem_1fr] gap-4 py-3">
            <span className="text-muted pt-1">{shortDate(day.date)}</span>
            <div className="grid gap-2">
              {[
                ...day.commitments.map((b) => ({ ...b, fixed: true })),
                ...day.deepBlocks.map((b) => ({ ...b, fixed: false })),
              ]
                .sort((a, b) => a.startMin - b.startMin)
                .map((b) =>
                  b.fixed ? (
                    // Fixed time, shown so the deep blocks can be placed around it.
                    <div key={b.id} className="text-muted flex items-center gap-3">
                      <span
                        className="kind-commitment inline-block size-2 rounded-full"
                        aria-hidden
                      />
                      <span data-testid="review-commitment">
                        {clockLabel(b.startMin)}–{clockLabel(b.endMin)} {b.title || "Commitment"}
                      </span>
                    </div>
                  ) : (
                    <div key={b.id} className="flex items-center gap-3">
                      <span className="bg-deep inline-block size-2 rounded-full" aria-hidden />
                      <span>
                        {clockLabel(b.startMin)}–{clockLabel(b.endMin)} {b.title}
                      </span>
                      <LinkButton onClick={() => remove(day.date, b)}>Delete</LinkButton>
                    </div>
                  ),
                )}
              <AddDeepBlock date={day.date} />
            </div>
          </li>
        ))}
      </ul>
      <ErrorNote message={error} />
      <UndoNote
        title={undo.deleted?.title}
        onUndo={() => {
          if (undo.deleted) void run(api.restoreBlock(undo.deleted.date, undo.deleted.id));
          undo.forget();
        }}
      />
    </div>
  );
}

function AddDeepBlock({ date }: { date: string }) {
  const [start, setStart] = useState("09:00");
  const [minutes, setMinutes] = useState(90);
  const [title, setTitle] = useState("");
  const { error, setError, run } = useRun();
  return (
    <form
      className="flex flex-wrap items-center gap-2 text-sm"
      aria-label={`Add a deep block on ${shortDate(date)}`}
      onSubmit={(e) => {
        e.preventDefault();
        const from = parseClock(start, { start: 0, end: 1680 });
        if (from === undefined) return setError("Use a time like 09:00.");
        void run(
          api
            .addBlock(date, { kind: "deep", title, startMin: from, endMin: from + minutes })
            .then(() => setTitle("")),
        );
      }}
    >
      <input
        aria-label="Start"
        className="field w-20 py-1"
        value={start}
        onChange={(e) => setStart(e.target.value)}
      />
      <NumberField
        aria-label="Minutes"
        min={15}
        step={5}
        className="field w-20 py-1"
        value={minutes}
        onChange={setMinutes}
      />
      <span className="text-muted">min</span>
      <input
        aria-label="Focus"
        className="field w-56 py-1"
        placeholder="What it's for"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
      <button type="submit" className="btn px-2.5 py-1">
        Add
      </button>
      {error && <span className="text-alert">{error}</span>}
    </form>
  );
}
