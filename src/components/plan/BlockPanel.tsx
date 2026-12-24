import { useState } from "react";
import { LinkButton } from "../LinkButton";
import type { DayPlan } from "../../bindings/DayPlan";
import type { Draft } from "../../bindings/Draft";
import type { PlanBlock } from "../../bindings/PlanBlock";
import type { Recurring } from "../../bindings/Recurring";
import { describeRule } from "../../lib/recurring";
import { formatMinutes } from "../../lib/session";
import type { Move } from "../../lib/suggestMove";
import { shortcutRows } from "../../lib/shortcuts";
import {
  KINDS,
  KIND_LABEL,
  clockLabel,
  LONGEST_FILL,
  duration,
  freeStretches,
  parseClock,
  totals,
  type Bounds,
} from "../../lib/timeline";
import { RepeatSection } from "./RepeatSection";
import { keyLabel } from "../../lib/platform";

export function BlockPanel({
  plan,
  block,
  info,
  rule,
  canStart,
  onChange,
  onDelete,
  onDeleteLater,
  onStart,
  beforeSave,
  titleRef,
}: {
  plan: DayPlan;
  block: Draft;
  info: PlanBlock | undefined;
  /** The weekly rule this block came from. */
  rule: Recurring | undefined;
  canStart: boolean;
  onChange: (next: Draft) => void;
  onDelete: () => void;
  /** Delete this block and stop its rule from this day on. */
  onDeleteLater: () => void;
  onStart: () => void;
  beforeSave: () => Promise<void>;
  titleRef: React.RefObject<HTMLInputElement | null>;
}) {
  const locked = !plan.editable || (info?.locked ?? false);
  const bounds = { start: plan.windowStart, end: plan.windowEnd };
  const [title, setTitle] = useState(block.title);
  // The two halves of a block re-planned while it ran share this panel: each shows its own title.
  // A new block getting its id keeps what you are typing.
  const [seen, setSeen] = useState(block.id);
  if (seen !== block.id) {
    setSeen(block.id);
    if (seen) setTitle(block.title);
  }

  // Stored without the spaces around it.
  const saveTitle = () => {
    const next = title.trim();
    if (next !== block.title) onChange({ ...block, title: next });
  };

  return (
    <div className="grid gap-4" aria-label="Selected block">
      <label className="grid gap-1.5">
        <span className="text-muted text-sm">Block</span>
        <input
          ref={titleRef}
          name="blockTitle"
          className="field"
          placeholder="What is this block for?"
          value={title}
          disabled={locked}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={saveTitle}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              saveTitle();
              e.currentTarget.blur();
            }
          }}
        />
      </label>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Kind">
        {KINDS.map((k) => (
          <button
            key={k}
            type="button"
            disabled={locked}
            aria-pressed={block.kind === k}
            className="btn aria-pressed:border-deep aria-pressed:bg-wash px-2.5 py-1 text-sm"
            onClick={() => onChange({ ...block, kind: k })}
          >
            {KIND_LABEL[k]}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <TimeField
          label="Starts"
          name="blockStart"
          value={block.startMin}
          disabled={locked}
          onCommit={(text) => {
            const m = parseClock(text, bounds);
            if (m === undefined) return notInDay(bounds);
            if (m >= block.endMin) return `Starts before it ends (${clockLabel(block.endMin)}).`;
            onChange({ ...block, startMin: m });
          }}
        />
        <TimeField
          label="Ends"
          name="blockEnd"
          value={block.endMin}
          disabled={locked}
          onCommit={(text) => {
            const m = parseClock(text, bounds);
            if (m === undefined) return notInDay(bounds);
            if (m <= block.startMin) return `Ends after it starts (${clockLabel(block.startMin)}).`;
            onChange({ ...block, endMin: m });
          }}
        />
      </div>
      <p className="text-muted text-sm">{formatMinutes(duration(block))}</p>
      {info && info.sessions.length > 0 && (
        <p className="text-sm">
          {info.sessions.length} session{info.sessions.length > 1 ? "s" : ""},{" "}
          {formatMinutes(info.sessions.reduce((s, x) => s + (x.loggedMinutes ?? 0), 0))} logged
        </p>
      )}
      {block.eventId && (
        <p className="text-muted text-sm" data-testid="from-timetable">
          From your imported timetable. Updating the timetable moves this block, unless you change
          it here.
        </p>
      )}
      {!locked && !block.eventId && (
        <RepeatSection
          key={`${block.id ?? ""}${rule?.id ?? ""}`}
          date={plan.date}
          block={block}
          rule={rule}
          beforeSave={beforeSave}
        />
      )}
      {locked ? (
        <p className="text-muted text-sm">
          {plan.editable
            ? "Before the re-plan point, so it stays as planned."
            : "This plan is read-only."}
        </p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {canStart && (
            <button type="button" className="btn btn-primary" onClick={onStart}>
              Start session <kbd>S</kbd>
            </button>
          )}
          <button type="button" className="btn btn-danger" onClick={onDelete}>
            {rule ? "Delete this day" : "Delete"} <kbd>{keyLabel("Del")}</kbd>
          </button>
          {rule && (
            <button type="button" className="btn btn-danger" onClick={onDeleteLater}>
              Delete this and later
            </button>
          )}
        </div>
      )}
    </div>
  );
}

const notInDay = (b: Bounds) =>
  `Not a time in this day: ${clockLabel(b.start)} to ${clockLabel(b.end)}, like 9:30.`;

/** A time typed as text, applied on Enter or leaving the field; a refused one stays on
 * screen, marked, with the reason (plan 2.9). */
export function TimeField({
  label,
  name,
  value,
  disabled,
  onCommit,
}: {
  label: string;
  name: string;
  value: number;
  disabled: boolean;
  /** Applies the text; returns why it can't, if it can't. */
  onCommit: (text: string) => string | undefined;
}) {
  const [text, setText] = useState(clockLabel(value));
  const [seen, setSeen] = useState(value);
  const [problem, setProblem] = useState<string>();
  if (seen !== value) {
    setSeen(value);
    setText(clockLabel(value));
    setProblem(undefined);
  }
  return (
    <label className="grid gap-1.5 text-sm">
      {label}
      <input
        name={name}
        className={`field ${problem ? "border-alert" : ""}`}
        value={text}
        disabled={disabled}
        aria-invalid={problem !== undefined || undefined}
        aria-describedby={problem ? `${name}-problem` : undefined}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => setProblem(text === clockLabel(value) ? undefined : onCommit(text))}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      />
      {problem && (
        <span id={`${name}-problem`} className="text-alert text-xs">
          {problem}
        </span>
      )}
    </label>
  );
}

export function DaySummary({
  plan,
  drafts,
  rules,
  onStopRule,
  onOpenTimetable,
  onFill,
  move,
  onMove,
  onLeave,
}: {
  plan: DayPlan;
  drafts: Draft[];
  rules: Recurring[];
  /** Put a deep block in a free stretch. */
  onFill: (stretch: Bounds) => void;
  /** A move that makes room for a long block, if one does (D52). */
  move: Move | undefined;
  onMove: (move: Move) => void;
  /** Don't suggest moving this block again. */
  onLeave: (move: Move) => void;
  onStopRule: (rule: Recurring) => void;
  onOpenTimetable: () => void;
}) {
  const t = totals(drafts);
  // Still repeating from today on.
  const active = rules.filter((r) => !r.endsOn || r.endsOn >= plan.today);
  const free = plan.editable ? freeStretches(drafts, plan.nowMin) : [];
  return (
    <div className="grid gap-5">
      <dl className="grid grid-cols-2 gap-y-2 text-sm">
        {KINDS.map((k) => (
          <div key={k} className="contents">
            <dt className="text-muted">{KIND_LABEL[k]}</dt>
            <dd data-testid={`total-${k}`}>{formatMinutes(t[k])}</dd>
          </div>
        ))}
        <dt className="text-muted">Re-plans today</dt>
        <dd data-testid="replans-day">{plan.replansDay}</dd>
        <dt className="text-muted">This week</dt>
        <dd data-testid="replans-week">{plan.replansWeek}</dd>
      </dl>
      {free.length > 0 && (
        <section aria-labelledby="free-heading" className="grid gap-2 text-sm">
          <h2 id="free-heading" className="text-sm">
            Free before your last block
          </h2>
          <ul className="grid gap-1" data-testid="free">
            {free.map((f) => (
              <li key={f.start} className="flex items-baseline justify-between gap-2">
                <span>
                  {clockLabel(f.start)}–{clockLabel(f.end)}{" "}
                  <span className="text-muted">{formatMinutes(f.end - f.start)}</span>
                </span>
                <LinkButton
                  tone="deep"
                  aria-label={`Use ${clockLabel(f.start)}–${clockLabel(f.end)} for a deep block`}
                  onClick={() => onFill(f)}
                >
                  Use
                </LinkButton>
              </li>
            ))}
          </ul>
        </section>
      )}
      {move && (
        <section aria-labelledby="move-heading" className="grid gap-2 text-sm" data-testid="move">
          <h2 id="move-heading" className="text-sm">
            Room for one more long block
          </h2>
          <p>
            Move{" "}
            {move.block.title
              ? `“${move.block.title}”`
              : `the ${KIND_LABEL[move.block.kind].toLowerCase()} block`}{" "}
            from {clockLabel(move.block.startMin)} to {clockLabel(move.to)}, and{" "}
            {clockLabel(move.frees.start)}–{clockLabel(move.frees.end)} is free in one piece: room
            for one more block of {formatMinutes(LONGEST_FILL)}.
            {move.block.kind === "commitment" && " This changes only your plan here."}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn px-2.5 py-1" onClick={() => onMove(move)}>
              Move it
            </button>
            <button type="button" className="btn px-2.5 py-1" onClick={() => onLeave(move)}>
              Leave it there
            </button>
          </div>
        </section>
      )}
      {active.length > 0 && (
        <section aria-label="Repeating blocks" className="grid gap-2 text-sm">
          <h2 className="text-sm">Repeating</h2>
          <ul className="grid gap-2.5">
            {active.map((r) => (
              <li key={r.id} className="grid gap-0.5" data-testid="rule">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="min-w-0 truncate">
                    {r.title || KIND_LABEL[r.kind]}{" "}
                    <span className="text-muted">
                      {clockLabel(r.startMin)}–{clockLabel(r.endMin)}
                    </span>
                  </span>
                  <LinkButton
                    title="Stop after today: upcoming copies you haven't changed go"
                    className="shrink-0"
                    onClick={() => onStopRule(r)}
                  >
                    Stop
                  </LinkButton>
                </span>
                <span className="text-muted">{describeRule(r)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="text-muted grid gap-1.5 text-sm">
        <p>
          Drag on the timeline to add a block. Drag a block to move it, its bottom edge to resize
          it.
        </p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
          {shortcutRows("plan").map(
            (s) =>
              s.panel && (
                <div key={s.show} className="contents">
                  <dt>
                    <kbd>{keyLabel(s.show)}</kbd>
                  </dt>
                  <dd>{s.panel}</dd>
                </div>
              ),
          )}
        </dl>
        <p className="mt-2">
          Meetings or lectures in a calendar?{" "}
          <LinkButton tone="ink" onClick={onOpenTimetable}>
            Import your calendar
          </LinkButton>
        </p>
      </div>
    </div>
  );
}
