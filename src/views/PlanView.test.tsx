import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { act, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Draft } from "../bindings/Draft";
import type { PlanBlock } from "../bindings/PlanBlock";
import { UNDO_MS } from "../components/UndoNote";
import { calls, callsTo, changed, refuse, reply, resetApi, settle } from "../test/api";
import { block, dayPlan } from "../test/fixtures";
import { PlanView } from "./PlanView";

vi.mock("../lib/api", async () => ({ api: (await import("../test/api")).fakeApi }));

/** The day as the backend has it: saves replace it, a restore puts a deleted block back. */
let stored: PlanBlock[];
const deleted = new Map<string, PlanBlock>();
let saves: (() => void)[] | undefined;

beforeEach(() => {
  Element.prototype.scrollTo ??= () => {};
  stored = [block("a", "Write chapter", 540, 660), block("b", "Email", 690, 720)];
  deleted.clear();
  saves = undefined;
  reply("loadPlan", () => dayPlan(stored));
  reply("recurringList", []);
  reply("savePlan", async (_date, blocks: Draft[]) => {
    if (saves) await new Promise<void>((done) => saves?.push(done));
    for (const b of stored) if (!blocks.some((d) => d.id === b.id)) deleted.set(b.id, b);
    stored = blocks.map((d, i) =>
      block(d.id ?? `new${i}`, d.title, d.startMin, d.endMin, d as object),
    );
    return null;
  });
  reply("restoreBlock", (_date, id) => {
    const b = deleted.get(id);
    if (b && !stored.some((s) => s.id === id)) stored = [...stored, b];
    return null;
  });
});
afterEach(() => {
  cleanup();
  resetApi();
});

async function open() {
  function Plan() {
    const [leftAlone, setLeftAlone] = useState<string[]>([]);
    return (
      <PlanView
        hasOpenSession={false}
        onSessionStarted={() => {}}
        onOpenTimetable={() => {}}
        onWeek={() => {}}
        leftAlone={leftAlone}
        onLeaveAlone={(key) => setLeftAlone((keys) => [...keys, key])}
        onLost={() => {}}
      />
    );
  }
  render(<Plan />);
  await settle();
}
const press = async (key: string, held: object = {}) => {
  fireEvent.keyDown(document.body, { key, ...held });
  await settle();
};
const onScreen = () =>
  [...document.querySelectorAll("[data-block]")].map((b) => b.getAttribute("data-block")).sort();
const inStore = () => stored.map((b) => b.id).sort();

describe("Plan mouse", () => {
  /** Press on a block, then drag down by `minutes` (the timeline draws 1.2 px a minute). */
  const drag = async (id: string, minutes: number) => {
    const el = document.querySelector(`[data-block=${id}]`) as HTMLElement;
    // 1 is the mouse: like a browser, jsdom captures no pointer it doesn't know.
    fireEvent.pointerDown(el, { button: 0, pointerId: 1, clientY: 400 });
    await settle();
    fireEvent.pointerMove(el, { clientY: 400 + minutes * 1.2 });
    fireEvent.pointerUp(el);
    await settle();
  };
  const typeTitle = (text: string) => {
    const field = document.querySelector("input[name=blockTitle]") as HTMLInputElement;
    field.focus();
    fireEvent.change(field, { target: { value: text } });
  };

  it("keeps a title still being typed when you press another block", async () => {
    await open();
    await press("j");
    typeTitle("Write chapter 3");
    await drag("b", 0);
    expect(stored[0]?.title).toBe("Write chapter 3");
    expect(screen.getByTestId("selected-block").textContent).toBe("Email, Deep, 11:30 to 12:00");
  });

  it("keeps it when you drag that same block", async () => {
    await open();
    await press("j");
    typeTitle("Write chapter 3");
    await drag("a", 30);
    expect(stored[0]).toMatchObject({ title: "Write chapter 3", startMin: 570, endMin: 690 });
  });
});

describe("Plan after a refused save", () => {
  it("doesn't start or re-plan from something else than you typed, until asked again", async () => {
    await open();
    await press("j");
    refuse("savePlan", "disk full");
    await press("ArrowDown", { shiftKey: true });
    await press("s");
    expect(callsTo("startBlock")).toEqual([]);
    expect(screen.getByRole("alert").textContent).toContain("wasn't saved (disk full)");
    await press("s");
    expect(callsTo("startBlock")).toEqual([["a"]]);
    expect(screen.queryByText(/wasn't saved/)).toBeNull();
  });

  it("shows a save refused while a session was starting", async () => {
    await open();
    await press("j");
    let started = () => {};
    reply("startBlock", () => new Promise((done) => (started = () => done(null as never))));
    await press("s");
    refuse("savePlan", "disk full");
    await press("ArrowDown", { shiftKey: true });
    started();
    await settle();
    expect(screen.getByRole("alert").textContent).toContain("disk full");
  });

  it("keeps the title you are typing when a new block gets its id", async () => {
    await open();
    saves = [];
    await press("n");
    const field = document.querySelector("input[name=blockTitle]") as HTMLInputElement;
    fireEvent.change(field, { target: { value: "Half a ti" } });
    saves.forEach((done) => done());
    await settle();
    expect(onScreen()).toEqual(inStore());
    expect(document.querySelector<HTMLInputElement>("input[name=blockTitle]")?.value).toBe(
      "Half a ti",
    );
  });

  it("keeps the title you typed when its save is refused", async () => {
    await open();
    await press("j");
    refuse("savePlan", "disk full");
    const field = document.querySelector("input[name=blockTitle]") as HTMLInputElement;
    fireEvent.change(field, { target: { value: "Long new title" } });
    fireEvent.blur(field);
    await settle();
    expect(screen.getByRole("alert").textContent).toContain("disk full");
    expect(field.value).toBe("Long new title");
  });

  it("names the day when a save is refused after you moved on to another", async () => {
    await open();
    await press("j");
    let refused = () => {};
    reply(
      "savePlan",
      () => new Promise((_, no) => (refused = () => no({ kind: "io", message: "disk full" }))),
    );
    await press("ArrowDown", { shiftKey: true });
    reply("loadPlan", () => dayPlan([], { date: "2026-12-09", canReplan: true }));
    await press("]");
    refused();
    await settle();
    expect(screen.getByTestId("plan-date").textContent).toContain("9 December");
    expect(screen.getByRole("alert").textContent).toBe(
      "Your last change to Tuesday 8 December wasn't saved. disk full",
    );
    // It is about that day: nothing on this one waits for it.
    await press("r");
    expect(callsTo("replan")).toHaveLength(1);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("starts nothing when the save it waits for is refused after you moved on", async () => {
    await open();
    await press("j");
    let refused = () => {};
    reply(
      "savePlan",
      () => new Promise((_, no) => (refused = () => no({ kind: "io", message: "disk full" }))),
    );
    await press("ArrowDown", { shiftKey: true });
    await press("s");
    reply("loadPlan", () => dayPlan([], { date: "2026-12-09" }));
    await press("]");
    refused();
    await settle();
    expect(callsTo("startBlock")).toEqual([]);
    expect(screen.getByRole("alert").textContent).toBe(
      "Your last change to Tuesday 8 December wasn't saved (disk full), so nothing was done.",
    );
  });

  it("names the day of a refused save once you go to another", async () => {
    await open();
    await press("j");
    refuse("savePlan", "disk full");
    await press("ArrowDown", { shiftKey: true });
    expect(screen.getByRole("alert").textContent).toBe("disk full");
    reply("loadPlan", () => dayPlan([], { date: "2026-12-09" }));
    await press("]");
    expect(screen.getByRole("alert").textContent).toBe(
      "Your last change to Tuesday 8 December wasn't saved. disk full",
    );
  });

  it("waits for a save still on its way", async () => {
    await open();
    await press("j");
    saves = [];
    await press("ArrowDown", { shiftKey: true });
    await press("s");
    expect(callsTo("startBlock")).toEqual([]);
    saves.forEach((done) => done());
    await settle();
    expect(callsTo("startBlock")).toEqual([["a"]]);
  });
});

it("shows each half's own title when a block was re-planned in two", async () => {
  stored = [
    block("a", "Write", 540, 600, { key: "k" }),
    block("b", "Write 2", 600, 660, { key: "k" }),
  ];
  await open();
  await press("j");
  await press("j");
  const title = () => document.querySelector<HTMLInputElement>("input[name=blockTitle]")?.value;
  expect(title()).toBe("Write 2");
  await press("k");
  expect(title()).toBe("Write");
  // The same title in both, and a new one still being typed in the first.
  stored = stored.map((b) => ({ ...b, title: "Write" }));
  await changed("plan");
  const field = document.querySelector("input[name=blockTitle]") as HTMLInputElement;
  fireEvent.change(field, { target: { value: "Write 3" } });
  await press("j");
  expect(title()).toBe("Write");
});

describe("Plan left open", () => {
  const TOMORROW = "2026-12-09";
  /** Midnight passed: "today" is another day, and the old one can no longer be saved. */
  const midnight = () => {
    reply("loadPlan", (date) =>
      date ? dayPlan(stored) : dayPlan([], { date: TOMORROW, today: TOMORROW, nowMin: 240 }),
    );
    refuse("savePlan", "Past days cannot be changed.");
  };
  const heading = () => screen.getByTestId("plan-date").textContent;
  const later = () => act(() => new Promise((r) => setTimeout(r, 5)));

  it("moves on with the clock, and to the new day", async () => {
    vi.useFakeTimers();
    await open();
    const before = callsTo("loadPlan").length;
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(callsTo("loadPlan").length).toBe(before + 1);
    midnight();
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(heading()).toContain("9 December");
    // A day chosen by hand stays.
    await press("[");
    expect(callsTo("loadPlan").at(-1)).toEqual(["2026-12-08", undefined]);
  });

  it("waits while you type, then says that the edit came too late", async () => {
    await open();
    await press("j");
    const field = document.querySelector("input[name=blockTitle]") as HTMLInputElement;
    field.focus();
    fireEvent.input(field, { target: { value: "Late thought" } });
    midnight();
    await changed("plan");
    await later();
    expect(heading()).toContain("8 December");
    expect(field.value).toBe("Late thought");
    act(() => field.blur());
    await later();
    expect(heading()).toContain("9 December");
    expect(screen.getByRole("alert").textContent).toContain("ended before your last change");
  });

  it("doesn't wait for a field you left hours ago", async () => {
    vi.useFakeTimers();
    await open();
    await press("j");
    const field = document.querySelector("input[name=blockTitle]") as HTMLInputElement;
    field.focus();
    fireEvent.input(field, { target: { value: "Half" } });
    midnight();
    await act(() => vi.advanceTimersByTimeAsync(2 * 60_000));
    expect(heading()).toContain("8 December");
    await act(() => vi.advanceTimersByTimeAsync(5 * 60_000));
    expect(heading()).toContain("9 December");
    expect(screen.getByRole("alert").textContent).toContain("ended before your last change");
  });

  it("waits while the mouse is down, but not for a release that never came", async () => {
    vi.useFakeTimers();
    await open();
    fireEvent.pointerDown(document.body);
    midnight();
    await act(() => vi.advanceTimersByTimeAsync(2 * 60_000));
    expect(heading()).toContain("8 December");
    fireEvent.pointerUp(document.body);
    await act(() => vi.advanceTimersByTimeAsync(5));
    expect(heading()).toContain("9 December");

    cleanup();
    reply("loadPlan", () => dayPlan(stored));
    await open();
    fireEvent.pointerDown(document.body);
    midnight();
    await act(() => vi.advanceTimersByTimeAsync(7 * 60_000));
    expect(heading()).toContain("9 December");

    cleanup();
    reply("loadPlan", () => dayPlan(stored));
    await open();
    fireEvent.pointerDown(document.body);
    midnight();
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(heading()).toContain("8 December");
    // The release went unseen; the mouse moves with no button down.
    fireEvent.pointerMove(document.body, { buttons: 0 });
    await act(() => vi.advanceTimersByTimeAsync(5));
    expect(heading()).toContain("9 December");
  });

  it("forgets yesterday's selected block on the new day", async () => {
    await open();
    await press("j");
    expect(document.querySelector("input[name=blockTitle]")).toBeTruthy();
    // The weekly copy of the same block, under the same key.
    reply("loadPlan", () => dayPlan(stored, { date: TOMORROW, today: TOMORROW }));
    await changed("plan");
    await later();
    expect(heading()).toContain("9 December");
    expect(document.querySelector("input[name=blockTitle]")).toBeNull();
  });

  it("clears a failed read's message once one works, never a refused save's", async () => {
    await open();
    refuse("loadPlan", "database is locked");
    await changed("plan");
    expect(screen.getByRole("alert").textContent).toBe("database is locked");
    reply("loadPlan", () => dayPlan(stored));
    await changed("plan");
    expect(screen.queryByRole("alert")).toBeNull();
    await press("j");
    refuse("savePlan", "disk full");
    await press("ArrowDown", { shiftKey: true });
    await changed("plan");
    expect(screen.getByRole("alert").textContent).toBe("disk full");
  });
});

describe("Plan keys", () => {
  it("chooses, moves, resizes and re-kinds a block, and starts it", async () => {
    await open();
    await press("j");
    await press("ArrowDown", { shiftKey: true });
    expect(stored[0]).toMatchObject({ startMin: 555, endMin: 675 });
    await press("ArrowUp", { altKey: true });
    expect(stored[0]).toMatchObject({ startMin: 555, endMin: 660 });
    await press("s");
    expect(callsTo("startBlock")).toEqual([["a"]]);
    await press("t");
    expect(stored[0]?.kind).toBe("shallow");
    await press("n");
    expect(stored).toHaveLength(3);
  });

  it("does nothing to a plan that is read-only", async () => {
    reply("loadPlan", () => dayPlan(stored, { editable: false, canReplan: false }));
    await open();
    await press("j");
    for (const key of ["n", "t", "Delete", "r"]) await press(key);
    await press("ArrowDown", { shiftKey: true });
    expect(calls.map(([name]) => name).filter((n) => /save|replan/.test(n))).toEqual([]);
  });
});

describe("the move that makes room (D52)", () => {
  beforeEach(() => {
    stored = [
      block("a", "Write", 600, 630),
      block("b", "Stand-up", 660, 690, { kind: "commitment" }),
      block("c", "Seminar", 765, 825, { kind: "commitment", eventId: "e" }),
    ];
  });
  const click = async (name: string) => {
    fireEvent.click(screen.getByRole("button", { name }));
    await settle();
  };
  const standUp = () => stored.find((b) => b.id === "b")?.startMin;

  it("moves nothing until asked, then moves that block only, and back", async () => {
    await open();
    expect(screen.getByTestId("move").textContent).toContain(
      "Move “Stand-up” from 11:00 to 10:45, and 11:15–12:45 is free in one piece: room for one more block of 1 h 30 min. This changes only your plan here.",
    );
    expect(callsTo("savePlan")).toEqual([]);
    await click("Move it");
    expect(stored.map((b) => [b.id, b.startMin, b.endMin])).toEqual([
      ["a", 600, 630],
      ["b", 645, 675],
      ["c", 765, 825],
    ]);
    expect(screen.queryByTestId("move")).toBeNull();
    expect(screen.getByTestId("undo").textContent).toContain("Moved “Stand-up”");
    await press("z", { ctrlKey: true });
    expect(standUp()).toBe(660);
    expect(callsTo("restoreBlock")).toEqual([]);
    expect(screen.queryByTestId("undo")).toBeNull();
  });

  it("withdraws the undo once you use the time it freed", async () => {
    await open();
    await click("Move it");
    await click("Use 11:15–12:45 for a deep block");
    expect(screen.queryByTestId("undo")).toBeNull();
    expect(stored).toHaveLength(4);
  });

  it("stops asking about a block you leave there", async () => {
    await open();
    await click("Leave it there");
    expect(screen.queryByTestId("move")).toBeNull();
    await changed("plan");
    expect(screen.queryByTestId("move")).toBeNull();
    expect(callsTo("savePlan")).toEqual([]);
  });

  it("asks about nothing locked, used by a session, or in a plan you can't change", async () => {
    const [a, b, c] = stored as [PlanBlock, PlanBlock, PlanBlock];
    for (const over of [
      { locked: true },
      { sessions: [{ id: "s", status: "completed" as const, loggedMinutes: 10 }] },
    ]) {
      stored = [a, { ...b, ...over }, c];
      await open();
      expect(screen.queryByTestId("move")).toBeNull();
      cleanup();
    }
    stored = [a, b, c];
    reply("loadPlan", () => dayPlan(stored, { editable: false }));
    await open();
    expect(screen.queryByTestId("move")).toBeNull();
  });
});

describe("undoing a delete", () => {
  it("brings the same block back, and the next edit keeps it", async () => {
    await open();
    await press("j");
    await press("Delete");
    expect(inStore()).toEqual(["b"]);
    expect(screen.getByTestId("undo").textContent).toContain("Write chapter");
    await press("z", { ctrlKey: true });
    expect(callsTo("restoreBlock")).toEqual([["2026-12-08", "a"]]);
    expect(screen.queryByTestId("undo")).toBeNull();
    await press("ArrowDown", { shiftKey: true });
    expect(inStore()).toEqual(["a", "b"]);
    expect(onScreen()).toEqual(["a", "b"]);
  });

  it("holds while the delete, or an edit after the undo, is still being saved", async () => {
    await open();
    saves = [];
    const finish = async () => {
      while (saves?.length) {
        saves.shift()?.();
        await settle();
      }
    };
    await press("j");
    await press("Delete");
    await press("z", { ctrlKey: true });
    // Undone and edited before the delete was even answered.
    await press("ArrowDown", { shiftKey: true });
    expect(onScreen()).toEqual(["a", "b"]);
    await finish();
    expect(inStore()).toEqual(["a", "b"]);
    expect(stored.find((b) => b.id === "a")?.startMin).toBe(555);

    // The delete waits behind another save: the undo replaces it.
    await press("ArrowUp", { shiftKey: true });
    await press("Delete");
    await press("z", { ctrlKey: true });
    await finish();
    expect(inStore()).toEqual(["a", "b"]);
    expect(onScreen()).toEqual(["a", "b"]);
  });

  it("brings back the edits a delete overtook", async () => {
    await open();
    saves = [];
    await press("j");
    // The first move is being saved; the second waits, and the delete takes its place.
    for (let i = 0; i < 2; i++) await press("ArrowDown", { shiftKey: true });
    await press("Delete");
    while (saves.length) {
      saves.shift()?.();
      await settle();
    }
    saves = undefined;
    expect(inStore()).toEqual(["b"]);
    await press("z", { ctrlKey: true });
    expect(stored.find((b) => b.id === "a")?.startMin).toBe(570);
  });

  it("lists the block once if deleting it had failed", async () => {
    await open();
    await press("j");
    refuse("savePlan", "disk full");
    await press("Delete");
    expect(onScreen()).toEqual(["a", "b"]);
    await press("z", { ctrlKey: true });
    const [, sent] = callsTo("savePlan").at(-1) as [string, Draft[]];
    expect(sent.map((d) => d.id).sort()).toEqual(["a", "b"]);
  });

  it("is withdrawn when the night moves today on", async () => {
    await open();
    await press("j");
    await press("Delete");
    reply("loadPlan", () => dayPlan(stored, { date: "2026-12-09", today: "2026-12-09" }));
    await changed("plan");
    expect(screen.queryByTestId("undo")).toBeNull();
    await press("z", { ctrlKey: true });
    expect(callsTo("restoreBlock")).toEqual([]);
  });

  it("says why when it can't, and shows the plan as it is", async () => {
    await open();
    await press("j");
    await press("Delete");
    refuse("restoreBlock", "The plan changed since, so the block can't be put back.");
    fireEvent.click(screen.getByRole("button", { name: /Undo/ }));
    await settle();
    expect(screen.getByRole("alert").textContent).toContain("can't be put back");
    expect(onScreen()).toEqual(["b"]);
  });

  it("is offered for 8 seconds, on the day it happened", async () => {
    await open();
    vi.useFakeTimers();
    fireEvent.keyDown(document.body, { key: "j" });
    fireEvent.keyDown(document.body, { key: "Delete" });
    act(() => void vi.advanceTimersByTime(UNDO_MS - 1));
    expect(screen.queryByTestId("undo")).not.toBeNull();
    act(() => void vi.advanceTimersByTime(1));
    expect(screen.queryByTestId("undo")).toBeNull();
    vi.useRealTimers();
    await settle();

    await press("j");
    await press("Delete");
    await press("]");
    expect(screen.queryByTestId("undo")).toBeNull();
    await press("z", { ctrlKey: true });
    expect(callsTo("restoreBlock")).toEqual([]);
  });
});

describe("free stretches", () => {
  it("lists them from now on, and puts a deep block in one", async () => {
    stored = [block("a", "Email", 600, 630), block("b", "Seminar", 780, 840)];
    await open();
    // Now is 10:00: only the time between the two is free.
    expect(screen.getByTestId("free").textContent).toBe("10:30–13:00 2 h 30 minUse");
    fireEvent.click(screen.getByRole("button", { name: "Use 10:30–13:00 for a deep block" }));
    await settle();
    expect(stored.map((b) => [b.kind, b.startMin, b.endMin])).toContainEqual(["deep", 630, 720]);
  });

  it("offers none on a day that can't be edited", async () => {
    stored = [block("a", "Email", 600, 630), block("b", "Seminar", 780, 840)];
    reply("loadPlan", () => dayPlan(stored, { editable: false }));
    await open();
    expect(screen.queryByTestId("free")).toBeNull();
  });
});

describe("a day you left", () => {
  it("never replaces the one on screen, however late it answers", async () => {
    const answers = new Map<string | undefined, () => void>();
    reply(
      "loadPlan",
      (date) =>
        new Promise((done) =>
          answers.set(date, () => done(dayPlan([], { date: date ?? "2026-12-08" }))),
        ),
    );
    await open();
    answers.get(undefined)?.();
    await settle();
    await press("]");
    await press("[");
    // Two keys on the 8th: the 9th was asked for, then the 7th.
    answers.get("2026-12-07")?.();
    await settle();
    answers.get("2026-12-09")?.();
    await settle();
    expect(screen.getByTestId("plan-date").textContent).toContain("Monday 7 December");
  });
});
