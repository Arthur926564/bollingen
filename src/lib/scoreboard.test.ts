import { describe, expect, it } from "vitest";
import type { Week } from "../bindings/Week";
import { hours, monthLabels, progress, runLine, shortDate } from "./scoreboard";

const week = (start: string): Week => {
  const s = new Date(`${start}T00:00:00Z`);
  return {
    start,
    targetMinutes: 600,
    totalMinutes: 0,
    days: Array.from({ length: 7 }, (_, i) => ({
      date: new Date(s.getTime() + i * 86_400_000).toISOString().slice(0, 10),
      minutes: 0,
      level: 0,
      isFuture: false,
    })),
  };
};

describe("scoreboard helpers", () => {
  it("formats dates without time zone drift", () => {
    expect(shortDate("2026-12-01")).toBe("Tue 1 Dec");
  });

  it("formats hours", () => {
    expect(hours(600)).toBe("10 h");
    expect(hours(390)).toBe("6.5 h");
  });

  it("labels a month once, on the column where it begins", () => {
    const labels = monthLabels(["2026-11-16", "2026-11-23", "2026-11-30", "2026-12-07"].map(week));
    expect(labels).toEqual(["Nov", null, "Dec", null]);
  });

  it("clamps progress", () => {
    expect(progress(900, 600)).toBe(1);
    expect(progress(300, 600)).toBe(0.5);
    expect(progress(10, 0)).toBe(0);
  });
});

describe("runLine", () => {
  const w = (currentRun: number, longestRun: number) => ({ met: 0, of: 0, currentRun, longestRun });

  it("says nothing before the first week on target", () => {
    expect(runLine(w(0, 0))).toBeNull();
  });

  it("shows only the longest run when the current one is over", () => {
    expect(runLine(w(0, 9))).toBe("Longest run 9 weeks");
    expect(runLine(w(0, 1))).toBe("Longest run 1 week");
  });

  it("shows the current run next to the longest", () => {
    expect(runLine(w(3, 9))).toBe("Current run 3 weeks · longest 9");
    expect(runLine(w(1, 1))).toBe("Current run 1 week · longest 1");
  });
});
