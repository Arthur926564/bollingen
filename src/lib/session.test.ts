import { describe, expect, it } from "vitest";
import type { OpenSession } from "../bindings/OpenSession";
import {
  countedLine,
  feltLabel,
  formatClock,
  formatMinutes,
  liveFocusedMs,
  minutesLeft,
  remainingMs,
  sameWork,
  sessionProgress,
  showsNextStep,
  timerMinutes,
} from "./session";

const open = (status: "running" | "paused", focusedMs: number): OpenSession =>
  ({
    session: { status, plannedMinutes: 50 },
    focusedMs,
    asOf: 1_000,
    distractionCount: 0,
  }) as unknown as OpenSession;

describe("session timing", () => {
  it("extrapolates only while running", () => {
    expect(liveFocusedMs(open("running", 60_000), 11_000)).toBe(70_000);
    expect(liveFocusedMs(open("paused", 60_000), 11_000)).toBe(60_000);
    expect(liveFocusedMs(open("running", 60_000), 0)).toBe(60_000);
  });

  it("counts down then into overtime", () => {
    expect(remainingMs(open("running", 0), 1_000)).toBe(50 * 60_000);
    expect(remainingMs(open("paused", 51 * 60_000), 1_000)).toBe(-60_000);
  });
});

describe("formatting", () => {
  it("formats clocks", () => {
    expect(formatClock(50 * 60_000)).toBe("50:00");
    expect(formatClock(1)).toBe("00:01");
    expect(formatClock(0)).toBe("00:00");
    expect(formatClock(-65_000)).toBe("+01:05");
    expect(formatClock(90 * 60_000)).toBe("1:30:00");
  });

  it("formats minutes", () => {
    expect(formatMinutes(0)).toBe("0 min");
    expect(formatMinutes(40)).toBe("40 min");
    expect(formatMinutes(120)).toBe("2 h");
    expect(formatMinutes(85)).toBe("1 h 25 min");
  });
});

describe("minutes left", () => {
  it("never shows seconds", () => {
    expect(minutesLeft(42 * 60_000)).toEqual({ minutes: 42, state: "left" });
    expect(minutesLeft(41 * 60_000 + 1)).toEqual({ minutes: 42, state: "left" });
    expect(minutesLeft(1_000)).toEqual({ minutes: 1, state: "left" });
    expect(minutesLeft(0)).toEqual({ minutes: 0, state: "up" });
    expect(minutesLeft(-59_000)).toEqual({ minutes: 0, state: "up" });
    expect(minutesLeft(-3 * 60_000)).toEqual({ minutes: 3, state: "over" });
  });
});

describe("session progress", () => {
  it("runs from 0 to 1 and stays there in overtime", () => {
    expect(sessionProgress(open("paused", 0), 5_000)).toBe(0);
    expect(sessionProgress(open("paused", 25 * 60_000), 5_000)).toBe(0.5);
    expect(sessionProgress(open("running", 25 * 60_000), 1_000 + 25 * 60_000)).toBe(1);
    expect(sessionProgress(open("running", 60 * 60_000), 1_000)).toBe(1);
  });
});

describe("timer and counted minutes", () => {
  const s = (focusedMs: number | null, loggedMinutes: number | null) => ({
    focusedMs,
    loggedMinutes,
  });

  it("rounds the timer down, as the log form does", () => {
    expect(timerMinutes(s(62 * 60_000 + 59_999, null))).toBe(62);
    expect(timerMinutes(s(59_999, null))).toBe(0);
    expect(timerMinutes(s(null, null))).toBeNull();
  });

  it("shows the timer only when you counted something else", () => {
    expect(countedLine(s(62 * 60_000, null))).toBe("Not logged");
    expect(countedLine(s(62 * 60_000 + 30_000, 62))).toBe("1 h 2 min");
    expect(countedLine(s(62 * 60_000, 75))).toBe("1 h 15 min counted · timer 62");
    expect(countedLine(s(62 * 60_000, 0))).toBe("0 min counted · timer 62");
    expect(countedLine(s(null, 30))).toBe("30 min");
  });

  it("labels the rating as a feeling", () => {
    expect(feltLabel(4)).toBe("felt 4/5");
    expect(feltLabel(null)).toBeNull();
  });
});

describe("next step", () => {
  const ended = (status: "completed" | "abandoned", timerMin: number, plannedMinutes: number) => ({
    session: { status, focusedMs: timerMin * 60_000, plannedMinutes },
  });

  it("opens the field when the session stopped before its plan", () => {
    expect(showsNextStep(ended("abandoned", 80, 50))).toBe(true);
    expect(showsNextStep(ended("completed", 49, 50))).toBe(true);
    expect(showsNextStep(ended("completed", 50, 50))).toBe(false);
    expect(showsNextStep(ended("completed", 70, 50))).toBe(false);
  });

  it("matches the same work loosely", () => {
    expect(sameWork(" Thesis: Chapter 3 ", "thesis: chapter 3")).toBe(true);
    expect(sameWork("Thesis", "Thesis notes")).toBe(false);
  });
});
