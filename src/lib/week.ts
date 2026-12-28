// Pure geometry of the week in Plan.
import type { WeekDay } from "../bindings/WeekDay";
import type { Bounds } from "./timeline";

/** The least a minute gets: below it, half an hour has no room for a title. */
const LEAST_PX_PER_MIN = 0.8;

/** Pixels a minute, for `hours` to fill `room` pixels. The page scrolls when they can't. */
export function pxPerMin(hours: Bounds, room: number): number {
  return Math.max(LEAST_PX_PER_MIN, room / (hours.end - hours.start));
}

/** The hours to draw: a working day, and more where a block needs it. */
export function hoursShown(days: Pick<WeekDay, "blocks">[]): Bounds {
  const blocks = days.flatMap((d) => d.blocks);
  const start = Math.min(8 * 60, ...blocks.map((b) => b.startMin));
  const end = Math.max(18 * 60, ...blocks.map((b) => b.endMin));
  return { start: Math.floor(start / 60) * 60, end: Math.ceil(end / 60) * 60 };
}

/** How many lines of text a block this high has room for: its title, then its times. */
export function linesIn(px: number): 0 | 1 | 2 {
  return px >= 36 ? 2 : px >= 16 ? 1 : 0;
}
