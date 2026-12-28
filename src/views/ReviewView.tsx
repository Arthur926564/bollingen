import { useCallback, useEffect, useRef, useState } from "react";
import type { ReviewData } from "../bindings/ReviewData";
import { ErrorNote, Page } from "../components/Page";
import { EVIDENCE } from "../lib/evidence";
import { api } from "../lib/api";
import { useDraft } from "../lib/drafts";
import { WEEKDAYS, shortDate } from "../lib/dates";
import { REVIEW_STEPS, outcomeLine, planSentence } from "../lib/review";
import { formatMinutes } from "../lib/session";
import { keyLabel } from "../lib/platform";
import { useSubmitKey } from "../lib/shortcuts";
import { useChanged } from "../lib/useChanged";
import { useEveryMinute } from "../lib/useEveryMinute";
import { useQuery } from "../lib/useQuery";
import { useRun } from "../lib/useRun";
import { useWhenFree } from "../lib/useWhenFree";
import { type Answers, asStored } from "./review/answers";
import { DistractionsStep } from "./review/DistractionsStep";
import { HoursStep } from "./review/HoursStep";
import { PlanStep } from "./review/PlanStep";
import { ReflectStep } from "./review/ReflectStep";
import { SessionsStep } from "./review/SessionsStep";
import { TargetStep } from "./review/TargetStep";

/** `onOpenWeek` shows the week of a date in Plan. */
export function ReviewView({ onOpenWeek }: { onOpenWeek: (date: string) => void }) {
  // Another week's review replaces this one only once you have finished typing.
  const whenFree = useWhenFree();
  const week = useRef<string>(undefined);
  const load = useCallback(async () => {
    let next = await api.review();
    const wait = week.current && week.current !== next.week.start ? whenFree() : undefined;
    if (wait) next = await wait.then(api.review);
    week.current = next.week.start;
    return next;
  }, [whenFree]);
  const data = useQuery(load);
  useChanged(["review", "plan", "sessions", "settings"], data.reload);
  useEveryMinute(data.reload);
  if (!data.data) return <ErrorNote message={data.error} />;
  return <Review key={data.data.week.start} data={data.data} onOpenWeek={onOpenWeek} />;
}

function Review({ data, onOpenWeek }: { data: ReviewData; onOpenWeek: (date: string) => void }) {
  const week = data.week.start;
  const { value: step, set: setStep } = useDraft(`review-step:${week}`, 0);
  const draft = useDraft(`review:${week}`, () => asStored(data));
  const { wentWell, toChange, planIf, planThen, outcome, freeText, hours } = draft.value;
  const set = (patch: Partial<Answers>) => draft.set((d) => ({ ...d, ...patch }));
  const { error, setError, run } = useRun();
  const completed = data.review?.completedAt != null;
  const input = () => ({
    weekStart: week,
    wentWell,
    nextTargetMinutes: Math.round(hours * 60),
    // Only the mode on screen: the core keeps that one and clears the other.
    change: freeText
      ? { kind: "freeText" as const, text: toChange }
      : { kind: "plan" as const, planIf, planThen },
    previousPlanOutcome: outcome ?? undefined,
  });
  // Completing puts the target in force, so a completed review whose target you change is
  // completed again. Only then: the Scoreboard may have set another one since.
  const retarget = completed && Math.round(hours * 60) !== data.nextWeekTarget;
  const store = (complete: boolean) =>
    api.saveReview(input(), complete).then(() => draft.saved(draft.value));
  const save = (complete: boolean) => run(store(complete));
  // A target being typed that isn't a valid number yet: never save the last valid one.
  const [targetProblem, setTargetProblem] = useState<string>();
  const refuse = () => {
    if (targetProblem) setError(`Next week's target: ${targetProblem}`);
    return targetProblem !== undefined;
  };
  // Leaving the page saves too, unless the target isn't a number: then, or if saving fails, the
  // draft is still here when you come back.
  const leave = useRef(() => {});
  useEffect(() => {
    leave.current = () => {
      if (draft.unsaved() && !targetProblem) store(retarget).catch(() => {});
    };
  });
  useEffect(() => {
    const now = () => leave.current();
    return now;
  }, []);
  const go = (to: number) => {
    if (refuse()) return false;
    void save(retarget);
    setStep(to);
    return true;
  };
  const buttons = useRef<HTMLDivElement>(null);
  const id = REVIEW_STEPS[step]?.id;
  const last = step === REVIEW_STEPS.length - 1;
  // Completing is a click: on the last step the key only adds the block being typed.
  useSubmitKey(() => last || go(step + 1));

  return (
    <Page title={`Week of ${shortDate(data.week.start)}`} why={EVIDENCE.review}>
      <p className="text-muted -mt-5 mb-6">
        {completed
          ? "Reviewed. You can still change it."
          : `Your weekly review. It's set for ${WEEKDAYS[data.reviewWeekday - 1]}s in Settings.`}
      </p>
      <ol className="mb-8 flex flex-wrap gap-1.5" aria-label="Review steps">
        {REVIEW_STEPS.map((s, i) => (
          <li key={s.id}>
            <button
              type="button"
              aria-current={i === step ? "step" : undefined}
              className="btn aria-[current=step]:border-deep aria-[current=step]:bg-wash px-2.5 py-1 text-sm"
              onClick={() => go(i)}
            >
              <span className="text-muted">{i + 1}</span> {s.label}
            </button>
          </li>
        ))}
      </ol>

      <div className="min-h-80">
        {id === "hours" && <HoursStep data={data} />}
        {id === "sessions" && <SessionsStep data={data} />}
        {id === "distractions" && <DistractionsStep data={data} />}
        {id === "reflect" && <ReflectStep data={data} answers={draft.value} set={set} />}
        {id === "target" && (
          <TargetStep data={data} hours={hours} set={set} onProblem={setTargetProblem} />
        )}
        {id === "plan" && <PlanStep data={data} onSeeWeek={() => onOpenWeek(data.nextWeekStart)} />}
      </div>

      <ErrorNote message={error} />
      <div
        ref={buttons}
        tabIndex={-1}
        role="group"
        aria-label={`Step ${step + 1} of ${REVIEW_STEPS.length}: ${REVIEW_STEPS[step]?.label}`}
        className="border-rule mt-8 flex items-center gap-3 border-t pt-5"
      >
        {step > 0 && (
          <button type="button" className="btn" onClick={() => go(step - 1)}>
            Back
          </button>
        )}
        {/* Distinct keys: the focus on Next never carries over, so Enter pressed twice there
            doesn't complete the review. */}
        {last ? (
          <button
            key="complete"
            type="button"
            className="btn btn-primary"
            onClick={() => refuse() || void save(!completed || retarget)}
          >
            {completed ? "Save review" : "Complete review"}
          </button>
        ) : (
          <button
            key="next"
            type="button"
            className="btn btn-primary"
            onClick={() => {
              // The last step has no Next: the focus stays beside where it was, on no button.
              if (go(step + 1) && step + 2 === REVIEW_STEPS.length)
                buttons.current?.focus({ preventScroll: true });
            }}
          >
            Next <kbd>{keyLabel("Ctrl")}</kbd> <kbd>Enter</kbd>
          </button>
        )}
      </div>

      {data.history.length > 0 && (
        <details className="mt-12">
          <summary className="text-muted cursor-pointer">Earlier reviews</summary>
          <ul className="mt-3 grid gap-4">
            {data.history.map((r) => (
              <li key={r.id}>
                <p className="font-medium">
                  Week of {shortDate(r.weekStart)}: {formatMinutes(r.loggedMinutes)}
                  {/* A week before you started is one of these: it had no target of yours. */}
                  {r.loggedMinutes > 0 && ` of ${formatMinutes(r.targetMinutes)}`}
                </p>
                {r.wentWell && <p className="text-muted">Helped: {r.wentWell}</p>}
                {r.toChange && <p className="text-muted">Change: {r.toChange}</p>}
                {planSentence(r.planIf, r.planThen) && (
                  <p className="text-muted">Plan: {planSentence(r.planIf, r.planThen)}</p>
                )}
                {r.previousPlanOutcome && (
                  <p className="text-muted">{outcomeLine(r.previousPlanOutcome)}</p>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </Page>
  );
}
