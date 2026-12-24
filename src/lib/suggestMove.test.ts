import { describe, expect, it } from "vitest";
import type { BlockKind } from "../bindings/BlockKind";
import type { Draft } from "../bindings/Draft";
import { suggestMove } from "./suggestMove";
import { freeStretches } from "./timeline";

const blk = (
  title: string,
  startMin: number,
  endMin: number,
  kind: BlockKind = "commitment",
  over: Partial<Draft> = {},
): Draft => ({ title, startMin, endMin, kind, ...over });
const none = () => false;
const says = (blocks: Draft[], now: number | null = null, stays: (b: Draft) => boolean = none) => {
  const m = suggestMove(blocks, now, stays);
  return m && [m.block.title, m.to, m.frees.start, m.frees.end];
};

// 9:00 work, 10:00 stand-up, 11:45 client call. Free: 9:30-10:00 and 10:30-11:45.
const plan = blk("Plan", 540, 570, "deep");
const standUp = blk("Stand-up", 600, 630);
const call = blk("Client call", 705, 750, "commitment", { eventId: "e" });

describe("suggestMove", () => {
  it("finds the shortest move that frees a long stretch", () => {
    // 9:45 is enough; 9:30 would free more minutes, but no second block.
    expect(says([plan, standUp, call])).toEqual(["Stand-up", 585, 615, 705]);
  });

  it("lists what it promises as free after the move", () => {
    const m = suggestMove([plan, standUp, call], null, none);
    const moved = { ...standUp, startMin: 585, endMin: 615 };
    expect(freeStretches([plan, moved, call], null)).toContainEqual(m?.frees);
  });

  it("never moves the work, a break, an imported event or a weekly commitment", () => {
    for (const fixed of [
      { ...standUp, kind: "deep" as const },
      { ...standUp, kind: "break" as const },
      { ...standUp, eventId: "e" },
      { ...standUp, recurringId: "r" },
    ])
      expect(says([plan, fixed, call])).toBeUndefined();
    for (const kind of ["shallow", "admin"] as const)
      expect(says([plan, { ...standUp, kind, recurringId: "r" }, call])).toBeDefined();
    expect(says([plan, standUp, call], null, (b) => b.title === "Stand-up")).toBeUndefined();
  });

  it("leaves what has begun, and never moves into the past", () => {
    expect(says([plan, standUp, call], 610)).toBeUndefined();
    // At 9:40 the first place left is 9:45; at 9:50 it is where it already stands.
    expect(says([plan, standUp, call], 580)).toEqual(["Stand-up", 585, 615, 705]);
    expect(says([plan, standUp, call], 590)).toBeUndefined();
    // The half of a meeting that a re-plan in the middle of it leaves.
    const halves = [
      blk("Meeting", 600, 610),
      blk("Meeting", 610, 630),
      blk("Work", 715, 800, "deep"),
      blk("Rest", 830, 840, "break"),
    ];
    expect(says(halves, 610)).toBeUndefined();
    expect(says(halves, 609)).toBeDefined();
  });

  it("says nothing when no move helps, or the day is empty", () => {
    expect(says([])).toBeUndefined();
    expect(says([], 600)).toBeUndefined();
    expect(says([standUp])).toBeUndefined();
    expect(says([plan, blk("Tutorial", 570, 600), call])).toBeUndefined();
  });

  it("never starts the day earlier than planned", () => {
    const day = [
      blk("Mail", 500, 530, "admin"),
      blk("Call", 590, 605, "commitment", { eventId: "e" }),
    ];
    // 7:45 would be a shorter move, but the day was planned from 8:20.
    expect(says(day, 454)).toEqual(["Mail", 555, 455, 555]);
  });

  it("never makes the day longer, and overlaps nothing", () => {
    // Moving Mail past the end would free 9:30-11:30.
    expect(says([plan, blk("Mail", 630, 690, "admin")])).toBeUndefined();
    // The only way out is over the lecture.
    const lecture = blk("Lecture", 570, 600, "commitment", { eventId: "e" });
    expect(
      says([plan, lecture, blk("Mail", 660, 690, "admin"), blk("Lab", 720, 840, "deep")]),
    ).toEqual(["Mail", 690, 600, 690]);
  });

  it("names the stretch that gained, not the longest one", () => {
    // Mail leaves two short gaps of 60 min for a long free afternoon that stays long enough.
    const day = [
      plan,
      blk("Mail", 630, 660, "admin"),
      blk("Work", 720, 780, "deep"),
      blk("End", 1200, 1230, "deep"),
    ];
    const m = suggestMove(day, null, none);
    expect(m?.frees.end).toBe(720);
    expect(m && m.frees.end - m.frees.start).toBeGreaterThanOrEqual(90);
  });
});
