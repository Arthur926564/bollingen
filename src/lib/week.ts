// Pure geometry of the week in Plan.
import type { WeekDay } from "../bindings/WeekDay";
import type { Bounds } from "./timeline";

export const WEEK_PX_PER_MIN = 0.8;

/** The hours to draw: a working day, and more where a block needs it. */
export function hoursShown(days: Pick<WeekDay, "blocks">[]): Bounds {
  const blocks = days.flatMap((d) => d.blocks);
  const start = Math.min(8 * 60, ...blocks.map((b) => b.startMin));
  const end = Math.max(18 * 60, ...blocks.map((b) => b.endMin));
  return { start: Math.floor(start / 60) * 60, end: Math.ceil(end / 60) * 60 };
}

/** How many lines of text a block this long has room for: its title, then its times. */
export function linesIn(minutes: number): 0 | 1 | 2 {
  const px = minutes * WEEK_PX_PER_MIN - 2;
  return px >= 36 ? 2 : px >= 16 ? 1 : 0;
}
