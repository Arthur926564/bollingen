import { describe, expect, it } from "vitest";
import type { FocusContext } from "../bindings/FocusContext";
import { contextLines, lengthsLine, pickUpLine } from "./focus";
import { WELCOME_BACK } from "./scoreboard";

// Which lines show, in what order, and how many is the core's (focus::lines): here, only the
// wording of the lines it chose.
const empty: FocusContext = {
  welcomeBack: null,
  lengthHistory: null,
  plan: null,
  pickUp: null,
  lines: [],
};
const pickUp = { localDate: "2026-12-01", intention: "Thesis", nextStep: "the base case" };

describe("contextLines", () => {
  it("is empty without context or lines", () => {
    expect(contextLines(undefined)).toEqual([]);
    expect(contextLines(empty)).toEqual([]);
  });

  it("words the lines the core chose, in its order", () => {
    const lines = contextLines({
      welcomeBack: { returned: false },
      lengthHistory: { count: 5, plannedMedian: 50, timerMedian: 50 },
      plan: { planIf: "it's 14:00", planThen: "note the urge" },
      pickUp,
      lines: ["plan", "pickUp", "welcomeBack"],
    });
    expect(lines.map((l) => l.key)).toEqual(["plan", "pick-up", "welcome"]);
    expect(lines[0]?.text).toBe("This week's plan: If it's 14:00, then I'll note the urge.");
    expect(lines[1]?.fill).toEqual({ intention: "Thesis" });
    expect(lines[2]?.text).toBe(WELCOME_BACK);
  });
});

describe("lengthsLine", () => {
  it("states planned and timer medians", () => {
    expect(lengthsLine({ count: 10, plannedMedian: 90, timerMedian: 68 })).toBe(
      "Your last 10 sessions started here: planned 1 h 30 min, timer 1 h 8 min (medians).",
    );
  });
});

describe("pick up", () => {
  it("says where you stopped", () => {
    expect(pickUpLine(pickUp)).toBe("Last time (Tue 1 Dec), Thesis: the base case");
  });
});
