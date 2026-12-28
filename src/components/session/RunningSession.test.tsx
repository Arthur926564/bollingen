import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { keepFocusOffClickedButtons } from "../../lib/nav";
import { openSession, session } from "../../test/fixtures";
import { RunningSession, type SessionControls } from "./RunningSession";

function setup(over: Partial<SessionControls> = {}, open = openSession()) {
  const controls: SessionControls = {
    toggle: vi.fn(() => Promise.resolve()),
    end: vi.fn(() => Promise.resolve()),
    distraction: vi.fn(() => Promise.resolve()),
    mini: vi.fn(() => Promise.resolve()),
    pauseNote: vi.fn(() => Promise.resolve()),
    ...over,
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

  it("a key held down counts once", () => {
    const controls = setup();
    for (const repeat of [false, true, true]) {
      fireEvent.keyDown(document.body, { key: "d", repeat });
      // Handled all the same: the page must not scroll.
      expect(fireEvent.keyDown(document.body, { key: " ", repeat })).toBe(false);
    }
    expect(controls.distraction).toHaveBeenCalledTimes(1);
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

  it("ends early on A, and gives the mis-start line's place to an error", async () => {
    const controls = setup({ end: vi.fn(() => Promise.reject(new Error("database is locked"))) });
    fireEvent.keyDown(document.body, { key: "e" });
    expect(screen.queryByText(/^Started by mistake\?/)).not.toBeNull();
    fireEvent.keyDown(document.body, { key: "a" });
    expect(controls.end).toHaveBeenCalledWith(true);
    await act(async () => {});
    screen.getByRole("alert");
    expect(screen.queryByText(/^Started by mistake\?/)).toBeNull();
  });

  it("says what to do about a mis-start for the first five minutes, with the end choices", () => {
    const line = () => screen.queryByText(/^Started by mistake\?/);
    setup({}, openSession({ focusedMs: 5 * 60_000 - 2000 }));
    expect(line()).toBeNull();
    fireEvent.keyDown(document.body, { key: "e" });
    screen.getByRole("button", { name: /^End early/ });
    expect(line()).not.toBeNull();
    act(() => vi.advanceTimersByTime(3000));
    expect(line()).toBeNull();
  });

  it("sends a pause note again when it was refused", async () => {
    const pauseNote = vi
      .fn<SessionControls["pauseNote"]>()
      .mockRejectedValueOnce({ kind: "io", message: "disk full" })
      .mockResolvedValue(null);
    const paused = openSession({ pausedAt: 1, session: session({ status: "paused" }) });
    setup({ pauseNote }, paused);
    const note = document.querySelector("input[name=pauseNote]") as HTMLInputElement;
    fireEvent.change(note, { target: { value: "Lemma 4" } });
    await act(async () => vi.advanceTimersByTime(1000));
    expect(pauseNote).toHaveBeenCalledTimes(1);
    await act(async () => fireEvent.blur(note));
    expect(pauseNote.mock.calls).toEqual([["Lemma 4"], ["Lemma 4"]]);
    await act(async () => fireEvent.blur(note));
    expect(pauseNote).toHaveBeenCalledTimes(2);
  });
});
