import type { DayPlan } from "../bindings/DayPlan";
import type { Draft } from "../bindings/Draft";
import type { EndedSession } from "../bindings/EndedSession";
import type { Enforcement } from "../bindings/Enforcement";
import type { FocusContext } from "../bindings/FocusContext";
import type { OpenSession } from "../bindings/OpenSession";
import type { PlanBlock } from "../bindings/PlanBlock";
import type { ReviewData } from "../bindings/ReviewData";
import type { Scoreboard } from "../bindings/Scoreboard";
import type { Session } from "../bindings/Session";
import type { Settings } from "../bindings/Settings";
import type { ShutdownState } from "../bindings/ShutdownState";
import type { Week } from "../bindings/Week";
import type { WeekPlan } from "../bindings/WeekPlan";
import { addDays } from "../lib/dates";

const meta = (id: string) => ({ id, createdAt: 0, updatedAt: 0, deletedAt: null });

export const session = (over: Partial<Session> = {}): Session => ({
  ...meta("s1"),
  intention: "Write the chapter",
  location: "",
  rules: "",
  plannedMinutes: 50,
  localDate: "2026-12-08",
  startedAt: 0,
  endedAt: null,
  status: "running",
  lastSeenAt: 0,
  interrupted: false,
  endNotifiedAt: null,
  focusedMs: null,
  loggedAt: null,
  loggedMinutes: null,
  quality: null,
  accomplished: "",
  distractionNotes: "",
  planBlockKey: null,
  nextStep: "",
  noTimerReason: null,
  ...over,
});

export const openSession = (over: Partial<OpenSession> = {}): OpenSession => ({
  session: session(),
  focusedMs: 0,
  asOf: Date.now(),
  distractionCount: 0,
  pauseNote: null,
  openPauseNote: null,
  pausedAt: null,
  ...over,
});

export const endedSession = (over: Partial<EndedSession> = {}): EndedSession => ({
  session: session({ status: "completed", focusedMs: 40 * 60_000 }),
  distractionCount: 0,
  maxMinutes: 60,
  pauseNote: null,
  asksNextStep: false,
  ...over,
});

export const focusContext = (over: Partial<FocusContext> = {}): FocusContext => ({
  today: "2026-12-08",
  welcomeBack: null,
  lengthHistory: null,
  plan: null,
  pickUp: null,
  lines: [],
  ...over,
});

export const settings = (over: Partial<Settings> = {}): Settings => ({
  dayStartHour: 4,
  weekStartsOn: 1,
  defaultSessionMinutes: 90,
  hotkeyStart: "",
  hotkeyDistraction: "",
  hotkeyOpen: "",
  shutdownTime: "17:30",
  reviewWeekday: 5,
  reviewTime: "15:00",
  internetBlocks: { enabled: true, days: [1, 2], from: "09:00", to: "17:00", allowed: [] },
  miniWindow: true,
  theme: "system",
  ...over,
});

export const block = (
  id: string,
  title: string,
  startMin: number,
  endMin: number,
  over: Partial<PlanBlock> = {},
): PlanBlock => ({
  id,
  key: `key-${id}`,
  kind: "deep",
  title,
  startMin,
  endMin,
  recurringId: null,
  eventId: null,
  locked: false,
  sessions: [],
  ...over,
});

export const dayPlan = (blocks: PlanBlock[], over: Partial<DayPlan> = {}): DayPlan => ({
  date: "2026-12-08",
  today: "2026-12-08",
  nowMin: 600,
  windowStart: 240,
  windowEnd: 1680,
  editable: true,
  canReplan: blocks.length > 0,
  revisions: [{ ...meta("r1"), localDate: "2026-12-08", number: 1, replanFrom: null }],
  revisionNumber: 1,
  replanFrom: null,
  blocks,
  replansDay: 0,
  replansWeek: 0,
  ...over,
});

/** The week from `start`, with these blocks on these days. Today is Tuesday 8 December. */
export const weekPlan = (
  start = "2026-12-07",
  blocks: Record<string, Draft[]> = {},
  over: Partial<WeekPlan> = {},
): WeekPlan => {
  const today = "2026-12-08";
  const deep = (list: Draft[]) =>
    list.reduce((sum, b) => sum + (b.kind === "deep" ? b.endMin - b.startMin : 0), 0);
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(start, i);
    const its = blocks[date] ?? [];
    return { date, past: date < today, deepMinutes: deep(its), blocks: its };
  });
  return {
    today,
    nowMin: 600,
    days,
    deepMinutes: days.reduce((sum, d) => sum + d.deepMinutes, 0),
    targetMinutes: null,
    ...over,
  };
};

export const week = (start = "2026-12-07", over: Partial<Week> = {}): Week => ({
  start,
  targetMinutes: 600,
  totalMinutes: 0,
  beforeStart: false,
  days: Array.from({ length: 7 }, (_, i) => ({
    date: addDays(start, i),
    minutes: 0,
    level: 0,
    isFuture: false,
  })),
  ...over,
});

export const reviewData = (over: Partial<ReviewData> = {}): ReviewData => ({
  week: week(),
  sessions: [],
  best: null,
  worst: null,
  abandoned: 0,
  unlogged: 0,
  adjusted: 0,
  byHandMinutes: 0,
  planned: { rows: [], planned: 0, logged: 0, ahead: 0, anyPlan: false },
  change: null,
  distractions: {
    total: 0,
    byDay: Array(7).fill(0),
    byHour: Array(24).fill(0),
    sessionsWithUrges: 0,
    perDeepHour: null,
  },
  distractionNotes: [],
  nextWeekStart: "2026-12-14",
  nextWeekTarget: 600,
  nextWeek: [
    {
      date: "2026-12-14",
      deepBlocks: [{ id: "b1", title: "Proofs", startMin: 540, endMin: 630 }],
      commitments: [],
    },
  ],
  review: null,
  history: [],
  reviewWeekday: 5,
  previousPlan: null,
  ...over,
});

export const scoreboard = (over: Partial<Scoreboard> = {}): Scoreboard => ({
  today: "2026-12-08",
  todayMinutes: 0,
  goal: null,
  targetIsDefault: false,
  thisWeek: week(),
  lastWeek: week("2026-11-30"),
  weeks: { met: 0, of: 0, currentRun: 0, longestRun: 0 },
  welcomeBack: null,
  heatmap: [week()],
  ...over,
});

export const shutdownState = (over: Partial<ShutdownState> = {}): ShutdownState => ({
  date: "2026-12-08",
  items: [{ ...meta("i1"), position: 0, text: "Check the calendar" }],
  checked: [],
  done: false,
  completedAt: null,
  undoMsLeft: 0,
  tomorrowDate: "2026-12-09",
  dayStartHour: 4,
  reviewWaiting: false,
  tomorrow: [],
  openLoops: [],
  ...over,
});

export const enforcement = (over: Partial<Enforcement> = {}): Enforcement => ({
  plan: {
    decision: { active: false, reason: null, changesAt: null, inWindow: false },
    sites: [],
    apps: [],
    siteEntries: 0,
    appEntries: 0,
  },
  helper: "connected",
  sitesBlocked: false,
  stopped: [],
  error: null,
  ...over,
});
