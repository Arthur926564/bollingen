import { useState } from "react";
import type { PlanOutcome } from "../bindings/PlanOutcome";
import type { ReviewData } from "../bindings/ReviewData";
import type { WeeklyReview } from "../bindings/WeeklyReview";
import type { Session } from "../bindings/Session";
import { ErrorNote, Page } from "../components/Page";
import { WeekChart } from "../components/scoreboard/WeekChart";
import { api } from "../lib/api";
import { WEEKDAYS } from "../lib/dates";
import { errorMessage } from "../lib/errors";
import {
  OUTCOMES,
  REVIEW_STEPS,
  busiestHours,
  cuePlaceholder,
  planSentence,
  outcomeLine,
  targetHours,
} from "../lib/review";
import { shortDate, weekdayShort } from "../lib/scoreboard";
import { countedLine, feltLabel, formatMinutes } from "../lib/session";
import { clockLabel, parseClock } from "../lib/timeline";
import { useChanged } from "../lib/useChanged";
import { useQuery } from "../lib/useQuery";
import { keyLabel } from "../lib/platform";
import { NumberField } from "../components/NumberField";

export function ReviewView() {
  const data = useQuery(api.review);
  useChanged(["review", "plan", "sessions", "settings"], data.reload);
  if (!data.data) return <ErrorNote message={data.error} />;
  return <Review key={data.data.week.start} data={data.data} />;
}

function Review({ data }: { data: ReviewData }) {
  const [step, setStep] = useState(0);
  const [wentWell, setWentWell] = useState(data.review?.wentWell ?? "");
  // How the stored review wrote its change: free text (older reviews) or an if-then plan.
  const stored = data.change;
  const [toChange, setToChange] = useState(stored?.kind === "freeText" ? stored.text : "");
  const [planIf, setPlanIf] = useState(stored?.kind === "plan" ? stored.planIf : "");
  const [planThen, setPlanThen] = useState(stored?.kind === "plan" ? stored.planThen : "");
  const [outcome, setOutcome] = useState<PlanOutcome | null>(
    data.review?.previousPlanOutcome ?? null,
  );
  const [freeText, setFreeText] = useState(stored?.kind === "freeText");
  const [hours, setHours] = useState(
    targetHours(data.review?.nextTargetMinutes ?? data.nextWeekTarget),
  );
  const [error, setError] = useState<string>();
  const completed = data.review?.completedAt != null;
  const input = () => ({
    weekStart: data.week.start,
    wentWell,
    nextTargetMinutes: Math.round(hours * 60),
    // Only the mode on screen: the core keeps that one and clears the other.
    change: freeText
      ? { kind: "freeText" as const, text: toChange }
      : { kind: "plan" as const, planIf, planThen },
    previousPlanOutcome: outcome ?? undefined,
  });
  const save = (complete: boolean) =>
    api.saveReview(input(), complete).then(
      () => setError(undefined),
      (e: unknown) => setError(errorMessage(e)),
    );
  // A target being typed that isn't a valid number yet: never save the last valid one.
  const [targetProblem, setTargetProblem] = useState<string>();
  const refuse = () => {
    if (targetProblem) setError(`Next week's target: ${targetProblem}`);
    return targetProblem !== undefined;
  };
  const go = (to: number) => {
    if (refuse()) return;
    void save(false);
    setStep(to);
  };
  const id = REVIEW_STEPS[step]?.id;
  const last = step === REVIEW_STEPS.length - 1;

  return (
    <Page title={`Week of ${shortDate(data.week.start)}`}>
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

      <div
        className="min-h-80"
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && !last) {
            e.preventDefault();
            go(step + 1);
          }
        }}
      >
        {id === "hours" && (
          <div className="grid gap-8">
            <WeekChart week={data.week} today={data.week.days[6]?.date ?? ""} past />
            <PlannedTable data={data} />
          </div>
        )}
        {id === "sessions" && <SessionsStep data={data} />}
        {id === "distractions" && <DistractionsStep data={data} />}
        {id === "reflect" && (
          <div className="grid gap-5">
            {data.previousPlan && (
              <PreviousPlan review={data.previousPlan} outcome={outcome} onChange={setOutcome} />
            )}
            <label className="grid gap-1.5">
              What helped you go deep this week?
              <textarea
                name="wentWell"
                rows={4}
                className="field"
                value={wentWell}
                onChange={(e) => setWentWell(e.target.value)}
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
                  onChange={(e) => setToChange(e.target.value)}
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
                    onChange={(e) => setPlanIf(e.target.value)}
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
                    onChange={(e) => setPlanThen(e.target.value)}
                  />
                </label>
                <p className="text-muted text-sm">
                  One concrete if-then, for the moment that cost you most. It shows above the start
                  form next week.
                </p>
              </fieldset>
            )}
            <button
              type="button"
              className="text-muted cursor-pointer justify-self-start text-sm underline-offset-2 hover:underline"
              onClick={() => setFreeText(!freeText)}
            >
              {freeText ? "Write it as an if-then plan" : "Write it freely instead"}
            </button>
          </div>
        )}
        {id === "target" && (
          <div className="grid max-w-md gap-3">
            <p>
              This week you logged <strong>{formatMinutes(data.week.totalMinutes)}</strong> against
              a target of {formatMinutes(data.week.targetMinutes)}.
            </p>
            <label className="flex items-center gap-3">
              Next week, aim for
              <NumberField
                name="nextTarget"
                min={0.5}
                max={100}
                step={0.5}
                className="field w-24"
                value={hours}
                onChange={setHours}
                onProblem={setTargetProblem}
              />
              hours of deep work
            </label>
            <p className="text-muted text-sm">
              Applies from {shortDate(data.nextWeekStart)} when you complete the review.
            </p>
          </div>
        )}
        {id === "plan" && <PlanStep data={data} />}
      </div>

      <ErrorNote message={error} />
      <div className="border-rule mt-8 flex items-center gap-3 border-t pt-5">
        {step > 0 && (
          <button type="button" className="btn" onClick={() => go(step - 1)}>
            Back
          </button>
        )}
        {last ? (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => refuse() || void save(true)}
          >
            {completed ? "Save review" : "Complete review"}
          </button>
        ) : (
          <button type="button" className="btn btn-primary" onClick={() => go(step + 1)}>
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
                  Week of {shortDate(r.weekStart)}: {formatMinutes(r.loggedMinutes)} of{" "}
                  {formatMinutes(r.targetMinutes)}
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
        role="radiogroup"
        aria-label="Did it happen?"
      >
        <span className="mr-1">Did it happen?</span>
        {OUTCOMES.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={outcome === o.value}
            className="btn aria-checked:border-deep aria-checked:bg-wash px-3 py-1"
            onClick={() => onChange(outcome === o.value ? null : o.value)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function PlannedTable({ data }: { data: ReviewData }) {
  const t = data.planned;
  if (!t.anyPlan) return null;
  return (
    <section aria-labelledby="planned-heading" className="max-w-md">
      <h3 id="planned-heading" className="mb-2">
        Deep time planned in the planner, and logged
      </h3>
      <table className="w-full text-sm" data-testid="planned-vs-logged">
        <thead className="text-muted">
          <tr>
            <th className="py-1 text-left font-normal">Day</th>
            <th className="py-1 text-right font-normal">Planned</th>
            <th className="py-1 text-right font-normal">Logged</th>
          </tr>
        </thead>
        <tbody className="divide-rule border-rule divide-y border-y">
          {t.rows.map((r) => (
            <tr key={r.date}>
              <td className="py-1">{shortDate(r.date)}</td>
              <td className="py-1 text-right">
                {r.planned === null ? "–" : formatMinutes(r.planned)}
              </td>
              <td className="py-1 text-right">{r.isFuture ? "" : formatMinutes(r.logged)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2" data-testid="planned-vs-logged-total">
        Planned {formatMinutes(t.planned)} · logged {formatMinutes(t.logged)}
        {t.ahead > 0 && (
          <span className="text-muted" data-testid="planned-ahead">
            {" "}
            · {formatMinutes(t.ahead)} more planned for the days ahead
          </span>
        )}
      </p>
      <p className="text-muted mt-1 text-sm">
        Planned: the deep blocks of each day's first plan, before any re-plan. Days you never opened
        in the planner show –.
      </p>
    </section>
  );
}

function SessionCard({ title, session }: { title: string; session: Session | null }) {
  return (
    <div className="border-rule rounded-md border p-4">
      <h3 className="text-muted mb-1 text-sm">{title}</h3>
      {session ? (
        <>
          <p className="words text-xl">{session.intention}</p>
          <p className="text-muted text-sm">
            {shortDate(session.localDate)} · {countedLine(session)} · {feltLabel(session.quality)}
          </p>
          {session.accomplished && <p className="mt-2">{session.accomplished}</p>}
        </>
      ) : (
        <p className="text-muted">No logged session to show.</p>
      )}
    </div>
  );
}

function SessionsStep({ data }: { data: ReviewData }) {
  return (
    <div className="grid gap-5">
      <div className="grid grid-cols-2 gap-4" data-testid="best-worst">
        <SessionCard title="Best session" session={data.best} />
        <SessionCard title="Hardest session" session={data.worst} />
      </div>
      <p className="text-muted -mt-3 text-sm">Ranked by how they felt, then by length.</p>
      <p className="text-muted">
        {data.sessions.length} session{data.sessions.length === 1 ? "" : "s"} this week
        {data.abandoned > 0 && `, ${data.abandoned} ended early`}
        {data.unlogged > 0 && `, ${data.unlogged} not logged, so not counted`}
        {data.adjusted > 0 && `, ${data.adjusted} with minutes adjusted from the timer`}.
      </p>
    </div>
  );
}

function DistractionsStep({ data }: { data: ReviewData }) {
  const d = data.distractions;
  const max = Math.max(1, ...d.byDay);
  const hours = busiestHours(d.byHour);
  return (
    <div className="grid gap-6">
      <p className="text-lg" data-testid="urges">
        {d.total === 0
          ? "No urges logged this week."
          : `${d.total} urge${d.total === 1 ? "" : "s"} resisted${
              d.perDeepHour != null ? `, ${d.perDeepHour.toFixed(1)} per deep hour` : ""
            }.`}
      </p>
      {d.total > 0 && (
        <>
          <div
            className="grid max-w-md grid-cols-7 items-end gap-2"
            role="list"
            aria-label="Urges per day"
          >
            {d.byDay.map((n, i) => {
              const date = data.week.days[i]?.date ?? "";
              return (
                <div
                  key={date}
                  role="listitem"
                  aria-label={`${shortDate(date)}: ${n}`}
                  className="flex flex-col items-center gap-1"
                >
                  <span className="text-muted text-xs">{n || ""}</span>
                  <div className="flex h-20 w-full items-end">
                    <div
                      className="bg-shallow w-full rounded-t"
                      style={{ height: `${(n / max) * 100}%` }}
                    />
                  </div>
                  <span className="text-muted text-xs">{weekdayShort(date)}</span>
                </div>
              );
            })}
          </div>
          {hours.length > 0 && (
            <p>
              Most urges came around{" "}
              {hours.map((h, i) => (
                <span key={h.hour}>
                  {i > 0 && (i === hours.length - 1 ? " and " : ", ")}
                  {h.hour} ({h.count})
                </span>
              ))}
              .
            </p>
          )}
        </>
      )}
      {data.distractionNotes.length > 0 && (
        <div>
          <h3 className="mb-2 font-medium">From your session logs</h3>
          <ul className="text-muted list-disc pl-5">
            {data.distractionNotes.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function PlanStep({ data }: { data: ReviewData }) {
  const [error, setError] = useState<string>();
  const total = data.nextWeek.reduce(
    (sum, d) => sum + d.deepBlocks.reduce((s, b) => s + b.endMin - b.startMin, 0),
    0,
  );
  return (
    <div className="grid gap-4">
      <p>
        Deep blocks planned for the week of {shortDate(data.nextWeekStart)}:{" "}
        <strong data-testid="planned-total">{formatMinutes(total)}</strong>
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
                      <button
                        type="button"
                        className="text-muted cursor-pointer text-sm hover:underline"
                        onClick={() =>
                          api.removeBlock(day.date, b.id).then(
                            () => setError(undefined),
                            (e: unknown) => setError(errorMessage(e)),
                          )
                        }
                      >
                        Remove
                      </button>
                    </div>
                  ),
                )}
              <AddDeepBlock date={day.date} />
            </div>
          </li>
        ))}
      </ul>
      <ErrorNote message={error} />
    </div>
  );
}

function AddDeepBlock({ date }: { date: string }) {
  const [start, setStart] = useState("09:00");
  const [minutes, setMinutes] = useState(90);
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string>();
  return (
    <form
      className="flex flex-wrap items-center gap-2 text-sm"
      aria-label={`Add a deep block on ${shortDate(date)}`}
      onSubmit={(e) => {
        e.preventDefault();
        const from = parseClock(start, { start: 0, end: 1680 });
        if (from === undefined) return setError("Use a time like 09:00.");
        api.addBlock(date, { kind: "deep", title, startMin: from, endMin: from + minutes }).then(
          () => {
            setTitle("");
            setError(undefined);
          },
          (err: unknown) => setError(errorMessage(err)),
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
        step={15}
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
