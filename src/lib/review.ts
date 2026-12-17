import type { Day } from "../bindings/Day";
import type { PlanOutcome } from "../bindings/PlanOutcome";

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

/**
 * Deep time planned in the planner next to logged time, per day, with totals. The totals leave
 * out the days ahead (their plan is `ahead`), so a review before the week ends shows no gap the
 * week hasn't had the chance to close.
 */
export function plannedVsLogged(
  days: Day[],
  planned: (number | null)[],
): { rows: PlannedRow[]; planned: number; logged: number; ahead: number; anyPlan: boolean } {
  const rows = days.map((d, i) => ({
    date: d.date,
    planned: planned[i] ?? null,
    logged: d.isFuture ? 0 : d.minutes,
    isFuture: d.isFuture,
  }));
  return {
    rows,
    planned: rows.reduce((sum, r) => sum + (r.isFuture ? 0 : (r.planned ?? 0)), 0),
    ahead: rows.reduce((sum, r) => sum + (r.isFuture ? (r.planned ?? 0) : 0), 0),
    logged: rows.reduce((sum, r) => sum + r.logged, 0),
    anyPlan: rows.some((r) => r.planned !== null),
  };
}

const clause = (s: string) => s.trim().replace(/[.\s]+$/, "");

/** "If it's 14:00 and I want chat, then I'll note the urge." With one part, that part alone. */
export function planSentence(planIf: string, planThen: string): string | null {
  const [cue, then] = [clause(planIf), clause(planThen)];
  if (cue && then) return `If ${cue}, then I'll ${then}.`;
  if (cue) return `If ${cue}.`;
  if (then) return `I'll ${then}.`;
  return null;
}

/** The plan's cue placeholder, drawn from when urges came this week. */
export function cuePlaceholder(byHour: number[]): string {
  const [busiest] = busiestHours(byHour, 1);
  return busiest
    ? `it's around ${busiest.hour} and I want to check something`
    : "I sit down for the first deep block";
}

export const OUTCOMES = [
  { value: "yes", label: "Yes", said: "happened" },
  { value: "partly", label: "Partly", said: "partly happened" },
  { value: "no", label: "No", said: "didn't happen" },
] as const;

/** "The plan before it: partly happened", for a review's history. */
export function outcomeLine(outcome: PlanOutcome): string {
  return `The plan before it: ${OUTCOMES.find((o) => o.value === outcome)?.said ?? outcome}`;
}

/**
 * The review's change, as sent: only the mode on screen, so a plan given up for free text (or
 * free text given up for a plan) doesn't quietly stay.
 */
export function changeFields(
  freeText: boolean,
  fields: { toChange: string; planIf: string; planThen: string },
): { toChange: string; planIf: string; planThen: string } {
  return freeText
    ? { toChange: fields.toChange, planIf: "", planThen: "" }
    : { toChange: "", planIf: fields.planIf, planThen: fields.planThen };
}
