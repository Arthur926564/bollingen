import { describe, expect, it } from "vitest";
import type { FocusContext } from "../bindings/FocusContext";
import { contextLines } from "./focus";
import { WELCOME_BACK } from "./scoreboard";

const empty: FocusContext = { welcomeBack: null, lengthHistory: null };

describe("contextLines", () => {
  it("is empty without context or anything to say", () => {
    expect(contextLines(undefined)).toEqual([]);
    expect(contextLines(empty)).toEqual([]);
  });

  it("welcomes you back", () => {
    expect(contextLines({ ...empty, welcomeBack: { returned: false } })).toEqual([
      { key: "welcome", text: WELCOME_BACK },
    ]);
  });
});
