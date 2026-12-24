import { useState } from "react";
import { LinkButton } from "../components/LinkButton";
import { ErrorNote, Page } from "../components/Page";
import { Heatmap } from "../components/scoreboard/Heatmap";
import { WeekChart } from "../components/scoreboard/WeekChart";
import { EVIDENCE } from "../lib/evidence";
import { api } from "../lib/api";
import { useDraft } from "../lib/drafts";
import { runLine, WELCOME_BACK } from "../lib/scoreboard";
import { formatMinutes } from "../lib/session";
import { useChanged } from "../lib/useChanged";
import { useEveryMinute } from "../lib/useEveryMinute";
import { useQuery } from "../lib/useQuery";
import { useRun } from "../lib/useRun";
import { NumberField } from "../components/NumberField";

export function ScoreboardView() {
  const board = useQuery(api.scoreboard);
  useChanged(["sessions", "scoreboard", "settings"], board.reload);
  useEveryMinute(board.reload);
  const s = board.data;

  return (
    <Page title="Scoreboard" why={EVIDENCE.scoreboard}>
      <ErrorNote message={board.error} />
      {s && (
        <div className="grid gap-12">
          <GoalEditor statement={s.goal?.statement ?? ""} />

          <section aria-labelledby="week-heading">
            <div className="mb-4 flex items-baseline justify-between">
              <h2 id="week-heading">This week</h2>
              <TargetEditor minutes={s.thisWeek.targetMinutes} isDefault={s.targetIsDefault} />
            </div>
            <WeekChart week={s.thisWeek} today={s.today} />
          </section>

          <div>
            <dl className="border-rule grid grid-cols-3 border-y py-5">
              <Stat label="Today" value={formatMinutes(s.todayMinutes)} />
              <Stat
                label="Weeks on target, last 12"
                value={String(s.weeks.met)}
                sub={s.weeks.of > 0 ? `of ${s.weeks.of}` : undefined}
                testId="weeks-on-target"
              />
              <Stat
                label="Last week"
                value={
                  s.lastWeek.beforeStart
                    ? "–"
                    : `${formatMinutes(s.lastWeek.totalMinutes)} of ${formatMinutes(s.lastWeek.targetMinutes)}`
                }
              />
            </dl>
            {runLine(s.weeks) && (
              <p className="text-muted mt-3 text-sm" data-testid="run">
                {runLine(s.weeks)}
              </p>
            )}
            {s.welcomeBack && (
              <p className="text-muted mt-1 text-sm" data-testid="welcome-back">
                {WELCOME_BACK}
              </p>
            )}
          </div>

          <section aria-labelledby="heatmap-heading">
            <h2 id="heatmap-heading" className="mb-4">
              Last 12 weeks
            </h2>
            <Heatmap weeks={s.heatmap} />
          </section>
        </div>
      )}
    </Page>
  );
}

function Stat({
  label,
  value,
  sub,
  testId,
}: {
  label: string;
  value: string;
  sub?: string;
  testId?: string;
}) {
  return (
    <div>
      <dt className="text-muted text-sm">{label}</dt>
      <dd className="mt-1 text-xl" data-testid={testId}>
        {value}
      </dd>
      {sub && (
        <dd className="text-muted text-sm" data-testid={testId && `${testId}-of`}>
          {sub}
        </dd>
      )}
    </div>
  );
}

function GoalEditor({ statement }: { statement: string }) {
  // null while the editor is closed; a kept draft opens it again.
  const draft = useDraft<string | null>("goal", null);
  const { error, run } = useRun();

  if (draft.value === null && statement) {
    return (
      <section aria-label="Wildly important goal">
        <p className="text-muted mb-1 text-sm">The one goal all this deep work serves</p>
        <p className="words text-4xl leading-tight" data-testid="goal">
          {statement}
        </p>
        <LinkButton className="mt-2" onClick={() => draft.set(statement)}>
          Change goal
        </LinkButton>
      </section>
    );
  }

  return (
    <form
      aria-label="Set your goal"
      className="grid gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const sent = draft.value;
        // Still open if you typed more in the meantime.
        void run(
          api.setGoal(sent ?? "").then(() => draft.set((now) => (now === sent ? null : now))),
        );
      }}
    >
      <label className="grid gap-1.5">
        <span className="font-medium">
          {statement ? "Your new goal" : "What is the one goal your deep work serves?"}
        </span>
        <input
          name="goal"
          className="field words text-xl"
          placeholder="Submit the thesis draft by March"
          value={draft.value ?? ""}
          onChange={(e) => draft.set(e.target.value)}
        />
      </label>
      {statement && <p className="text-muted text-sm">The current goal is kept in your history.</p>}
      <ErrorNote message={error} />
      <div className="flex gap-2">
        <button type="submit" className="btn btn-primary">
          Save goal
        </button>
        {statement && (
          <button type="button" className="btn" onClick={() => draft.set(null)}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

function TargetEditor({ minutes, isDefault }: { minutes: number; isDefault: boolean }) {
  const [editing, setEditing] = useState(false);
  const [hours, setHours] = useState(minutes / 60);
  const { error, run } = useRun();

  if (!editing) {
    return (
      <LinkButton
        onClick={() => {
          setHours(minutes / 60);
          setEditing(true);
        }}
      >
        {isDefault ? "Set your weekly target" : "Change target"}
      </LinkButton>
    );
  }

  return (
    <form
      aria-label="Weekly target"
      className="flex items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        void run(api.setTarget(Math.round(hours * 60)).then(() => setEditing(false)));
      }}
    >
      <NumberField
        name="targetHours"
        step={0.5}
        min={0.5}
        max={100}
        className="field w-20 py-1"
        value={hours}
        onChange={setHours}
      />
      <span className="text-muted">hours from this week on</span>
      <button type="submit" className="btn py-1">
        Save
      </button>
      <button type="button" className="btn py-1" onClick={() => setEditing(false)}>
        Cancel
      </button>
      {error && <span className="text-alert text-sm">{error}</span>}
    </form>
  );
}
