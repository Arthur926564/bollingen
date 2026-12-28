import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Draft } from "../bindings/Draft";
import type { WeekDay } from "../bindings/WeekDay";
import { ErrorNote } from "../components/Page";
import { KIND_CLASS, LOCKED_CLASS } from "../components/plan/kinds";
import { ViewSwitch } from "../components/plan/ViewSwitch";
import { WeekExport } from "../components/plan/WeekExport";
import { api } from "../lib/api";
import { addDays, isoWeekday, shortDate, weekdayAndDay } from "../lib/dates";
import { formatMinutes } from "../lib/session";
import { useShortcuts } from "../lib/shortcuts";
import { KIND_LABEL, clockLabel, duration, layout, type Bounds } from "../lib/timeline";
import { useChanged } from "../lib/useChanged";
import { useEveryMinute } from "../lib/useEveryMinute";
import { useFocusHeading } from "../lib/useFocusHeading";
import { useQuery } from "../lib/useQuery";
import { hoursShown, linesIn, pxPerMin } from "../lib/week";

/** Kept free below the last hour. */
const BELOW = 40;

/** A week of plans to look at. Changing one happens in its day (D67). */
export function WeekView({
  switched = false,
  initialDate,
  onDay,
  hideTitles,
  onHideTitles,
}: {
  /** You came from the day. */
  switched?: boolean;
  /** A day of the week to show; this week without one. */
  initialDate: string | undefined;
  /** Opens a day, at `block` if one was pressed. No date is today. */
  onDay: (date: string | undefined, block?: Draft) => void;
  /** Whether an export leaves out the titles. */
  hideTitles: boolean;
  onHideTitles: (hide: boolean) => void;
}) {
  const [date, setDate] = useState(initialDate);
  const { data: week, error, reload } = useQuery(api.loadWeek, date);
  useChanged(["plan", "settings", "scoreboard"], reload);
  useEveryMinute(reload);

  const page = useRef<HTMLElement>(null);
  const shown = week !== undefined;
  // The day may have been scrolled down to its afternoon.
  useEffect(() => {
    page.current?.closest("main")?.scrollTo({ top: 0 });
  }, [shown]);
  useFocusHeading("plan-title", switched && shown);

  // What the window leaves for the hours, below their headings. Measured after every render: a
  // notice above the week may have come or gone.
  const header = useRef<HTMLElement>(null);
  const hoursArea = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(0);
  useLayoutEffect(() => {
    const main = page.current?.closest("main");
    if (!main) return;
    const measure = () => {
      const top = hoursArea.current?.getBoundingClientRect().top ?? 0;
      const above = top - main.getBoundingClientRect().top + main.scrollTop;
      setRoom(Math.floor(main.clientHeight - above - BELOW));
    };
    const resized = new ResizeObserver(measure);
    resized.observe(main);
    // It grows with a message, or the export's question.
    if (header.current) resized.observe(header.current);
    measure();
    return () => resized.disconnect();
  });

  const first = week?.days[0]?.date;
  const move = (days: number) => first && setDate(addDays(first, days));
  const openDay = (day: string, block?: Draft) =>
    onDay(day === week?.today ? undefined : day, block);
  /** The day you came from, or its weekday in the week you went to. */
  const back = () => {
    if (!week || !first) return;
    const from = isoWeekday(initialDate ?? week.today);
    const day = week.days.find((d) => isoWeekday(d.date) === from);
    if (day) openDay(day.date);
  };
  useShortcuts("week", {
    day: back,
    previousWeek: () => move(-7),
    nextWeek: () => move(7),
    thisWeek: () => setDate(undefined),
  });

  if (!week || !first) return <ErrorNote message={error} />;
  const thisWeek = week.days.some((d) => d.date === week.today);
  const bounds = hoursShown(week.days);
  const scale = pxPerMin(bounds, room);
  const height = (bounds.end - bounds.start) * scale;
  const y = (min: number) => (min - bounds.start) * scale;
  const hours: number[] = [];
  for (let m = bounds.start; m <= bounds.end; m += 60) hours.push(m);

  return (
    <section ref={page} aria-labelledby="plan-title" className="px-8 pt-8 pb-10">
      <header ref={header} className="mb-4 pt-1">
        <div className="flex items-baseline justify-between gap-4">
          <h1 id="plan-title" data-testid="plan-week">
            Week of {shortDate(first)}
            {thisWeek && <span className="text-muted"> · this week</span>}
          </h1>
          <div className="flex items-baseline gap-1.5">
            <button
              type="button"
              className="btn px-2.5 py-1"
              onClick={() => move(-7)}
              aria-label="Previous week"
            >
              ←
            </button>
            {!thisWeek && (
              <button type="button" className="btn px-2.5 py-1" onClick={() => setDate(undefined)}>
                This week
              </button>
            )}
            <button
              type="button"
              className="btn px-2.5 py-1"
              onClick={() => move(7)}
              aria-label="Next week"
            >
              →
            </button>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <ViewSwitch week onSwitch={back} />
          <p data-testid="week-deep">
            Deep work planned: <strong>{formatMinutes(week.deepMinutes)}</strong>
            {week.targetMinutes !== null && ` of a ${formatMinutes(week.targetMinutes)} target`}
          </p>
          {!week.days[6]?.past && (
            <WeekExport
              key={first}
              date={first}
              hideTitles={hideTitles}
              onHideTitles={onHideTitles}
            />
          )}
        </div>
        <ErrorNote message={error} />
      </header>
      <div className="grid grid-cols-[3rem_repeat(7,minmax(0,1fr))]">
        <div aria-hidden>
          <div className="bg-paper sticky top-0 z-20 h-16" />
          <div ref={hoursArea} className="relative" style={{ height }}>
            {hours.map((m) => (
              <span
                key={m}
                // The first one below its line: above it, the headings would hide it.
                className={`text-muted absolute right-2 text-xs ${m > bounds.start ? "-translate-y-1/2" : ""}`}
                style={{ top: y(m) }}
              >
                {clockLabel(m)}
              </span>
            ))}
          </div>
        </div>
        {week.days.map((day) => (
          <DayColumn
            key={day.date}
            day={day}
            nowMin={day.date === week.today ? week.nowMin : undefined}
            bounds={bounds}
            hours={hours}
            scale={scale}
            onOpen={(block) => openDay(day.date, block)}
          />
        ))}
      </div>
    </section>
  );
}

function DayColumn({
  day,
  nowMin,
  bounds,
  hours,
  scale,
  onOpen,
}: {
  day: WeekDay;
  /** Set for today only. */
  nowMin: number | undefined;
  bounds: Bounds;
  hours: number[];
  /** Pixels a minute. */
  scale: number;
  onOpen: (block?: Draft) => void;
}) {
  const today = nowMin !== undefined;
  const deep = day.deepMinutes > 0 ? formatMinutes(day.deepMinutes) : undefined;
  const y = (min: number) => (min - bounds.start) * scale;
  const ref = (b: Draft) => String(day.blocks.indexOf(b));
  const columns = layout(day.blocks, ref);
  return (
    <section aria-label={shortDate(day.date)} data-day={day.date} className="min-w-0">
      <button
        type="button"
        className={`hover:bg-wash sticky top-0 z-20 grid h-16 w-full cursor-pointer content-center rounded-t-md px-1 text-center text-sm ${today ? "bg-wash" : "bg-paper"}`}
        aria-current={today ? "date" : undefined}
        onClick={() => onOpen()}
      >
        <span className="sr-only">
          {shortDate(day.date)}, {deep ?? "no"} deep work planned
        </span>
        <span aria-hidden className="font-medium">
          {weekdayAndDay(day.date)}
        </span>
        <span aria-hidden className={today ? "" : "text-muted"}>
          {deep ?? "–"}
        </span>
      </button>
      <ul
        className={`border-rule relative border-l ${today ? "bg-wash/40" : ""}`}
        style={{ height: (bounds.end - bounds.start) * scale }}
      >
        {hours.map((m) => (
          <li
            key={`h${m}`}
            aria-hidden
            className="border-rule/70 absolute inset-x-0 border-t"
            style={{ top: y(m) }}
          />
        ))}
        {day.blocks.map((b) => {
          const { col, cols } = columns.get(ref(b)) ?? { col: 0, cols: 1 };
          const height = duration(b) * scale - 2;
          const lines = linesIn(height);
          const title = b.title || "Untitled";
          const [from, to] = [clockLabel(b.startMin), clockLabel(b.endMin)];
          // Said in full, however little of it fits.
          const name = `${title}, ${KIND_LABEL[b.kind]}, ${from} to ${to}`;
          return (
            <li
              key={ref(b)}
              className="absolute"
              style={{
                top: y(b.startMin) + 1,
                height,
                left: `calc(3px + (100% - 6px) * ${col / cols})`,
                width: `calc((100% - 6px) / ${cols} - ${cols > 1 ? 2 : 0}px)`,
              }}
            >
              {/* No tab stop: with the keyboard, the day's own button opens it. */}
              <button
                type="button"
                tabIndex={-1}
                data-week-block
                data-kind={b.kind}
                title={name}
                className={`flex h-full w-full cursor-pointer flex-col overflow-hidden rounded px-1.5 text-left text-xs leading-4 ${lines > 1 ? "py-1" : "justify-center"} hover:brightness-[1.04] ${(day.past ? LOCKED_CLASS : KIND_CLASS)[b.kind]}`}
                onClick={() => onOpen(b)}
              >
                <span className="sr-only">{name}</span>
                {lines > 0 && (
                  <span aria-hidden className="truncate font-medium">
                    {title}
                  </span>
                )}
                {lines > 1 && (
                  // What doesn't fit goes to a second line, out of sight: the end, then the start,
                  // which can only do so after another item, as high as a line.
                  <span aria-hidden className="flex h-4 flex-wrap overflow-hidden">
                    <span className="h-4" />
                    <span>{from}</span>
                    <span>–{to}</span>
                  </span>
                )}
              </button>
            </li>
          );
        })}
        {nowMin !== undefined && nowMin >= bounds.start && nowMin <= bounds.end && (
          <li
            aria-hidden
            data-testid="now-line"
            className="border-alert pointer-events-none absolute inset-x-0 z-10 border-t-2"
            style={{ top: y(nowMin) }}
          />
        )}
      </ul>
    </section>
  );
}
