import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OpenSession } from "../../bindings/OpenSession";
import { keepFocusOffClickedButtons } from "../../lib/nav";
import { RunningSession, type SessionControls } from "./RunningSession";

const open: OpenSession = {
  session: {
    id: "s1",
    intention: "Write the chapter",
    location: "",
    rules: "",
    plannedMinutes: 50,
    localDate: "2026-12-18",
    startedAt: 0,
    endedAt: null,
    status: "running",
    lastSeenAt: 0,
    interrupted: false,
    endNotifiedAt: null,
    focusedMs: null,
    loggedAt: null,
    loggedMinutes: null,
    quality: null,
    accomplished: "",
    distractionNotes: "",
    planBlockKey: null,
    nextStep: "",
    createdAt: 0,
    updatedAt: 0,
    deletedAt: null,
  },
  focusedMs: 0,
  asOf: Date.now(),
  distractionCount: 0,
  pauseNote: null,
  openPauseNote: null,
  pausedAt: null,
};

function setup() {
  const controls: SessionControls = {
    toggle: vi.fn(() => Promise.resolve()),
    end: vi.fn(() => Promise.resolve()),
    distraction: vi.fn(() => Promise.resolve()),
    mini: vi.fn(() => Promise.resolve()),
    pauseNote: vi.fn(() => Promise.resolve()),
  };
  render(
    <RunningSession
      open={open}
      controls={controls}
      endRequested={false}
      onEndRequestSeen={() => {}}
    />,
  );
  return controls;
}

describe("RunningSession keys", () => {
  let uninstall: () => void;
  beforeEach(() => {
    vi.useFakeTimers();
    uninstall = keepFocusOffClickedButtons(document); // as main.tsx does
  });
  afterEach(() => {
    uninstall();
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("binds its key listeners once, however often the clock re-renders it (plan 2.7)", () => {
    const add = vi.spyOn(window, "addEventListener");
    setup();
    const bound = () => add.mock.calls.filter(([type]) => type === "keydown").length;
    const atFirst = bound();
    expect(atFirst).toBeGreaterThan(0);
    act(() => vi.advanceTimersByTime(5000));
    expect(bound()).toBe(atFirst);
  });

  it("Space pauses after a click on Urge resisted: the click leaves no focus (plan 2.6)", () => {
    const controls = setup();
    const urge = screen.getByTestId("distraction");
    const pressed = fireEvent.mouseDown(urge);
    // A press the page didn't cancel focuses the button in a browser (jsdom doesn't).
    if (pressed) urge.focus();
    fireEvent.click(urge);
    expect(controls.distraction).toHaveBeenCalledTimes(1);
    // To whatever has the focus, as the browser would: the button, had the click taken it.
    fireEvent.keyDown(document.activeElement ?? document.body, { key: " " });
    expect(controls.toggle).toHaveBeenCalledTimes(1);
  });

  it("Enter on a keyboard-focused Keep going keeps going, and never ends the session", () => {
    const controls = setup();
    fireEvent.keyDown(document.body, { key: "e" });
    const keep = screen.getByRole("button", { name: /Keep going/ });
    keep.focus();
    fireEvent.keyDown(keep, { key: "Enter" });
    expect(controls.end).not.toHaveBeenCalled();
    fireEvent.click(keep); // what the browser does with Enter on a focused button
    // The row is replaced, not reused: the focus is gone, so E then Enter ends.
    expect(document.activeElement?.tagName).not.toBe("BUTTON");
    fireEvent.keyDown(document.body, { key: "e" });
    fireEvent.keyDown(document.body, { key: "Enter" });
    expect(controls.end).toHaveBeenCalledWith(false);
  });
});
