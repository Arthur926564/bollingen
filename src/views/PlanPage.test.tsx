import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Draft } from "../bindings/Draft";
import { callsTo, changed, refuse, reply, resetApi, settle } from "../test/api";
import { block, dayPlan, weekPlan } from "../test/fixtures";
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

beforeEach(() => {
  Element.prototype.scrollTo ??= () => {};
  reply("recurringList", []);
  reply("loadPlan", (date) =>
    dayPlan(
      // A day planned by opening it: its blocks have an id only here.
      date === WED
        ? [
            block("w1", "Lecture", 555, 660, { kind: "commitment" }),
            block("w2", "Thesis", 780, 840),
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
          [WED]: [draft("Lecture", 555, 660, { kind: "commitment" }), draft("Thesis", 780, 840)],
        }),
  );
});
afterEach(() => {
  cleanup();
  resetApi();
});

async function open(over: Partial<React.ComponentProps<typeof PlanPage>> = {}) {
  render(
    <PlanPage
      hasOpenSession={false}
      onSessionStarted={() => {}}
      onOpenTimetable={() => {}}
      leftAlone={[]}
      onLeaveAlone={() => {}}
      onLost={() => {}}
      {...over}
    />,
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
    expect(screen.getAllByRole("region").map((d) => d.getAttribute("aria-label"))).toEqual([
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
    // Another day has nothing selected.
    await press("]");
    expect(screen.getByTestId("selected-block").textContent).toBe("");
  });

  it("opens today as today: it moves on by itself at midnight", async () => {
    await open({ initialWeek: true });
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

  it("keeps the week on screen when a later read fails, and says so", async () => {
    await open({ initialWeek: true });
    refuse("loadWeek", "database is locked");
    await changed("plan");
    expect(screen.getByRole("alert").textContent).toContain("database is locked");
    expect(title()).toBe("Week of Mon 7 Dec · this week");
  });
});
