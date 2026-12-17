import { describe, expect, it } from "vitest";
import type { FocusContext } from "../bindings/FocusContext";
import { contextLines, lengthsLine, MAX_CONTEXT_LINES, pickUpLine } from "./focus";
import { WELCOME_BACK } from "./scoreboard";

const empty: FocusContext = { welcomeBack: null, lengthHistory: null, plan: null, pickUp: null };

describe("contextLines", () => {
  it("is empty without context or anything to say", () => {
    expect(contextLines(undefined)).toEqual([]);
    expect(contextLines(empty)).toEqual([]);
  });

  it("welcomes you back", () => {
    expect(contextLines({ ...empty, welcomeBack: { returned: false } })).toEqual([
      { key: "welcome", text: WELCOME_BACK },
    ]);
  });
});

describe("lengthsLine", () => {
  it("states planned and timer medians", () => {
    expect(lengthsLine({ count: 10, plannedMedian: 90, timerMedian: 68 })).toBe(
      "Your last 10 sessions started here: planned 1 h 30 min, timer 1 h 8 min (medians).",
    );
  });

  it("comes before the welcome line, within the cap", () => {
    const lines = contextLines({
      ...empty,
      welcomeBack: { returned: false },
      lengthHistory: { count: 5, plannedMedian: 50, timerMedian: 50 },
    });
    expect(lines.map((l) => l.key)).toEqual(["lengths", "welcome"]);
    expect(lines.length).toBeLessThanOrEqual(MAX_CONTEXT_LINES);
  });
});

describe("the plan line", () => {
  it("shows this week's plan first", () => {
    const lines = contextLines({
      welcomeBack: { returned: false },
      lengthHistory: { count: 5, plannedMedian: 50, timerMedian: 50 },
      plan: { planIf: "it's 14:00", planThen: "note the urge" },
      pickUp: null,
    });
    expect(lines.map((l) => l.key)).toEqual(["plan", "lengths", "welcome"]);
    expect(lines[0]?.text).toBe("This week's plan: If it's 14:00, then I'll note the urge.");
  });
});

describe("pick up", () => {
  const pickUp = { localDate: "2026-12-01", intention: "Thesis", nextStep: "the base case" };

  it("says where you stopped and offers to continue", () => {
    expect(pickUpLine(pickUp)).toBe("Last time (Tue 1 Dec), Thesis: the base case");
    const [first] = contextLines({ ...empty, pickUp });
    expect(first?.fill).toEqual({ intention: "Thesis" });
  });

  it("comes first, and caps the lines at three", () => {
    const lines = contextLines({
      welcomeBack: { returned: false },
      lengthHistory: { count: 5, plannedMedian: 50, timerMedian: 50 },
      plan: { planIf: "it's 14:00", planThen: "note the urge" },
      pickUp,
    });
    expect(lines.map((l) => l.key)).toEqual(["pick-up", "plan", "lengths"]);
  });
});
