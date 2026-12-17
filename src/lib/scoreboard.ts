import type { Week } from "../bindings/Week";
import type { WeeksOnTarget } from "../bindings/WeeksOnTarget";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Parse YYYY-MM-DD as a calendar date (no time zone shift). */
export function parseDate(iso: string): { y: number; m: number; d: number; weekday: number } {
  const [y = 0, m = 1, d = 1] = iso.split("-").map(Number);
  return { y, m, d, weekday: new Date(Date.UTC(y, m - 1, d)).getUTCDay() };
}

/** "Tue 1 Dec" */
export function shortDate(iso: string): string {
  const { m, d, weekday } = parseDate(iso);
  return `${DAYS[weekday]} ${d} ${MONTHS[m - 1]}`;
}

export function weekdayShort(iso: string): string {
  return DAYS[parseDate(iso).weekday] ?? "";
}

/** "6.5 h"-style compact hours for axis-free labels. */
export function hours(minutes: number): string {
  const h = minutes / 60;
  return `${Number.isInteger(h) ? h : h.toFixed(1)} h`;
}

/** A month label for each heatmap column: only where a new month begins. */
export function monthLabels(weeks: Week[]): (string | null)[] {
  let previous = -1;
  return weeks.map((w) => {
    const month = Math.max(...w.days.map((d) => parseDate(d.date).m));
    const firstMonth = parseDate(w.days[0]?.date ?? w.start).m;
    const label = previous === -1 ? firstMonth : month;
    if (label === previous) return null;
    previous = label;
    return MONTHS[label - 1] ?? null;
  });
}

/** Share of the target reached, clamped for drawing; the text shows the real number. */
export function progress(total: number, target: number): number {
  return target > 0 ? Math.min(1, Math.max(0, total / target)) : 0;
}

const weeks = (n: number) => `${n} ${n === 1 ? "week" : "weeks"}`;

/** The run of met weeks, under the stats; nothing before the first week on target. */
export function runLine(w: WeeksOnTarget): string | null {
  if (w.longestRun === 0) return null;
  if (w.currentRun === 0) return `Longest run ${weeks(w.longestRun)}`;
  return `Current run ${weeks(w.currentRun)} · longest ${w.longestRun}`;
}

export const WELCOME_BACK = "Welcome back. Your earlier weeks stay in your record.";
