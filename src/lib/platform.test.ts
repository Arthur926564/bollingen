import { describe, expect, it } from "vitest";
import { keyLabel, toPlatform } from "./platform";

describe("platform", () => {
  it("reads the value the shell sets, Linux otherwise", () => {
    expect(toPlatform("macos")).toBe("macos");
    expect(toPlatform("windows")).toBe("windows");
    expect(toPlatform("linux")).toBe("linux");
    expect(toPlatform("freebsd")).toBe("linux");
    expect(toPlatform(undefined)).toBe("linux");
  });

  it("writes keys the Mac way on a Mac only", () => {
    expect(keyLabel("Ctrl Enter", "macos")).toBe("⌘ Enter");
    expect(keyLabel("Alt 1–7", "macos")).toBe("⌥ 1–7");
    expect(keyLabel("Shift ↑↓", "macos")).toBe("⇧ ↑↓");
    expect(keyLabel("Del", "macos")).toBe("⌫");
    expect(keyLabel("Alt+3", "macos")).toBe("⌥3");
    expect(keyLabel("Alt+3", "windows")).toBe("Alt+3");
    expect(keyLabel("+", "macos")).toBe("+");
    expect(keyLabel("Ctrl++", "macos")).toBe("⌘+");
    expect(keyLabel("J K", "macos")).toBe("J K");
    expect(keyLabel("Ctrl Enter", "windows")).toBe("Ctrl Enter");
    expect(keyLabel("Alt ↑↓", "linux")).toBe("Alt ↑↓");
  });
});
