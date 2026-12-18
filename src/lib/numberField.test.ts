import { describe, expect, it } from "vitest";
import { numberProblem, parseNumberField } from "./numberField";

describe("parseNumberField", () => {
  it("accepts what the browser accepts", () => {
    expect(parseNumberField("45", { min: 1, max: 720 })).toBe(45);
    expect(parseNumberField(" 2.5 ", { min: 0.5, max: 100, step: 0.5 })).toBe(2.5);
    expect(parseNumberField("45", { min: 15, step: 15 })).toBe(45);
    expect(parseNumberField("0", { min: 0 })).toBe(0);
  });

  it("rejects empty, half typed, out of range and off step text", () => {
    expect(parseNumberField("")).toBeUndefined();
    expect(parseNumberField("-")).toBeUndefined();
    expect(parseNumberField("1e")).toBeUndefined();
    expect(parseNumberField("0", { min: 1 })).toBeUndefined();
    expect(parseNumberField("721", { max: 720 })).toBeUndefined();
    expect(parseNumberField("2.25", { min: 0.5, step: 0.5 })).toBeUndefined();
    expect(parseNumberField("20", { min: 15, step: 15 })).toBeUndefined();
    expect(parseNumberField("4.5")).toBeUndefined();
  });
});

describe("numberProblem", () => {
  it("says what is wrong, and nothing when all is well", () => {
    expect(numberProblem("30", { min: 1 })).toBeUndefined();
    expect(numberProblem("")).toBe("Enter a number.");
    expect(numberProblem("0", { min: 1 })).toBe("At least 1.");
    expect(numberProblem("800", { max: 720 })).toBe("At most 720.");
    expect(numberProblem("1.5")).toBe("A whole number.");
    expect(numberProblem("20", { min: 15, step: 15 })).toBe("In steps of 15.");
  });
});
