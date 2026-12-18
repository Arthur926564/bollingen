import { describe, expect, it } from "vitest";
import { changedFields, sameValue } from "./settings";

describe("changedFields", () => {
  it("keeps only what changed, nested values compared as data", () => {
    const before = { a: 1, b: "x", c: { from: "09:00", allowed: [1, 2] } };
    expect(changedFields(before, { ...before })).toEqual({});
    expect(changedFields(before, { ...before, b: "y" })).toEqual({ b: "y" });
    const c = { from: "09:00", allowed: [1, 3] };
    expect(changedFields(before, { ...before, c })).toEqual({ c });
    expect(changedFields(before, { ...before, c: { from: "09:00", allowed: [1, 2] } })).toEqual({});
  });
});

describe("sameValue", () => {
  it("compares as data", () => {
    expect(sameValue({ a: [1] }, { a: [1] })).toBe(true);
    expect(sameValue({ a: [1] }, { a: [2] })).toBe(false);
  });
});
