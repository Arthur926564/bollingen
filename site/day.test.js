import { describe, expect, it } from "vitest";
import {
  FILM,
  WORK,
  hits,
  SAMPLE,
  bestMove,
  canMove,
  daySays,
  dives,
  gaps,
  length,
  moveSays,
  nextPlace,
  room,
  sessions,
  spread,
} from "./day.js";

const fit = (pieces, need) => sessions(gaps(spread(pieces)), need).length;

describe("the lost hour", () => {
  it("costs nothing more until the pieces are too close together", () => {
    // The numbers the page shows before any script runs, and its claim.
    expect([1, 2, 3, 4, 6, 12].map((n) => fit(n, 90))).toEqual([4, 3, 4, 0, 0, 0]);
    expect([1, 2, 3, 4, 6, 12].map((n) => fit(n, 25))).toEqual([16, 15, 16, 15, 14, 13]);
  });

  it("leaves dives that stop six minutes short when cut in four", () => {
    const four = dives(spread(4), 90);
    expect(four.map((d) => [Math.round(d.depth), d.fits, d.short])).toEqual(
      Array.from({ length: 5 }, () => [84, 0, 6]),
    );
    expect(dives(spread(1), 90).map((d) => [d.depth, d.fits, d.short])).toEqual([
      [210, 2, 0],
      [210, 2, 0],
    ]);
    // Far from enough is not a near miss.
    expect(dives(spread(12), 90).every((d) => d.short === 0)).toBe(true);
  });

  it("is always an hour, inside the day", () => {
    for (let n = 1; n <= 12; n++) {
      const busy = spread(n);
      expect(busy.reduce((sum, [a, b]) => sum + b - a, 0)).toBeCloseTo(60);
      expect(gaps(busy)).toHaveLength(n + 1);
    }
  });
});

describe("the film", () => {
  it("shows five pieces, then none, then four", () => {
    expect(FILM.full).toHaveLength(5);
    // Every piece is hit, and no other place is left for one.
    expect(new Set(FILM.apart.flatMap(hits))).toEqual(new Set([0, 1, 2, 3, 4]));
    expect(sessions(gaps(FILM.apart.map((s) => [s, s + 15])), WORK)).toEqual([]);
    expect(sessions(gaps(FILM.together.map((s) => [s, s + 15])), WORK)).toEqual(FILM.around);
    expect(FILM.around).toEqual([0, 90, 240, 330]);
  });
});

describe("the sample day", () => {
  const day = SAMPLE;

  it("gains a session from the shortest move that helps", () => {
    expect(room(day, 90)).toBe(1);
    expect(bestMove(day, 90)).toMatchObject({ i: 0, start: 45, count: 2 });
  });

  it("has no move to offer when none helps, and never moves lunch", () => {
    expect(bestMove([{ start: 225, length: 45, fixed: true }], 90)).toBeUndefined();
    expect(bestMove([], 90)).toBeUndefined();
    // Fifteen minutes later would make room for one more, if it could move.
    const lunch = { start: 75, length: 30 };
    expect(bestMove([lunch], 90)).toMatchObject({ start: 90 });
    expect(bestMove([{ ...lunch, fixed: true }], 90)).toBeUndefined();
  });

  it("keeps meetings apart and inside the day", () => {
    expect(canMove(day, 0, 135)).toBe(true);
    expect(canMove(day, 0, 150)).toBe(false);
    expect(canMove(day, 0, -15)).toBe(false);
    expect(canMove(day, 3, 465)).toBe(false);
  });
});

it("lets the arrow keys take a meeting past the others", () => {
  // Client call: from 11:45 to 12:00, then over lunch to 13:30, and back.
  const at = (start) => SAMPLE.with(1, { ...SAMPLE[1], start });
  expect(nextPlace(SAMPLE, 1, 15)).toBe(180);
  expect(nextPlace(at(180), 1, 15)).toBe(270);
  expect(nextPlace(at(270), 1, -15)).toBe(180);
  // Nowhere left to go: it stays.
  expect(nextPlace(at(435), 1, 15)).toBe(435);
  expect(nextPlace(at(0), 1, -15)).toBe(0);
});

describe("the sentences", () => {
  it("say what the second one shows, before and after a move", () => {
    expect(daySays(SAMPLE, 90)).toBe(
      "One session of 1 h 30 min fits. The longest free stretch is 2 h.",
    );
    expect(moveSays(SAMPLE, bestMove(SAMPLE, 90), 90)).toBe(
      "Stand-up moves from 10:00 to 9:45, and two sessions of 1 h 30 min fit. Nothing got shorter.",
    );
    expect(moveSays(SAMPLE, undefined, 90)).toBe(
      "No single move makes room for another session of 1 h 30 min.",
    );
  });
});

it("words lengths", () => {
  expect([0, 25, 60, 90].map(length)).toEqual(["0 min", "25 min", "1 h", "1 h 30 min"]);
});
