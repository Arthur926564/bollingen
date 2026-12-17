import { describe, expect, it } from "vitest";
import { busiestHours, targetHours, plannedVsLogged } from "./review";

describe("review helpers", () => {
  it("ranks the busiest hours", () => {
    const byHour = Array.from({ length: 24 }, () => 0);
    byHour[9] = 2;
    byHour[14] = 5;
    byHour[11] = 2;
    expect(busiestHours(byHour)).toEqual([
      { hour: "14:00", count: 5 },
      { hour: "09:00", count: 2 },
      { hour: "11:00", count: 2 },
    ]);
    expect(busiestHours(Array.from({ length: 24 }, () => 0))).toEqual([]);
  });

  it("rounds targets to half hours", () => {
    expect(targetHours(600)).toBe(10);
    expect(targetHours(620)).toBe(10.5);
  });
});

describe("plannedVsLogged", () => {
  const day = (date: string, minutes: number, isFuture = false) => ({
    date,
    minutes,
    level: 0,
    isFuture,
  });

  it("pairs each day's plan with what was logged, and totals both", () => {
    const days = [day("2026-12-07", 90), day("2026-12-08", 0), day("2026-12-09", 0, true)];
    const r = plannedVsLogged(days, [120, null, 60]);
    expect(r.rows.map((x) => [x.planned, x.logged])).toEqual([
      [120, 90],
      [null, 0],
      [60, 0],
    ]);
    expect([r.planned, r.logged, r.anyPlan]).toEqual([180, 90, true]);
  });

  it("knows when nothing was planned in the planner", () => {
    const r = plannedVsLogged([day("2026-12-07", 45)], [null]);
    expect([r.planned, r.logged, r.anyPlan]).toEqual([0, 45, false]);
  });
});
