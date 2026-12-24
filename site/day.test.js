import { describe, expect, it } from "vitest";
import { bestMove, canMove, gaps, length, room, sessions, spread } from "./day.js";

const fit = (pieces, need) => sessions(gaps(spread(pieces)), need).length;

describe("the lost hour", () => {
  it("costs nothing more until the pieces are too close together", () => {
    // The numbers the page shows before any script runs, and its claim.
    expect([1, 2, 3, 4, 6, 12].map((n) => fit(n, 90))).toEqual([4, 3, 4, 0, 0, 0]);
    expect([1, 2, 3, 4, 6, 12].map((n) => fit(n, 25))).toEqual([16, 15, 16, 15, 14, 13]);
  });

  it("is always an hour, inside the day", () => {
    for (let n = 1; n <= 12; n++) {
      const busy = spread(n);
      expect(busy.reduce((sum, [a, b]) => sum + b - a, 0)).toBeCloseTo(60);
      expect(gaps(busy)).toHaveLength(n + 1);
    }
  });
});

describe("the sample day", () => {
  const day = [
    { start: 60, length: 30 },
    { start: 165, length: 45 },
    { start: 225, length: 45, fixed: true },
    { start: 330, length: 30 },
  ];

  it("gains a session from the shortest move that helps", () => {
    expect(room(day, 90)).toBe(1);
    expect(bestMove(day, 90)).toMatchObject({ i: 0, start: 45, count: 2 });
  });

  it("has no move to offer when none helps, and never moves lunch", () => {
    expect(bestMove([{ start: 225, length: 45, fixed: true }], 90)).toBeUndefined();
    expect(bestMove([], 90)).toBeUndefined();
  });

  it("keeps meetings apart and inside the day", () => {
    expect(canMove(day, 0, 135)).toBe(true);
    expect(canMove(day, 0, 150)).toBe(false);
    expect(canMove(day, 0, -15)).toBe(false);
    expect(canMove(day, 3, 465)).toBe(false);
  });
});

it("words lengths", () => {
  expect([0, 25, 60, 90].map(length)).toEqual(["0 min", "25 min", "1 h", "1 h 30 min"]);
});
