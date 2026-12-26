import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InternetSchedule } from "../bindings/InternetSchedule";
import { clearDrafts } from "../lib/drafts";
import { callsTo, changed, refuse, reply, resetApi, settle } from "../test/api";
import { enforcement, scoreboard, week, settings, shutdownState } from "../test/fixtures";
import { BlockingView } from "./BlockingView";
import { ScoreboardView } from "./ScoreboardView";
import { SettingsView } from "./SettingsView";
import { TimetableSection } from "../components/TimetableSection";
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

  it("compares nothing before the first session", async () => {
    const before = { beforeStart: true };
    reply(
      "scoreboard",
      scoreboard({
        thisWeek: week("2026-12-07", before),
        lastWeek: week("2026-11-30", before),
        heatmap: [week("2026-11-30", before), week("2026-12-07", before)],
      }),
    );
    const first = render(<ScoreboardView />);
    await settle();
    expect(screen.getByText("Your first logged session starts the count.")).toBeTruthy();
    expect(screen.queryByRole("meter")).toBeNull();
    expect(document.body.textContent).not.toMatch(/of 10 h|to go|even share/);
    // Nor does the heatmap's table.
    expect(screen.getAllByRole("cell").map((c) => c.textContent)).not.toContain("10 h");
    first.unmount();

    reply("scoreboard", scoreboard());
    render(<ScoreboardView />);
    await settle();
    expect(screen.getByRole("meter")).toBeTruthy();
    expect(screen.getByTestId("week-total").textContent).toBe("0 min of 10 h");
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

it("Scoreboard keeps up with the clock", async () => {
  vi.useFakeTimers();
  reply("scoreboard", scoreboard());
  render(<ScoreboardView />);
  await act(() => vi.advanceTimersByTimeAsync(60_000));
  expect(callsTo("scoreboard")).toHaveLength(2);
  vi.useRealTimers();
});

describe("Shutdown", () => {
  const onOpenLog = vi.fn();
  const onOpenReview = vi.fn();
  const show = (unlogged = 0, state = shutdownState()) =>
    render(
      <ShutdownView
        state={state}
        unlogged={unlogged}
        onOpenLog={onOpenLog}
        onOpenReview={onOpenReview}
        onOpenPlan={() => {}}
      />,
    );
  const ctrlEnter = async (held: object = {}) => {
    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: "Enter",
      ctrlKey: true,
      ...held,
    });
    await settle();
  };

  it("ticks a step and completes with Ctrl Enter", async () => {
    show();
    fireEvent.click(screen.getByRole("checkbox", { name: "Check the calendar" }));
    expect(callsTo("shutdownCheck")).toEqual([["i1", true]]);
    await ctrlEnter({ repeat: true });
    expect(callsTo("shutdownComplete")).toHaveLength(0);
    expect(document.activeElement).toBe(document.body); // As when you arrive on the page.
    await ctrlEnter();
    expect(callsTo("shutdownComplete")).toHaveLength(1);
  });

  it("never completes the day while the checklist is being edited", async () => {
    show();
    await click("Edit checklist");
    await ctrlEnter();
    expect(callsTo("shutdownSetItems")).toHaveLength(0);
    field("item-0").focus();
    await ctrlEnter();
    expect(callsTo("shutdownSetItems")).toHaveLength(1);
    expect(callsTo("shutdownComplete")).toHaveLength(0);
  });

  it("says when sessions still wait for their log, and links to it", async () => {
    show().unmount();
    expect(screen.queryByTestId("unlogged")).toBeNull();
    show(2);
    expect(screen.getByTestId("unlogged").textContent).toContain("2 sessions aren't logged yet");
    await click("Log them");
    expect(onOpenLog).toHaveBeenCalledTimes(1);
  });

  it("says until when it closes the app, and that a review still waits", async () => {
    show().unmount();
    expect(screen.queryByTestId("review-waiting")).toBeNull();
    show(0, shutdownState({ reviewWaiting: true, tomorrowDate: "2026-12-12", dayStartHour: 5 }));
    screen.getByText("After this, Bollingen stays closed until Saturday at 05:00.");
    await click("Do it first");
    expect(onOpenReview).toHaveBeenCalledTimes(1);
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

describe("Timetables in Settings", () => {
  const autumn = { id: "c1", name: "Autumn", fileName: "autumn.ics", importedAt: 1, upcoming: 5 };

  it("asks from the keyboard, cancels with Esc, and gives the focus back", async () => {
    reply("calendarList", [autumn]);
    render(<TimetableSection />);
    await settle();
    const opener = screen.getByRole("button", { name: "Remove from today on" });
    opener.focus();
    await click("Remove from today on");
    const panel = screen.getByRole("alertdialog", { name: "Confirm removal" });
    expect(document.activeElement).toBe(panel); // Not "Remove": Enter must not confirm.
    fireEvent.keyDown(panel, { key: "Escape" });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(document.activeElement).toBe(opener);
    expect(callsTo("calendarRemove")).toHaveLength(0);
  });

  it("gives the focus to the title once the timetable is removed", async () => {
    reply("calendarList", [autumn]);
    render(<TimetableSection />);
    await settle();
    screen.getByRole("button", { name: "Remove from today on" }).focus();
    await click("Remove from today on");
    screen.getByRole("button", { name: "Remove" }).focus();
    reply("calendarRemove", null);
    reply("calendarList", []);
    await click("Remove");
    await settle();
    expect(callsTo("calendarRemove")).toEqual([["c1"]]);
    expect(screen.queryByTestId("calendar")).toBeNull();
    expect(document.activeElement?.textContent).toBe("Timetable");
  });

  it("gives the focus to the title when the row that asked is gone", async () => {
    reply("calendarList", [autumn]);
    render(<TimetableSection />);
    await settle();
    screen.getByRole("button", { name: "Remove from today on" }).focus();
    await click("Remove from today on");
    // An import replaces everything meanwhile: the list, and the question, go.
    reply("calendarList", []);
    await changed("plan");
    expect(screen.queryByTestId("calendar")).toBeNull();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(document.activeElement?.textContent).toBe("Timetable");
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
