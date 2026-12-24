import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InternetSchedule } from "../bindings/InternetSchedule";
import { clearDrafts } from "../lib/drafts";
import { callsTo, changed, refuse, reply, resetApi, settle } from "../test/api";
import { enforcement, scoreboard, settings, shutdownState } from "../test/fixtures";
import { BlockingView } from "./BlockingView";
import { ScoreboardView } from "./ScoreboardView";
import { SettingsView } from "./SettingsView";
import { ShutdownView } from "./ShutdownView";

vi.mock("../lib/api", async () => ({ api: (await import("../test/api")).fakeApi }));

const field = (name: string) =>
  document.querySelector<HTMLInputElement>(`[name="${name}"]`) as HTMLInputElement;
const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } });
const click = async (name: string | RegExp) => {
  fireEvent.click(screen.getByRole("button", { name }));
  await settle();
};
const submit = async (name: string) => {
  fireEvent.submit(screen.getByRole("form", { name }));
  await settle();
};

beforeEach(() => reply("getSettings", settings()));
afterEach(() => {
  cleanup();
  clearDrafts();
  resetApi();
});

describe("Blocking", () => {
  const schedule = settings().internetBlocks;
  beforeEach(() => {
    reply("blockingStatus", enforcement());
    reply("blocklist", []);
    reply("updateSettings", (patch) => ({ settings: settings(patch), hotkeyErrors: [] }));
  });

  it("saves the schedule you edit, and only the schedule", async () => {
    render(<BlockingView />);
    await settle();
    await click("Wed");
    await click("Mon");
    type("scheduleTo", "18:00");
    await click("Add window");
    type("window-0-end", "15:30");
    await submit("Internet blocks");
    expect(callsTo("updateSettings")).toEqual([
      [
        {
          internetBlocks: {
            ...schedule,
            days: [2, 3],
            to: "18:00",
            allowed: [{ start: "15:00", end: "15:30" }],
          },
        },
      ],
    ]);
    expect(screen.getByText("Schedule saved")).toBeTruthy();
  });

  it("follows a schedule changed elsewhere, but not over your edits", async () => {
    const from = (value: string): InternetSchedule => ({ ...schedule, from: value });
    render(<BlockingView />);
    await settle();
    reply("getSettings", settings({ internetBlocks: from("10:00") }));
    await changed("settings");
    expect(field("scheduleFrom").value).toBe("10:00");
    type("scheduleFrom", "11:00");
    reply("getSettings", settings({ internetBlocks: from("12:00") }));
    await changed("settings");
    expect(field("scheduleFrom").value).toBe("11:00");
  });

  it("keeps your edits when you leave the page, and forgets them once saved", async () => {
    const first = render(<BlockingView />);
    await settle();
    type("scheduleFrom", "11:00");
    first.unmount();
    const second = render(<BlockingView />);
    await settle();
    expect(field("scheduleFrom").value).toBe("11:00");
    await submit("Internet blocks");
    // As saved, before and after the page reads it back; then it follows outside changes.
    expect(field("scheduleFrom").value).toBe("11:00");
    reply("getSettings", settings({ internetBlocks: { ...schedule, from: "12:00" } }));
    await changed("settings");
    expect(field("scheduleFrom").value).toBe("12:00");
    second.unmount();
    render(<BlockingView />);
    await settle();
    expect(field("scheduleFrom").value).toBe("12:00");
  });
});

describe("Scoreboard", () => {
  it("keeps a half-written goal, and forgets it on Cancel", async () => {
    const goal = { statement: "Finish the thesis", startedOn: "2026-12-01", endedOn: null };
    const meta = { id: "g", createdAt: 0, updatedAt: 0, deletedAt: null };
    reply("scoreboard", scoreboard({ goal: { ...goal, ...meta } }));
    const first = render(<ScoreboardView />);
    await settle();
    await click("Change goal");
    type("goal", "Finish the thesis by M");
    first.unmount();
    const second = render(<ScoreboardView />);
    await settle();
    expect(field("goal").value).toBe("Finish the thesis by M");
    await click("Cancel");
    second.unmount();
    render(<ScoreboardView />);
    await settle();
    expect(screen.getByTestId("goal").textContent).toBe("Finish the thesis");
  });

  it("stays open if you type more while it saves", async () => {
    reply("scoreboard", scoreboard());
    render(<ScoreboardView />);
    await settle();
    let answer = () => {};
    reply("setGoal", () => new Promise((done) => (answer = () => done(null as never))));
    type("goal", "Finish");
    await submit("Set your goal");
    type("goal", "Finish by March");
    answer();
    await settle();
    expect(field("goal").value).toBe("Finish by March");
  });

  it("changes the weekly target, or not", async () => {
    reply("scoreboard", scoreboard());
    render(<ScoreboardView />);
    await settle();
    await click("Change target");
    await click("Cancel");
    expect(callsTo("setTarget")).toEqual([]);
    await click("Change target");
    type("targetHours", "7.5");
    await submit("Weekly target");
    expect(callsTo("setTarget")).toEqual([[450]]);
    expect(screen.getByRole("button", { name: "Change target" })).toBeTruthy();
  });
});

describe("Shutdown", () => {
  const show = () => render(<ShutdownView state={shutdownState()} onOpenPlan={() => {}} />);

  it("ticks a step and completes with Ctrl Enter", () => {
    show();
    fireEvent.click(screen.getByRole("checkbox", { name: "Check the calendar" }));
    expect(callsTo("shutdownCheck")).toEqual([["i1", true]]);
    fireEvent.keyDown(screen.getByRole("form"), { key: "Enter", ctrlKey: true });
    expect(callsTo("shutdownComplete")).toHaveLength(1);
  });

  it("keeps a checklist being edited, and closes it once saved", async () => {
    const first = show();
    await click("Edit checklist");
    await click("Add step");
    type("item-1", "Plan tomorrow");
    first.unmount();
    show();
    expect(field("item-1").value).toBe("Plan tomorrow");
    refuse("shutdownSetItems", "disk full");
    await submit("Edit checklist");
    expect(screen.getByRole("alert").textContent).toBe("disk full");
    reply("shutdownSetItems", []);
    await submit("Edit checklist");
    expect(callsTo("shutdownSetItems").at(-1)).toEqual([
      [{ id: "i1", text: "Check the calendar" }, { text: "Plan tomorrow" }],
    ]);
    expect(screen.getByRole("button", { name: "Edit checklist" })).toBeTruthy();
  });
});

describe("Settings", () => {
  it("sends only what you changed, and says when a shortcut failed", async () => {
    reply("calendarList", []);
    reply("updateSettings", (patch) => ({
      settings: settings(patch),
      hotkeyErrors: ["Ctrl+K is taken"],
    }));
    render(<SettingsView />);
    await settle();
    type("shutdownTime", "18:00");
    fireEvent.submit(field("shutdownTime").form as HTMLFormElement);
    await settle();
    expect(callsTo("updateSettings")).toEqual([[{ shutdownTime: "18:00" }]]);
    expect(screen.getByText(/Ctrl\+K is taken/)).toBeTruthy();
  });
});
