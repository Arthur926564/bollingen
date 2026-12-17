import type { Day } from "../bindings/Day";

export const REVIEW_STEPS = [
  { id: "hours", label: "Hours" },
  { id: "sessions", label: "Sessions" },
  { id: "distractions", label: "Distractions" },
  { id: "reflect", label: "Reflect" },
  { id: "target", label: "Next target" },
  { id: "plan", label: "Plan deep blocks" },
] as const;

/** Hours with any urges, busiest first, as "09:00" labels. */
export function busiestHours(byHour: number[], limit = 3): { hour: string; count: number }[] {
  return byHour
    .map((count, h) => ({ hour: `${String(h).padStart(2, "0")}:00`, count }))
    .filter((x) => x.count > 0)
    .sort((a, b) => b.count - a.count || a.hour.localeCompare(b.hour))
    .slice(0, limit);
}

/** Round a target in minutes to the nearest half hour, in hours. */
export const targetHours = (minutes: number) => Math.round((minutes / 60) * 2) / 2;

export interface PlannedRow {
  date: string;
  /** Deep minutes in the day's first plan; null when the day was never planned. */
  planned: number | null;
  logged: number;
  isFuture: boolean;
}

/** Deep time planned in the planner next to logged time, per day, with totals. */
export function plannedVsLogged(
  days: Day[],
  planned: (number | null)[],
): { rows: PlannedRow[]; planned: number; logged: number; anyPlan: boolean } {
  const rows = days.map((d, i) => ({
    date: d.date,
    planned: planned[i] ?? null,
    logged: d.isFuture ? 0 : d.minutes,
    isFuture: d.isFuture,
  }));
  return {
    rows,
    planned: rows.reduce((sum, r) => sum + (r.planned ?? 0), 0),
    logged: rows.reduce((sum, r) => sum + r.logged, 0),
    anyPlan: rows.some((r) => r.planned !== null),
  };
}
