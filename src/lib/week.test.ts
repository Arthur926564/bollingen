import { describe, expect, it } from "vitest";
import type { Draft } from "../bindings/Draft";
import { hoursShown, linesIn, pxPerMin } from "./week";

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

describe("pxPerMin", () => {
  it("fills the window, and never gets too small to read", () => {
    const hours = { start: 480, end: 1080 };
    expect(pxPerMin(hours, 900)).toBe(1.5);
    expect(pxPerMin(hours, 300)).toBe(0.8);
    expect(pxPerMin(hours, -20)).toBe(0.8);
  });
});

describe("linesIn", () => {
  it("gives the title one line, then the times another", () => {
    expect([10, 15, 16, 35, 36, 200].map(linesIn)).toEqual([0, 0, 1, 1, 2, 2]);
  });
});
