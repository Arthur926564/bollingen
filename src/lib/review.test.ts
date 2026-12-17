import { describe, expect, it } from "vitest";
import {
  busiestHours,
  changeFields,
  cuePlaceholder,
  outcomeLine,
  planSentence,
  plannedVsLogged,
  targetHours,
} from "./review";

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

  it("pairs each day's plan with what was logged, and totals the days so far", () => {
    const days = [day("2026-12-07", 90), day("2026-12-08", 0), day("2026-12-09", 0, true)];
    const r = plannedVsLogged(days, [120, null, 60]);
    expect(r.rows.map((x) => [x.planned, x.logged])).toEqual([
      [120, 90],
      [null, 0],
      [60, 0],
    ]);
    expect([r.planned, r.logged, r.ahead, r.anyPlan]).toEqual([120, 90, 60, true]);
  });

  it("knows when nothing was planned in the planner", () => {
    const r = plannedVsLogged([day("2026-12-07", 45)], [null]);
    expect([r.planned, r.logged, r.anyPlan]).toEqual([0, 45, false]);
  });
});

describe("the if-then plan", () => {
  it("reads as one sentence", () => {
    expect(planSentence("it's 14:00 and I want chat", "note the urge.")).toBe(
      "If it's 14:00 and I want chat, then I'll note the urge.",
    );
    expect(planSentence("", "start at 9")).toBe("I'll start at 9.");
    expect(planSentence("  ", " ")).toBeNull();
  });

  it("suggests a cue from the busiest urge hour", () => {
    const byHour = Array.from({ length: 24 }, (_, h) => (h === 14 ? 3 : h === 10 ? 1 : 0));
    expect(cuePlaceholder(byHour)).toBe("it's around 14:00 and I want to check something");
    expect(cuePlaceholder(Array(24).fill(0))).toBe("I sit down for the first deep block");
  });
});

describe("the review's change", () => {
  const fields = { toChange: "Phone away", planIf: "it's 14:00", planThen: "close chat" };

  it("sends only the mode on screen", () => {
    expect(changeFields(true, fields)).toEqual({
      toChange: "Phone away",
      planIf: "",
      planThen: "",
    });
    expect(changeFields(false, fields)).toEqual({
      toChange: "",
      planIf: "it's 14:00",
      planThen: "close chat",
    });
  });

  it("says how the plan before went", () => {
    expect(outcomeLine("yes")).toBe("The plan before it: happened");
    expect(outcomeLine("partly")).toBe("The plan before it: partly happened");
    expect(outcomeLine("no")).toBe("The plan before it: didn't happen");
  });
});
