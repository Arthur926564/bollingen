import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StrictMode, act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReviewInput } from "../bindings/ReviewInput";
import type { ReviewData } from "../bindings/ReviewData";
import { clearDrafts } from "../lib/drafts";
import { callsTo, changed, refuse, reply, resetApi, settle } from "../test/api";
import { reviewData, week } from "../test/fixtures";
import { ReviewView } from "./ReviewView";

vi.mock("../lib/api", async () => ({ api: (await import("../test/api")).fakeApi }));

const field = (name: string) =>
  document.querySelector<HTMLInputElement>(`[name="${name}"]`) as HTMLInputElement;
const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } });
const goTo = async (label: string) => {
  fireEvent.click(screen.getByRole("button", { name: new RegExp(`\\d ${label}$`) }));
  await settle();
};
const saved = () => callsTo("saveReview") as [ReviewInput, boolean][];

beforeEach(() => reply("review", reviewData()));
afterEach(() => {
  cleanup();
  clearDrafts();
  resetApi();
});

describe("Weekly review", () => {
  it("goes through its steps with Ctrl Enter and saves what you wrote", async () => {
    render(<ReviewView onOpenWeek={() => {}} />);
    await settle();
    // With the focus on nothing, as after a click on Next.
    const next = () => fireEvent.keyDown(document.body, { key: "Enter", ctrlKey: true });
    fireEvent.keyDown(document.body, { key: "Enter", ctrlKey: true, repeat: true });
    for (let i = 0; i < 3; i++) next();
    type("wentWell", "Phone in the other room");
    type("planIf", "it's 14:00");
    type("planThen", "close the door");
    fireEvent.keyDown(field("planThen"), { key: "Enter", ctrlKey: true });
    type("nextTarget", "12");
    next();
    next(); // The last step: completing stays a click.
    expect(saved().every(([, complete]) => !complete)).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Complete review" }));
    await settle();
    expect(saved().at(-1)).toEqual([
      {
        weekStart: "2026-12-07",
        wentWell: "Phone in the other room",
        nextTargetMinutes: 720,
        change: { kind: "plan", planIf: "it's 14:00", planThen: "close the door" },
        previousPlanOutcome: undefined,
      },
      true,
    ]);
  });

  it("says how much of the week no timer measured, if any", async () => {
    render(<ReviewView onOpenWeek={() => {}} />);
    await settle();
    expect(screen.queryByTestId("by-hand")).toBeNull();
    cleanup();
    reply("review", reviewData({ byHandMinutes: 90 }));
    render(<ReviewView onOpenWeek={() => {}} />);
    await settle();
    expect(screen.getByTestId("by-hand").textContent).toBe(
      "1 h 30 min of this was added by hand: no timer measured it.",
    );
  });

  it("compares nothing in a week before you started", async () => {
    reply("review", reviewData({ week: week("2026-12-07", { beforeStart: true }) }));
    render(<ReviewView onOpenWeek={() => {}} />);
    await settle();
    expect(screen.getByText("Nothing logged yet, so nothing to compare.")).toBeTruthy();
    await goTo("Next target");
    expect(field("nextTarget")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/against a|under the target|of 10 h/);
  });

  it("lists earlier reviews, with the target only if something was logged", async () => {
    const { review } = reviewData();
    const earlier = { ...review, wentWell: "", toChange: "", planIf: "", planThen: "" };
    const history = [
      { ...earlier, id: "a", weekStart: "2026-11-30", loggedMinutes: 300, targetMinutes: 600 },
      { ...earlier, id: "b", weekStart: "2026-11-23", loggedMinutes: 0, targetMinutes: 600 },
    ] as ReviewData["history"];
    reply("review", reviewData({ history }));
    render(<ReviewView onOpenWeek={() => {}} />);
    await settle();
    const lines = screen.getAllByText(/^Week of .*:/).map((p) => p.textContent);
    expect(lines).toEqual(["Week of Mon 30 Nov: 5 h of 10 h", "Week of Mon 23 Nov: 0 min"]);
  });

  it("saves when you leave the page, and only if you wrote something", async () => {
    const first = render(<ReviewView onOpenWeek={() => {}} />, { wrapper: StrictMode });
    await settle();
    first.unmount();
    expect(saved()).toHaveLength(0);

    const second = render(<ReviewView onOpenWeek={() => {}} />);
    await settle();
    await goTo("Reflect");
    const before = saved().length;
    type("wentWell", "Mornings");
    second.unmount();
    expect(saved()).toHaveLength(before + 1);
    expect(saved().at(-1)).toMatchObject([{ wentWell: "Mornings" }, false]);
  });

  it("keeps the draft if saving on the way out fails", async () => {
    refuse("saveReview", "disk full");
    const first = render(<ReviewView onOpenWeek={() => {}} />);
    await settle();
    await goTo("Reflect");
    type("wentWell", "Mornings");
    first.unmount();
    await settle();
    render(<ReviewView onOpenWeek={() => {}} />);
    await settle();
    // On the step you left, with your words.
    expect(field("wentWell").value).toBe("Mornings");
  });

  it("doesn't save a target that isn't a number, on the way out or to another step", async () => {
    const view = render(<ReviewView onOpenWeek={() => {}} />);
    await settle();
    await goTo("Next target");
    const before = saved().length;
    type("nextTarget", "8");
    type("nextTarget", "");
    await goTo("Hours");
    expect(screen.getByRole("alert").textContent).toContain("Next week's target");
    view.unmount();
    expect(saved()).toHaveLength(before);
  });

  it("keeps what you typed after a save was sent", async () => {
    let answer = () => {};
    const view = render(<ReviewView onOpenWeek={() => {}} />);
    await settle();
    await goTo("Reflect");
    reply("saveReview", () => new Promise((done) => (answer = () => done(null as never))));
    type("wentWell", "First");
    await goTo("Reflect");
    type("wentWell", "First, then more");
    answer();
    await settle();
    expect(field("wentWell").value).toBe("First, then more");
    view.unmount();
    expect(saved().at(-1)).toMatchObject([{ wentWell: "First, then more" }, false]);
  });

  it("puts a completed review's new target in force, and leaves it alone otherwise", async () => {
    const { review } = reviewData();
    const done = { ...review, completedAt: 1, nextTargetMinutes: 600 } as ReviewData["review"];
    reply("review", reviewData({ review: done }));
    const view = render(<ReviewView onOpenWeek={() => {}} />);
    await settle();
    await goTo("Plan deep blocks");
    fireEvent.click(screen.getByRole("button", { name: "Save review" }));
    await settle();
    await goTo("Next target");
    expect(saved().map(([, complete]) => complete)).toEqual([false, false, false]);
    type("nextTarget", "12");
    view.unmount();
    expect(saved().at(-1)).toMatchObject([{ nextTargetMinutes: 720 }, true]);
  });

  it("shows a completed review the target in force, set on the Scoreboard since", async () => {
    const { review } = reviewData();
    const done = { ...review, completedAt: 1, nextTargetMinutes: 600 } as ReviewData["review"];
    reply("review", reviewData({ review: done, nextWeekTarget: 900 }));
    render(<ReviewView onOpenWeek={() => {}} />);
    await settle();
    await goTo("Next target");
    expect(field("nextTarget").value).toBe("15");
    await goTo("Plan deep blocks");
    fireEvent.click(screen.getByRole("button", { name: "Save review" }));
    await settle();
    // Not completed again: that would set a target nobody changed.
    expect(saved().every(([, complete]) => !complete)).toBe(true);
  });

  it("doesn't pass the focus from the last Next to Complete review", async () => {
    render(<ReviewView onOpenWeek={() => {}} />);
    await settle();
    await goTo("Next target");
    const next = screen.getByRole("button", { name: /^Next/ });
    next.focus();
    fireEvent.click(next);
    await settle();
    expect(screen.getByRole("button", { name: "Complete review" })).toBeTruthy();
    expect(document.activeElement).toBe(
      screen.getByRole("group", { name: "Step 6 of 6: Plan deep blocks" }),
    );
  });

  it("leads from its last step to the week being planned", async () => {
    const weeks: string[] = [];
    render(<ReviewView onOpenWeek={(date) => weeks.push(date)} />);
    await settle();
    await goTo("Plan deep blocks");
    fireEvent.click(screen.getByRole("button", { name: "See the week" }));
    expect(weeks).toEqual(["2026-12-14"]);
  });

  it("plans a 50-minute block, with Ctrl Enter from its own row", async () => {
    render(<ReviewView onOpenWeek={() => {}} />);
    await settle();
    await goTo("Plan deep blocks");
    const minutes = screen.getAllByLabelText<HTMLInputElement>("Minutes")[0]!;
    fireEvent.change(minutes, { target: { value: "52" } });
    fireEvent.blur(minutes);
    expect(screen.getByText("In steps of 5.")).toBeTruthy();
    fireEvent.change(minutes, { target: { value: "50" } });
    fireEvent.keyDown(minutes, { key: "Enter", ctrlKey: true });
    await settle();
    expect(callsTo("addBlock")).toEqual([
      ["2026-12-14", { kind: "deep", title: "", startMin: 540, endMin: 590 }],
    ]);
  });

  it("waits until you stop typing before the next week's review replaces this one", async () => {
    render(<ReviewView onOpenWeek={() => {}} />);
    await settle();
    await goTo("Reflect");
    field("wentWell").focus();
    fireEvent.input(field("wentWell"), { target: { value: "Mornings" } });
    reply("review", reviewData({ week: week("2026-12-14") }));
    await changed("review");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("7 Dec");
    field("wentWell").blur();
    await act(() => new Promise((r) => setTimeout(r, 5)));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("14 Dec");
    expect(saved().at(-1)).toMatchObject([
      { weekStart: "2026-12-07", wentWell: "Mornings" },
      false,
    ]);
  });

  it("undoes a block deleted from next week", async () => {
    render(<ReviewView onOpenWeek={() => {}} />);
    await settle();
    await goTo("Plan deep blocks");
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await settle();
    expect(callsTo("removeBlock")).toEqual([["2026-12-14", "b1"]]);
    fireEvent.click(screen.getByRole("button", { name: /Undo/ }));
    expect(callsTo("restoreBlock")).toEqual([["2026-12-14", "b1"]]);
  });
});
