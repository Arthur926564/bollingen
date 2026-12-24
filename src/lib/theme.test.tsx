import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { callsTo, changed, reply, resetApi, settle } from "../test/api";
import { settings } from "../test/fixtures";
import { startTheme, useTheme } from "./theme";

vi.mock("./api", async () => ({ api: (await import("../test/api")).fakeApi }));

const shown = () => document.documentElement.dataset.theme;
/** The system's preference, which the test can flip. */
let system: { matches: boolean; flip: (dark: boolean) => void };

beforeEach(() => {
  const listeners: (() => void)[] = [];
  const query = {
    matches: false,
    addEventListener: (_: string, l: () => void) => listeners.push(l),
  };
  system = {
    ...query,
    flip: (dark) => {
      query.matches = dark;
      listeners.forEach((l) => l());
    },
  };
  vi.stubGlobal("matchMedia", () => query);
});
afterEach(() => {
  cleanup();
  resetApi();
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("the theme", () => {
  it("follows the system until you choose, and again once you choose System", async () => {
    startTheme();
    expect(shown()).toBe("light");
    system.flip(true);
    expect(shown()).toBe("dark");

    reply("getSettings", settings({ theme: "light" }));
    const { result } = renderHook(() => useTheme());
    await settle();
    expect(shown()).toBe("light");
    system.flip(false);
    system.flip(true);
    expect(shown()).toBe("light");

    await act(() => result.current.choose("system"));
    expect(shown()).toBe("dark");
    expect(callsTo("updateSettings")).toEqual([[{ theme: "system" }]]);
  });

  it("starts with the theme used last, and follows a change made elsewhere", async () => {
    localStorage.setItem("bollingen.theme", "dark");
    startTheme();
    expect(shown()).toBe("dark");
    reply("getSettings", settings({ theme: "light" }));
    renderHook(() => useTheme());
    await changed("settings");
    expect(shown()).toBe("light");
  });
});
