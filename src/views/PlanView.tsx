import { useEffect, useRef, useState } from "react";
import type { Draft } from "../bindings/Draft";
import { ErrorNote } from "../components/Page";
import { BlockPanel, DaySummary } from "../components/plan/BlockPanel";
import { Timeline } from "../components/plan/Timeline";
import { ViewSwitch } from "../components/plan/ViewSwitch";
import { Why } from "../components/Why";
import { UndoNote, useUndo } from "../components/UndoNote";
import { EVIDENCE } from "../lib/evidence";
import { api } from "../lib/api";
import { errorMessage } from "../lib/errors";
import { suggestMove, type Move } from "../lib/suggestMove";
import { useShortcuts } from "../lib/shortcuts";
import { addDays, longDate } from "../lib/dates";
import {
  KIND_LABEL,
  LONGEST_FILL,
  STEP,
  blockers,
  clockLabel,
  cycleKind,
  duration,
  moveBlock,
  nextGap,
  resizeBlock,
} from "../lib/timeline";
import { blockRef, toDraft, usePlan } from "../lib/usePlan";
import { useChanged } from "../lib/useChanged";
import { useFocusHeading } from "../lib/useFocusHeading";
import { useQuery } from "../lib/useQuery";

export function PlanView({
  hasOpenSession,
  onSessionStarted,
  onOpenTimetable,
  initialDate,
  initialBlock,
  switched = false,
  onWeek,
  leftAlone,
  onLeaveAlone,
  onLost,
}: {
  hasOpenSession: boolean;
  onSessionStarted: () => void;
  /** Opens Settings at the timetable import. */
  onOpenTimetable: () => void;
  initialDate?: string;
  /** The block of that day to select. */
  initialBlock?: Draft;
  /** You came from the week. */
  switched?: boolean;
  /** Shows the week of the day on screen. */
  onWeek: (date: string | undefined) => void;
  /** Keys of the blocks you said not to move, until you quit the app. */
  leftAlone: string[];
  onLeaveAlone: (key: string) => void;
  /** A change was refused after you left the page. */
  onLost: (message: string) => void;
}) {
  const [date, setDate] = useState<string | undefined>(initialDate);
  const [revision, setRevision] = useState<number>();
  const {
    plan,
    drafts,
    error,
    setError,
    commit: save,
    restore,
    saved,
  } = usePlan(date, revision, onLost);
  const rules = useQuery(api.recurringList);
  useChanged(["plan"], rules.reload);
  const [selected, setSelected] = useState<string>();
  const undo = useUndo<{ date: string; block: Draft; moved?: boolean }>();
  const commit = (blocks: Draft[]) => {
    // Its old place may be taken by this edit.
    if (undo.deleted?.moved) undo.forget();
    save(blocks);
  };
  const titleRef = useRef<HTMLInputElement>(null);
  const [focusTitle, setFocusTitle] = useState(0);

  useFocusHeading("plan-title", switched && plan !== undefined);
  useEffect(() => {
    if (focusTitle) titleRef.current?.focus();
  }, [focusTitle]);

  // "Today" is another day since midnight: a version picked on the old one isn't this one's.
  const [day, setDay] = useState(plan?.date);
  if (plan && plan.date !== day) {
    setDay(plan.date);
    if (day && date === undefined) {
      setRevision(undefined);
      setSelected(undefined);
    }
  }
  // The block pressed in the week. Its day may have been planned just now, by opening it: the
  // block has an id only since then, so it is known by the rule or the event it comes from.
  const [opening, setOpening] = useState(initialBlock);
  if (plan && opening) {
    setOpening(undefined);
    const same = (d: Draft) =>
      opening.id
        ? d.id === opening.id
        : // `==`: one of them is null, or left out.
          d.recurringId == opening.recurringId && d.eventId == opening.eventId;
    setSelected(plan.blocks.map(toDraft).find(same)?.id);
  }
  // A new block is selected by its client key until the backend gives it an id.
  if (selected && !drafts.some((d) => blockRef(d) === selected)) {
    const saved = drafts.find((d) => d.key === selected && d.id);
    if (saved) setSelected(blockRef(saved));
  }
  const sel = drafts.find((d) => blockRef(d) === selected);
  const info = sel?.id ? plan?.blocks.find((b) => b.id === sel.id) : undefined;
  const isToday = plan && plan.date === plan.today;
  const canStart = Boolean(
    plan?.editable &&
    isToday &&
    sel?.id &&
    sel.kind === "deep" &&
    !hasOpenSession &&
    plan.nowMin !== null &&
    sel.endMin > plan.nowMin,
  );

  const goTo = (next: string | undefined) => {
    setDate(next);
    setRevision(undefined);
    setSelected(undefined);
    undo.forget();
  };
  const replace = (next: Draft) => commit(drafts.map((d) => (blockRef(d) === selected ? next : d)));
  const others = () => drafts.filter((d) => blockRef(d) !== selected);
  const bounds = plan && { start: plan.windowStart, end: plan.windowEnd };

  // The old message goes first: one that comes up meanwhile (a refused save) stays.
  const run = (p: Promise<unknown>) => {
    setError(undefined);
    return p.catch((e: unknown) => setError(errorMessage(e)));
  };
  // The backend works from what is saved: let the edits made so far get there first.
  const startAfterSaving = async (id: string) => {
    await saved();
    await api.startBlock(id);
    onSessionStarted();
  };
  const start = () => sel?.id && run(startAfterSaving(sel.id));
  const replan = () => {
    undo.forget();
    return run(
      saved()
        .then(api.replan)
        .then(() => setRevision(undefined)),
    );
  };
  const remove = () => {
    if (!sel) return;
    commit(others());
    setSelected(undefined);
    if (plan) undo.offer({ date: plan.date, block: sel });
  };
  // Not once the day on screen is another one: "today" moves on by itself at night.
  const offered = undo.deleted?.date === plan?.date ? undo.deleted : undefined;
  const deleted = offered?.block;
  const putBack = () => {
    if (!deleted) return;
    if (offered.moved) {
      const { startMin, endMin } = deleted;
      commit(
        drafts.map((d) => (blockRef(d) === blockRef(deleted) ? { ...d, startMin, endMin } : d)),
      );
      return undo.forget();
    }
    restore(deleted);
    setSelected(blockRef(deleted));
    undo.forget();
  };
  const rule = rules.data?.find((r) => r.id === sel?.recurringId);
  const removeLater = () => {
    if (!plan || !rule) return;
    setSelected(undefined);
    void run(saved().then(() => api.recurringStop(rule.id, plan.date)));
  };
  const moveKey = (b: Draft) => b.key ?? blockRef(b);
  // Only blocks already saved, that no session has used.
  const move =
    plan?.editable && !sel
      ? suggestMove(drafts, plan.nowMin, (b) => {
          const saved = plan.blocks.find((p) => p.id === b.id);
          return (
            !saved || saved.locked || saved.sessions.length > 0 || leftAlone.includes(moveKey(b))
          );
        })
      : undefined;
  const makeMove = ({ block, to }: Move) => {
    if (!plan) return;
    const next = { ...block, startMin: to, endMin: to + duration(block) };
    commit(drafts.map((d) => (d === block ? next : d)));
    undo.offer({ date: plan.date, block, moved: true });
  };
  const addDeep = (gap: Draft) => {
    const block = { ...gap, key: crypto.randomUUID() };
    commit([...drafts, block]);
    setSelected(blockRef(block));
    setFocusTitle((n) => n + 1);
  };
  const addBlock = () => {
    if (!plan || !bounds) return;
    const from = sel?.endMin ?? plan.nowMin ?? Math.max(bounds.start, 9 * 60);
    const gap = nextGap(drafts, Math.ceil(from / STEP) * STEP, 60, bounds);
    if (!gap) return setError("There is no free time left after that point.");
    addDeep(gap);
  };

  const showWeek = () => onWeek(isToday ? undefined : (plan?.date ?? date));
  const editable = Boolean(plan?.editable && sel && !info?.locked);
  const step = (by: number) => {
    const sorted = [...drafts].sort((a, b) => a.startMin - b.startMin);
    const index = sorted.findIndex((d) => blockRef(d) === selected);
    const next = sorted[Math.min(sorted.length - 1, Math.max(0, index + by))];
    if (next) setSelected(blockRef(next));
  };
  const nudge = (change: typeof moveBlock, minutes: number) => {
    if (!editable || !sel || !bounds) return false;
    replace(change(sel, minutes, blockers(others(), sel), bounds));
  };
  const lengthen: typeof moveBlock = (block, by, others, bounds) =>
    resizeBlock(block, block.endMin + by, others, bounds);
  useShortcuts("plan", {
    add: () => (plan?.editable ? addBlock() : false),
    moveLater: () => nudge(moveBlock, STEP),
    moveEarlier: () => nudge(moveBlock, -STEP),
    longer: () => nudge(lengthen, STEP),
    shorter: () => nudge(lengthen, -STEP),
    next: () => step(1),
    previous: () => step(-1),
    rename: () => (sel ? setFocusTitle((n) => n + 1) : false),
    kind: () => (editable && sel ? replace({ ...sel, kind: cycleKind(sel.kind) }) : false),
    remove: () => (editable ? remove() : false),
    start: () => (canStart ? start() : false),
    replan: () => (plan?.canReplan ? replan() : false),
    previousDay: () => plan && goTo(addDays(plan.date, -1)),
    nextDay: () => plan && goTo(addDays(plan.date, 1)),
    today: () => goTo(undefined),
    week: showWeek,
    deselect: () => setSelected(undefined),
  });

  if (!plan) return <ErrorNote message={error} />;
  const latest = plan.revisions.length;

  return (
    <div className="grid min-h-full grid-cols-[1fr_17rem]">
      <section className="px-8 pt-8 pb-16">
        <header className="bg-paper sticky top-0 z-20 -mx-8 mb-4 px-8 pt-1 pb-4">
          <div className="flex items-baseline justify-between gap-4">
            <h1 id="plan-title" data-testid="plan-date">
              {longDate(plan.date)}
              {isToday && <span className="text-muted"> · today</span>}
            </h1>
            <div className="flex items-baseline gap-1.5">
              <span className="mr-2.5">
                <Why evidence={EVIDENCE.plan} />
              </span>
              <button
                type="button"
                className="btn px-2.5 py-1"
                onClick={() => goTo(addDays(plan.date, -1))}
                aria-label="Previous day"
              >
                ←
              </button>
              {!isToday && (
                <button type="button" className="btn px-2.5 py-1" onClick={() => goTo(undefined)}>
                  Today
                </button>
              )}
              <button
                type="button"
                className="btn px-2.5 py-1"
                onClick={() => goTo(addDays(plan.date, 1))}
                aria-label="Next day"
              >
                →
              </button>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
            <ViewSwitch week={false} onSwitch={showWeek} />
            {latest > 1 && (
              <div role="group" aria-label="Revisions" className="flex items-center gap-1">
                <span className="text-muted mr-1">Revisions</span>
                {plan.revisions.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    aria-pressed={r.number === plan.revisionNumber}
                    className="btn aria-pressed:border-deep aria-pressed:bg-wash px-2 py-0.5"
                    onClick={() => {
                      setRevision(r.number === latest ? undefined : r.number);
                      setSelected(undefined);
                      undo.forget();
                    }}
                  >
                    {r.number}
                  </button>
                ))}
              </div>
            )}
            {plan.replanFrom !== null && (
              <span className="text-muted">Re-planned at {clockLabel(plan.replanFrom)}</span>
            )}
            {plan.revisionNumber < latest && (
              <span className="text-muted">Showing an earlier version, read-only.</span>
            )}
            {plan.canReplan && (
              <button type="button" className="btn ml-auto px-2.5 py-1" onClick={replan}>
                Re-plan from now <kbd>R</kbd>
              </button>
            )}
          </div>
          {/* The repeat rules only label blocks: failing to read them never hides the plan. */}
          <ErrorNote message={error ?? rules.error} />
        </header>
        {drafts.length === 0 && plan.editable && (
          <p className="text-muted mb-4">
            No blocks yet. Drag on the timeline or press <kbd>N</kbd> to plan every minute of{" "}
            {isToday ? "today" : "this day"}.
          </p>
        )}
        {/* The timeline is a drawing: this says which block J, K and the arrows are on. */}
        <p className="sr-only" role="status" data-testid="selected-block">
          {sel &&
            `${sel.title || "Untitled"}, ${KIND_LABEL[sel.kind]}, ${clockLabel(sel.startMin)} to ${clockLabel(sel.endMin)}`}
        </p>
        <Timeline
          plan={plan}
          drafts={drafts}
          selected={selected}
          onSelect={setSelected}
          onCommit={(blocks, created) => {
            commit(blocks);
            if (created) {
              setSelected(created);
              setFocusTitle((n) => n + 1);
            }
          }}
        />
      </section>
      <aside className="border-rule sticky top-0 h-screen overflow-y-auto border-l px-5 py-9">
        {sel ? (
          <BlockPanel
            key={sel.key ?? blockRef(sel)}
            plan={plan}
            block={sel}
            info={info}
            rule={rule}
            canStart={canStart}
            titleRef={titleRef}
            onChange={replace}
            onDelete={remove}
            onDeleteLater={removeLater}
            onStart={start}
            beforeSave={saved}
          />
        ) : (
          <DaySummary
            plan={plan}
            drafts={drafts}
            rules={rules.data ?? []}
            move={move}
            onMove={makeMove}
            onLeave={({ block }) => onLeaveAlone(moveKey(block))}
            onStopRule={(r) => void run(api.recurringStop(r.id, addDays(plan.today, 1)))}
            onOpenTimetable={onOpenTimetable}
            onFill={({ start, end }) =>
              addDeep({
                kind: "deep",
                title: "",
                startMin: start,
                endMin: Math.min(end, start + LONGEST_FILL),
              })
            }
          />
        )}
      </aside>
      <UndoNote
        title={deleted?.title}
        did={offered?.moved ? "Moved" : "Deleted"}
        onUndo={putBack}
      />
    </div>
  );
}
