import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearDrafts } from "../lib/drafts";
import { useSessionState } from "../lib/useSessionState";
import { callsTo, changed, refuse, reply, resetApi, settle } from "../test/api";
import { endedSession, openSession, session, settings } from "../test/fixtures";
import { Focus } from "./Focus";

vi.mock("../lib/api", async () => ({ api: (await import("../test/api")).fakeApi }));

/** As App shows it: the session's state, and the page. */
function Page() {
  const sessions = useSessionState();
  const requests = { startSignal: 0, endRequested: false, clearEndRequest: () => {} };
  return <Focus sessions={sessions} requests={requests} />;
}
const field = (name: string) =>
  document.querySelector<HTMLInputElement>(`[name="${name}"]`) as HTMLInputElement;
const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } });
const press = (key: string) => fireEvent.keyDown(document.body, { key });

beforeEach(() => {
  reply("getSettings", settings());
  reply("recentSessions", []);
  reply("currentSession", null);
  reply("awaitingLog", []);
});
afterEach(() => {
  cleanup();
  clearDrafts();
  resetApi();
});

describe("Focus", () => {
  it("goes from the start form to a pause note, the end and the log", async () => {
    render(<Page />);
    await settle();
    type("intention", "Write the chapter");
    fireEvent.click(screen.getByRole("button", { name: "50 min" }));
    fireEvent.submit(screen.getByRole("form", { name: "Start a deep session" }));
    expect(callsTo("startSession")).toEqual([
      [{ intention: "Write the chapter", location: "", rules: "", plannedMinutes: 50 }],
    ]);

    reply("currentSession", openSession());
    await changed("sessions");
    press(" ");
    expect(callsTo("pauseSession")).toHaveLength(1);

    const paused = { session: session({ status: "paused" }), pausedAt: 1 };
    reply("currentSession", openSession(paused));
    await changed("sessions");
    press("n");
    expect(document.activeElement).toBe(field("pauseNote"));
    type("pauseNote", "Lemma 4, the base case");
    fireEvent.keyDown(field("pauseNote"), { key: "Enter" });
    expect(callsTo("setPauseNote")).toEqual([["s1", "Lemma 4, the base case"]]);

    press("e");
    press("Enter");
    expect(callsTo("endSession")).toEqual([[false]]);

    reply("currentSession", null);
    reply("awaitingLog", [
      endedSession({ pauseNote: "Lemma 4, the base case", asksNextStep: true }),
    ]);
    await changed("sessions");
    type("accomplished", "Lemma 4");
    fireEvent.click(screen.getByRole("button", { name: /Focused/ }));
    // Ctrl Enter saves the log, with the focus on nothing as after a click.
    fireEvent.keyDown(document.body, { key: "Enter", ctrlKey: true });
    expect(callsTo("logSession")).toEqual([
      [
        "s1",
        {
          minutes: 40,
          quality: 4,
          accomplished: "Lemma 4",
          distractionNotes: "",
          nextStep: "Lemma 4, the base case",
        },
      ],
    ]);
  });

  it("keeps what you typed while you look at another page, until it is saved", async () => {
    const first = render(<Page />);
    await settle();
    type("intention", "Half a thought");
    first.unmount();

    const second = render(<Page />);
    await settle();
    expect(field("intention").value).toBe("Half a thought");
    // Only what you typed: the default length still follows Settings.
    second.unmount();
    reply("getSettings", settings({ defaultSessionMinutes: 25 }));
    const third = render(<Page />);
    await settle();
    expect([field("intention").value, field("plannedMinutes").value]).toEqual([
      "Half a thought",
      "25",
    ]);

    refuse("startSession", "database is locked");
    fireEvent.submit(screen.getByRole("form", { name: "Start a deep session" }));
    await settle();
    expect(screen.getByRole("alert").textContent).toBe("database is locked");
    third.unmount();
    const fourth = render(<Page />);
    await settle();
    expect(field("intention").value).toBe("Half a thought");

    reply("startSession", openSession());
    fireEvent.submit(screen.getByRole("form", { name: "Start a deep session" }));
    await settle();
    fourth.unmount();
    render(<Page />);
    await settle();
    expect(field("intention").value).toBe("");
  });

  it("starts at once where the last session stopped, or fills the form with it", async () => {
    reply("focusContext", {
      welcomeBack: null,
      lengthHistory: null,
      plan: null,
      pickUp: { localDate: "2026-12-07", intention: "Lemma 4", nextStep: "the base case" },
      lines: ["pickUp"],
    });
    render(<Page />);
    await settle();
    type("intention", "Something else");
    type("location", "Library");
    type("plannedMinutes", "900");
    fireEvent.click(screen.getByRole("button", { name: "Start now" }));
    expect(callsTo("startSession")).toEqual([]);
    type("plannedMinutes", "90");
    fireEvent.click(screen.getByRole("button", { name: "Start now" }));
    await settle();
    expect(callsTo("startSession")).toEqual([
      [{ intention: "Lemma 4", location: "Library", rules: "", plannedMinutes: 90 }],
    ]);
    // What you had typed for later is kept, on the next form too.
    cleanup();
    render(<Page />);
    await settle();
    expect(field("intention").value).toBe("Something else");
    fireEvent.click(screen.getByRole("button", { name: "Continue this" }));
    expect(field("intention").value).toBe("Lemma 4");
    expect(callsTo("startSession")).toHaveLength(1);
    // Filled in, then started: the form is empty next time.
    fireEvent.click(screen.getByRole("button", { name: "Start now" }));
    await settle();
    cleanup();
    render(<Page />);
    await settle();
    expect(field("intention").value).toBe("");

    // Only a length chosen for this start: the default is back next time.
    fireEvent.click(screen.getByRole("button", { name: "10 min" }));
    fireEvent.click(screen.getByRole("button", { name: "Start now" }));
    await settle();
    expect(callsTo("startSession").at(-1)).toMatchObject([{ plannedMinutes: 10 }]);
    cleanup();
    render(<Page />);
    await settle();
    expect(field("plannedMinutes").value).toBe("90");
  });

  it("keeps the log per session", async () => {
    reply("awaitingLog", [endedSession()]);
    const first = render(<Page />);
    await settle();
    type("accomplished", "Two pages");
    first.unmount();
    reply("awaitingLog", [endedSession({ session: session({ id: "s2", focusedMs: 0 }) })]);
    const other = render(<Page />);
    await settle();
    expect(field("accomplished").value).toBe("");
    other.unmount();
    reply("awaitingLog", [endedSession()]);
    render(<Page />);
    await settle();
    expect(field("accomplished").value).toBe("Two pages");
  });
});
