import type { PlanOutcome } from "../../bindings/PlanOutcome";
import type { ReviewData } from "../../bindings/ReviewData";
import type { WeeklyReview } from "../../bindings/WeeklyReview";
import { LinkButton } from "../../components/LinkButton";
import { OUTCOMES, cuePlaceholder, planSentence } from "../../lib/review";
import type { Answers } from "./answers";

export function ReflectStep({
  data,
  answers,
  set,
}: {
  data: ReviewData;
  answers: Answers;
  set: (patch: Partial<Answers>) => void;
}) {
  const { wentWell, toChange, planIf, planThen, outcome, freeText } = answers;
  return (
    <div className="grid gap-5">
      {data.previousPlan && (
        <PreviousPlan
          review={data.previousPlan}
          outcome={outcome}
          onChange={(outcome) => set({ outcome })}
        />
      )}
      <label className="grid gap-1.5">
        What helped you go deep this week?
        <textarea
          name="wentWell"
          rows={4}
          className="field"
          value={wentWell}
          onChange={(e) => set({ wentWell: e.target.value })}
        />
      </label>
      {freeText ? (
        <label className="grid gap-1.5">
          What will you change next week?
          <textarea
            name="toChange"
            rows={4}
            className="field"
            value={toChange}
            onChange={(e) => set({ toChange: e.target.value })}
          />
        </label>
      ) : (
        <fieldset className="grid gap-2">
          <legend className="mb-1.5">Your plan for next week</legend>
          <label className="grid grid-cols-[4.5rem_1fr] items-center gap-2">
            <span className="text-muted">If</span>
            <input
              name="planIf"
              className="field"
              maxLength={280}
              placeholder={cuePlaceholder(data.distractions.byHour)}
              value={planIf}
              onChange={(e) => set({ planIf: e.target.value })}
            />
          </label>
          <label className="grid grid-cols-[4.5rem_1fr] items-center gap-2">
            <span className="text-muted">then I'll</span>
            <input
              name="planThen"
              className="field"
              maxLength={280}
              placeholder="close it and press D"
              value={planThen}
              onChange={(e) => set({ planThen: e.target.value })}
            />
          </label>
          <p className="text-muted text-sm">
            One concrete if-then, for the moment that cost you most. It shows above the start form
            next week.
          </p>
        </fieldset>
      )}
      <LinkButton className="justify-self-start" onClick={() => set({ freeText: !freeText })}>
        {freeText ? "Write it as an if-then plan" : "Write it freely instead"}
      </LinkButton>
    </div>
  );
}

function PreviousPlan({
  review,
  outcome,
  onChange,
}: {
  review: WeeklyReview;
  outcome: PlanOutcome | null;
  onChange: (o: PlanOutcome | null) => void;
}) {
  return (
    <div className="border-rule rounded-md border p-4" data-testid="previous-plan">
      <p className="text-muted text-sm">Last week's plan</p>
      <p className="words text-lg">{planSentence(review.planIf, review.planThen)}</p>
      <div
        className="mt-3 flex flex-wrap items-center gap-2"
        role="group"
        aria-label="Did it happen?"
      >
        <span className="mr-1">Did it happen?</span>
        {OUTCOMES.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={outcome === o.value}
            className="btn aria-pressed:border-deep aria-pressed:bg-wash px-3 py-1"
            onClick={() => onChange(outcome === o.value ? null : o.value)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}
