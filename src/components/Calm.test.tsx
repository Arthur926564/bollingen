import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { callsTo, refuse, resetApi, settle } from "../test/api";
import { shutdownState } from "../test/fixtures";
import { Calm } from "./Calm";

vi.mock("../lib/api", async () => ({ api: (await import("../test/api")).fakeApi }));

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  cleanup();
  resetApi();
});
const done = (undoMsLeft: number) => shutdownState({ done: true, completedAt: 0, undoMsLeft });
const undo = () => screen.queryByRole("button", { name: "Undo" });

it("undoes a shutdown pressed by mistake, for as long as the core says", async () => {
  const { rerender } = render(<Calm state={done(30_000)} />);
  act(() => void vi.advanceTimersByTime(20_000));
  // Read again meanwhile, as every minute: what is left counts from there.
  rerender(<Calm state={done(10_000)} />);
  act(() => void vi.advanceTimersByTime(9_999));
  fireEvent.click(undo() as HTMLElement);
  await settle();
  expect(callsTo("shutdownUndo")).toHaveLength(1);
  act(() => void vi.advanceTimersByTime(1));
  expect(undo()).toBeNull();
});

it("then offers nothing: the day is closed", () => {
  render(<Calm state={done(0)} />);
  expect(screen.queryAllByRole("button")).toEqual([]);
  expect(screen.getByTestId("calm").textContent).toContain(
    "Bollingen opens again on Wednesday at 04:00.",
  );
});

it("says why when the undo is refused", async () => {
  refuse("shutdownUndo", "This workday is over. See you tomorrow.");
  render(<Calm state={done(30_000)} />);
  fireEvent.click(undo() as HTMLElement);
  await settle();
  expect(screen.getByRole("alert").textContent).toBe("This workday is over. See you tomorrow.");
  // With the offer, the reason goes too.
  act(() => void vi.advanceTimersByTime(30_000));
  expect(screen.queryByRole("alert")).toBeNull();
});
