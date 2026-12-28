import type { OpenSession } from "../bindings/OpenSession";
import type { LookBack } from "../bindings/LookBack";
import type { Session } from "../bindings/Session";
import { shortDate, shortDateYear } from "./dates";

/** Focus so far, extrapolated from the backend snapshot without another round trip. */
export function liveFocusedMs(open: OpenSession, nowMs: number): number {
  const running = open.session.status === "running";
  return open.focusedMs + (running ? Math.max(0, nowMs - open.asOf) : 0);
}

/** Positive while time remains; negative once the planned length is exceeded. */
export function remainingMs(open: OpenSession, nowMs: number): number {
  return open.session.plannedMinutes * 60_000 - liveFocusedMs(open, nowMs);
}

/** "mm:ss" or "h:mm:ss"; overtime is shown as "+mm:ss". Remaining time rounds up. */
export function formatClock(ms: number): string {
  const rounded = ms > 0 ? ms + 999 : ms;
  const secs = Math.floor(Math.abs(rounded) / 1000);
  const [h, m, s] = [Math.floor(secs / 3600), Math.floor(secs / 60) % 60, secs % 60];
  const pad = (n: number) => String(n).padStart(2, "0");
  const body = h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  return ms < 0 ? `+${body}` : body;
}

/** "1 h 25 min", "40 min", "0 min". */
export function formatMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/**
 * Minutes only, for the mini window: 42 left, 1 left in the last minute, then "up" for the
 * first minute past the planned length and 3 over after that.
 */
export function minutesLeft(ms: number): { minutes: number; state: "left" | "up" | "over" } {
  if (ms > 0) return { minutes: Math.ceil(ms / 60_000), state: "left" };
  const over = Math.floor(-ms / 60_000);
  return over === 0 ? { minutes: 0, state: "up" } : { minutes: over, state: "over" };
}

/** How far into the planned length the session is, 0 to 1 (overtime stays at 1). */
export function sessionProgress(open: OpenSession, nowMs: number): number {
  const planned = open.session.plannedMinutes * 60_000;
  if (planned <= 0) return 1;
  return Math.min(1, Math.max(0, liveFocusedMs(open, nowMs) / planned));
}

export const SESSION_PRESETS = [10, 25, 50, 90, 120] as const;

/** The timer's whole minutes, rounded down as the log form offers them (core: timer_minutes). */
export function timerMinutes(s: Pick<Session, "focusedMs">): number | null {
  return s.focusedMs === null ? null : Math.floor(Math.max(0, s.focusedMs) / 60_000);
}

/** "75 min counted · timer 62" when you changed the timer's minutes, "1 h 15 min · added by hand"
 * when there was none, else "1 h 15 min". */
export function countedLine(
  s: Pick<Session, "focusedMs" | "loggedMinutes" | "noTimerReason">,
): string {
  if (s.loggedMinutes === null) return "Not logged";
  const counted = s.loggedMinutes;
  if (s.noTimerReason !== null) return `${formatMinutes(counted)} · added by hand`;
  const timer = timerMinutes(s);
  if (timer === null || timer === counted) return formatMinutes(counted);
  return `${formatMinutes(counted)} counted · timer ${timer}`;
}

/** "Tue 1 Dec, 30 min": which of the sessions with the same words it is. */
export function dayAndMinutes(s: Pick<Session, "localDate" | "loggedMinutes">): string {
  const day = shortDate(s.localDate);
  return s.loggedMinutes === null ? day : `${day}, ${formatMinutes(s.loggedMinutes)}`;
}

/** "3 sessions · 4 h 20 min counted · since Tue 3 Nov 2026", and how many of them are listed. */
export function foundLine(found: LookBack): string {
  const { count, minutes, since, sessions } = found;
  if (since === null) return "Nothing found.";
  const listed = sessions.length < count ? ` · the latest ${sessions.length} are below` : "";
  return `${count} session${count === 1 ? "" : "s"} · ${formatMinutes(minutes)} counted · since ${shortDateYear(since)}${listed}`;
}

/** "felt 4/5": the rating is how the session felt, not a measurement. */
export function feltLabel(quality: number | null): string | null {
  return quality === null ? null : `felt ${quality}/5`;
}

/** Whether two intentions name the same work: trimmed, ignoring case. Mirrors core's
 * `history::same_work`, which decides what Shutdown lists as left open. */
export function sameWork(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}
