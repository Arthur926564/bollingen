import { describe, expect, it } from "vitest";
import type { Draft } from "../bindings/Draft";
import { hoursShown, linesIn } from "./week";

const day = (...times: [number, number][]) => ({
  blocks: times.map(([startMin, endMin]): Draft => ({ kind: "deep", title: "", startMin, endMin })),
});

describe("hoursShown", () => {
  it("is a working day, however little is planned", () => {
    expect(hoursShown([])).toEqual({ start: 480, end: 1080 });
    expect(hoursShown([day([540, 600]), day()])).toEqual({ start: 480, end: 1080 });
  });

  it("widens to whole hours for an early or a late block, past midnight too", () => {
    expect(hoursShown([day([405, 450]), day([1200, 1290])])).toEqual({ start: 360, end: 1320 });
    expect(hoursShown([day([1380, 1530])])).toEqual({ start: 480, end: 1560 });
  });
});

describe("linesIn", () => {
  it("gives the title half an hour, and the times an hour", () => {
    expect([15, 20, 25, 30, 45, 50, 60].map(linesIn)).toEqual([0, 0, 1, 1, 1, 2, 2]);
  });
});
