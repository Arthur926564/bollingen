// Calendar days as `YYYY-MM-DD` (D4), without a time zone, and their names.

/** ISO order: index 0 is weekday number 1. */
export const WEEKDAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
] as const;

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

const short = (name: string | undefined) => (name ?? "").slice(0, 3);

/** "Mon" to "Sun", in the same order. */
export const WEEKDAY_SHORT = WEEKDAYS.map(short);

/** Parse YYYY-MM-DD as a calendar date; `weekday` is ISO, 1 = Monday. */
export function parseDate(iso: string): { y: number; m: number; d: number; weekday: number } {
  const [y = 0, m = 1, d = 1] = iso.split("-").map(Number);
  return { y, m, d, weekday: ((new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7) + 1 };
}

/** ISO weekday of a date, 1 = Monday. */
export function isoWeekday(iso: string): number {
  return parseDate(iso).weekday;
}

/** `iso` moved by `days`. */
export function addDays(iso: string, days: number): string {
  const { y, m, d } = parseDate(iso);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** "Tue" */
export function weekdayShort(iso: string): string {
  return short(WEEKDAYS[isoWeekday(iso) - 1]);
}

/** "Dec", for month 12. */
export function monthShort(month: number): string {
  return short(MONTHS[month - 1]);
}

/** "Sunday at 04:00": when a day closed by the shutdown opens again. */
export function opensAgain(s: { tomorrowDate: string; dayStartHour: number }): string {
  const hour = String(s.dayStartHour).padStart(2, "0");
  return `${WEEKDAYS[isoWeekday(s.tomorrowDate) - 1]} at ${hour}:00`;
}

/** "Tue 1", where the month is said nearby. */
export function weekdayAndDay(iso: string): string {
  return `${weekdayShort(iso)} ${parseDate(iso).d}`;
}

/** "Tue 1 Dec" */
export function shortDate(iso: string): string {
  return `${weekdayAndDay(iso)} ${monthShort(parseDate(iso).m)}`;
}

/** "Tue 1 Dec 2026" */
export function shortDateYear(iso: string): string {
  return `${shortDate(iso)} ${parseDate(iso).y}`;
}

/** "Tuesday 1 December" */
export function longDate(iso: string): string {
  const { m, d, weekday } = parseDate(iso);
  return `${WEEKDAYS[weekday - 1]} ${d} ${MONTHS[m - 1]}`;
}
