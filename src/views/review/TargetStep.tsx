import type { ReviewData } from "../../bindings/ReviewData";
import { NumberField } from "../../components/NumberField";
import { shortDate } from "../../lib/dates";
import { formatMinutes } from "../../lib/session";
import type { Answers } from "./answers";

export function TargetStep({
  data,
  hours,
  set,
  onProblem,
}: {
  data: ReviewData;
  hours: number;
  set: (patch: Partial<Answers>) => void;
  /** What is wrong with the target being typed, if anything. */
  onProblem: (problem: string | undefined) => void;
}) {
  return (
    <div className="grid max-w-md gap-3">
      {!data.week.beforeStart && (
        <p>
          This week you logged <strong>{formatMinutes(data.week.totalMinutes)}</strong> against a
          target of {formatMinutes(data.week.targetMinutes)}.
        </p>
      )}
      <label className="flex items-center gap-3">
        Next week, aim for
        <NumberField
          name="nextTarget"
          min={0.5}
          max={100}
          step={0.5}
          className="field w-24"
          value={hours}
          onChange={(hours) => set({ hours })}
          onProblem={onProblem}
        />
        hours of deep work
      </label>
      <p className="text-muted text-sm">
        Applies from {shortDate(data.nextWeekStart)} when you complete the review.
      </p>
    </div>
  );
}
