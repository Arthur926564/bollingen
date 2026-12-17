import { describe, expect, it } from "vitest";
import { contextLines } from "./focus";
import { WELCOME_BACK } from "./scoreboard";

describe("contextLines", () => {
  it("is empty without context or anything to say", () => {
    expect(contextLines(undefined)).toEqual([]);
    expect(contextLines({ welcomeBack: null })).toEqual([]);
  });

  it("welcomes you back", () => {
    expect(contextLines({ welcomeBack: { returned: false } })).toEqual([
      { key: "welcome", text: WELCOME_BACK },
    ]);
  });
});
