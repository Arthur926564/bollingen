import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Draft } from "../bindings/Draft";
import { callsTo, changed, refuse, reply, resetApi, settle } from "../test/api";
import { block, dayPlan, weekPlan } from "../test/fixtures";
import { stubLayout } from "../test/layout";
import { PlanPage } from "./PlanPage";

vi.mock("../lib/api", async () => ({ api: (await import("../test/api")).fakeApi }));

const draft = (title: string, startMin: number, endMin: number, over: Partial<Draft> = {}) => ({
  kind: "deep" as const,
  title,
  startMin,
  endMin,
  ...over,
});
const WED = "2026-12-09";

/** Where the page was scrolled to: jsdom has no layout, so it only takes note. It answers with
 * a promise, as Edge does. */
let scrolledTo: (number | undefined)[];

let layout: ReturnType<typeof stubLayout>;

beforeEach(() => {
  layout = stubLayout();
  scrolledTo = [];
  Element.prototype.scrollTo = (to?: ScrollToOptions | number) => {
    scrolledTo.push((to as ScrollToOptions).top);
    return Promise.resolve();
  };
  reply("recurringList", []);
  reply("loadPlan", (date) =>
    dayPlan(
      // A day planned by opening it: its blocks have an id only here.
      date === WED
        ? [
            block("w1", "Lecture", 555, 660, { kind: "commitment", eventId: "e1" }),
            block("w2", "Thesis", 780, 840, { recurringId: "r1" }),
          ]
        : [block("a", "Write chapter", 540, 660)],
      { date: date ?? "2026-12-08" },
    ),
  );
  reply("loadWeek", (date) =>
    date && date > "2026-12-13"
      ? weekPlan("2026-12-14")
      : weekPlan("2026-12-07", {
          "2026-12-08": [draft("Write chapter", 540, 660, { id: "a" })],
          [WED]: [
            draft("Lecture", 555, 660, { kind: "commitment", eventId: "e1" }),
            draft("Thesis", 780, 840, { recurringId: "r1" }),
          ],
        }),
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  resetApi();
});

async function open(over: Partial<React.ComponentProps<typeof PlanPage>> = {}) {
  render(
    <main>
      <PlanPage
        hasOpenSession={false}
        onSessionStarted={() => {}}
        onOpenTimetable={() => {}}
        leftAlone={[]}
        onLeaveAlone={() => {}}
        onLost={() => {}}
        {...over}
      />
    </main>,
  );
  await settle();
}
const press = async (key: string) => {
  fireEvent.keyDown(document.body, { key });
  await settle();
};
const click = async (name: string | RegExp) => {
  fireEvent.click(screen.getByRole("button", { name }));
  await settle();
};
const title = () => screen.getByRole("heading", { level: 1 }).textContent;
const column = (name: string) => within(screen.getByRole("region", { name }));

describe("Plan's week", () => {
  it("shows the seven days, their deep hours and which one is today", async () => {
    await open();
    expect(title()).toBe("Tuesday 8 December · today");
    await click("Week");
    expect(title()).toBe("Week of Mon 7 Dec · this week");
    expect(
      screen.getAllByRole("region").map((d) => d.getAttribute("aria-label") ?? title()),
    ).toEqual([
      "Week of Mon 7 Dec · this week",
      "Mon 7 Dec",
      "Tue 8 Dec",
      "Wed 9 Dec",
      "Thu 10 Dec",
      "Fri 11 Dec",
      "Sat 12 Dec",
      "Sun 13 Dec",
    ]);
    const names = column("Wed 9 Dec").getAllByRole("button");
    expect(names.map((b) => b.querySelector(".sr-only")?.textContent)).toEqual([
      "Wed 9 Dec, 1 h deep work planned",
      "Lecture, Commitment, 09:15 to 11:00",
      "Thesis, Deep, 13:00 to 14:00",
    ]);
    expect(column("Tue 8 Dec").getByTestId("now-line")).toBeTruthy();
    expect(screen.getAllByTestId("now-line")).toHaveLength(1);
    expect(screen.getByTestId("week-deep").textContent).toBe("Deep work planned: 3 h");
  });

  it("fills the height of the window, and scrolls only when an hour would get too small", async () => {
    await open({ initialWeek: true });
    const height = () => document.querySelector<HTMLElement>("[data-day] ul")!.style.height;
    act(() => layout.resize(940));
    expect(height()).toBe("900px");
    act(() => layout.resize(400));
    expect(height()).toBe("480px");
    // A notice above it went away: the window tells nothing.
    layout.set(840);
    await changed("plan");
    expect(height()).toBe("800px");
  });

  it("compares the week with a target only when there is one", async () => {
    reply("loadWeek", weekPlan("2026-12-07", {}, { deepMinutes: 390, targetMinutes: 600 }));
    await open({ initialWeek: true });
    expect(screen.getByTestId("week-deep").textContent).toBe(
      "Deep work planned: 6 h 30 min of a 10 h target",
    );
  });

  it("opens a day from its heading, and comes back to its week", async () => {
    await open({ initialWeek: true });
    await click(/^Thu 10 Dec/);
    expect(title()).toBe("Thursday 10 December");
    await press("w");
    expect(callsTo("loadWeek").at(-1)).toEqual(["2026-12-10"]);
    await press("w");
    expect(title()).toBe("Thursday 10 December");
  });

  it("opens the day at the block pressed, also one the day has only once opened", async () => {
    await open({ initialWeek: true });
    await click("Thesis, Deep, 13:00 to 14:00");
    expect(callsTo("loadPlan").at(-1)).toEqual([WED, undefined]);
    expect(screen.getByTestId("selected-block").textContent).toBe("Thesis, Deep, 13:00 to 14:00");
    // In view: the timeline starts at 04:00, draws 1.2 px a minute, and shows what comes before.
    expect(scrolledTo.at(-1)).toBeCloseTo((780 - 240 - 90) * 1.2);
    // Another day has nothing selected.
    await press("]");
    expect(screen.getByTestId("selected-block").textContent).toBe("");
  });

  it("tells two events of the same name and hour apart", async () => {
    const exams = [
      draft("Exam", 540, 600, { kind: "commitment", eventId: "e1" }),
      draft("Exam", 540, 660, { kind: "commitment", eventId: "e2" }),
    ];
    reply("loadWeek", weekPlan("2026-12-07", { [WED]: exams }));
    const stored = exams.map((e, i) =>
      block(`x${i}`, e.title, e.startMin, e.endMin, { kind: e.kind, eventId: e.eventId }),
    );
    reply("loadPlan", dayPlan(stored, { date: WED }));
    await open({ initialWeek: true });
    await click("Exam, Commitment, 09:00 to 11:00");
    expect(screen.getByTestId("selected-block").textContent).toContain("09:00 to 11:00");
  });

  it("puts the focus on the title when you switch, so you know where you are", async () => {
    await open();
    expect(document.activeElement).toBe(document.body);
    const heading = () => screen.getByRole("heading", { level: 1 });
    screen.getByRole("button", { name: "Week" }).focus();
    await click("Week");
    expect(document.activeElement).toBe(heading());
    expect(title()).toContain("Week of");
    screen.getByRole("button", { name: /^Thu 10 Dec/ }).focus();
    await click(/^Thu 10 Dec/);
    expect(document.activeElement).toBe(heading());
    expect(title()).toContain("Thursday");
  });

  it("goes back to the right week even before the day has loaded", async () => {
    await open({ initialWeek: true, initialDate: "2026-12-16" });
    reply("loadPlan", () => new Promise(() => {}));
    await press("w");
    await press("w");
    expect(callsTo("loadWeek")).toEqual([["2026-12-16"], ["2026-12-16"]]);
  });

  it("fades the days that are over, and follows the clock", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    try {
      const write = [draft("Write", 540, 600)];
      reply("loadWeek", weekPlan("2026-12-07", { "2026-12-07": write, "2026-12-08": write }));
      await open({ initialWeek: true });
      const faded = (day: string) =>
        column(day)
          .getByRole("button", { name: /^Write/ })
          .className.includes("kind-locked");
      expect([faded("Mon 7 Dec"), faded("Tue 8 Dec")]).toEqual([true, false]);
      const before = callsTo("loadWeek").length;
      act(() => void vi.advanceTimersByTime(60_000));
      await settle();
      expect(callsTo("loadWeek").length).toBe(before + 1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("opens today as today: it moves on by itself at midnight", async () => {
    await open();
    await press("w");
    expect(callsTo("loadWeek").at(-1)).toEqual([undefined]);
    await click("Write chapter, Deep, 09:00 to 11:00");
    expect(callsTo("loadPlan").at(-1)).toEqual([undefined, undefined]);
    expect(screen.getByTestId("selected-block").textContent).toContain("Write chapter");
  });

  it("moves by weeks, and opens the same weekday there", async () => {
    await open();
    await press("w");
    await press("]");
    expect(callsTo("loadWeek").at(-1)).toEqual(["2026-12-14"]);
    expect(title()).toBe("Week of Mon 14 Dec");
    await click("Day");
    expect(title()).toBe("Tuesday 15 December");
    await press("w");
    await press("[");
    await press(".");
    expect(callsTo("loadWeek").at(-1)).toEqual([undefined]);
    await press("w");
    expect(title()).toBe("Tuesday 8 December · today");
  });

  it("exports the week once asked, without the titles if you say so", async () => {
    reply("exportWeek", { blocks: 3, path: "/downloads/bollingen-week-of-2026-12-07.ics" });
    await open({ initialWeek: true });
    await click("Export week…");
    expect(callsTo("exportWeek")).toEqual([]);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("alertdialog")).toBeNull();

    await click("Export week…");
    fireEvent.click(screen.getByRole("checkbox"));
    await click("Export");
    expect(callsTo("exportWeek")).toEqual([["2026-12-07", true]]);
    expect(screen.getByTestId("week-exported").textContent).toBe(
      "Exported 3 blocks to /downloads/bollingen-week-of-2026-12-07.ics",
    );
    // What it says is about that week; the titles stay out of the next one too, also after a day.
    await press("]");
    await press("w");
    await press("w");
    expect(screen.queryByTestId("week-exported")).toBeNull();
    refuse("exportWeek", "There is nothing to export");
    await click("Export week…");
    await click("Export");
    expect(callsTo("exportWeek").at(-1)).toEqual(["2026-12-14", true]);
    expect(screen.getByTestId("week-exported").textContent).toBe("There is nothing to export");
  });

  it("closes the export's question when the week changes, and says which week it is", async () => {
    await open({ initialWeek: true });
    screen.getByRole("button", { name: "Export week…" }).focus();
    await click("Export week…");
    await press("]");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }));
  });

  it("offers no export of a week that is over", async () => {
    reply("loadWeek", weekPlan("2026-11-30"));
    await open({ initialWeek: true, initialDate: "2026-12-02" });
    expect(title()).toBe("Week of Mon 30 Nov");
    expect(screen.queryByRole("button", { name: "Export week…" })).toBeNull();
  });

  it("keeps the week on screen when a later read fails, and says so", async () => {
    await open({ initialWeek: true });
    refuse("loadWeek", "database is locked");
    await changed("plan");
    expect(screen.getByRole("alert").textContent).toContain("database is locked");
    expect(title()).toBe("Week of Mon 7 Dec · this week");
  });
});
