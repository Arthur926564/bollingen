// The rules the core runs too, against the cases it tests (plan 3.4):
// crates/core/src/sessions/shared_rules_tests.rs reads the same file.
import { describe, expect, it } from "vitest";
import cases from "../../testdata/shared-rules.json";
import { formatClock, sameWork, timerMinutes } from "./session";

describe("shared with the core", () => {
  it("timer minutes", () => {
    for (const [focusedMs, expected] of cases.timerMinutes) {
      expect(timerMinutes({ focusedMs: focusedMs ?? null })).toBe(expected ?? null);
    }
  });

  it("same work", () => {
    for (const [a, b, expected] of cases.sameWork) {
      expect(sameWork(String(a), String(b))).toBe(expected);
    }
  });

  it("the clock", () => {
    for (const [ms, text] of cases.formatRemaining) {
      expect(formatClock(Number(ms))).toBe(text);
    }
  });
});
