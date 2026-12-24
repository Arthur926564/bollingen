// Pure helpers for the weekly-repeat form. The rules themselves live in the backend.
import type { Recurring } from "../bindings/Recurring";
import { WEEKDAY_SHORT, addDays, isoWeekday, parseDate, shortDate } from "./dates";

/** The last day of `weeks` weeks starting on `startsOn` (inclusive). */
export function endsOnForWeeks(startsOn: string, weeks: number): string {
  return addDays(startsOn, weeks * 7 - 1);
}

/** Whole weeks from `startsOn` to `endsOn`, rounded up: the inverse of `endsOnForWeeks`. */
export function weeksBetween(startsOn: string, endsOn: string): number {
  const ms = (iso: string) => {
    const { y, m, d } = parseDate(iso);
    return Date.UTC(y, m - 1, d);
  };
  return Math.max(1, Math.ceil((ms(endsOn) - ms(startsOn) + 86_400_000) / (7 * 86_400_000)));
}

function dayList(weekdays: number[]): string {
  const sorted = [...weekdays].sort((a, b) => a - b);
  if (sorted.join() === "1,2,3,4,5") return "weekday";
  if (sorted.length === 7) return "day";
  const names = sorted.map((d) => WEEKDAY_SHORT[d - 1] ?? "?");
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0]!;
}

/** The last day on or before `endsOn` that falls on one of `weekdays`. */
export function lastOccurrence(weekdays: number[], endsOn: string): string {
  for (let back = 0; back < 7; back++) {
    const day = addDays(endsOn, -back);
    if (weekdays.includes(isoWeekday(day))) return day;
  }
  return endsOn;
}

/** "Every Tue and Thu, until Thu 17 Dec" (the last time it happens), "Every weekday". */
export function describeRule(rule: Pick<Recurring, "weekdays" | "endsOn">): string {
  const every = `Every ${dayList(rule.weekdays)}`;
  if (!rule.endsOn) return every;
  return `${every}, until ${shortDate(lastOccurrence(rule.weekdays, rule.endsOn))}`;
}
