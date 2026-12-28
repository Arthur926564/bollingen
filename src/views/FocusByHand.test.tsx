import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useDeleteSession } from "../components/session/useDeleteSession";
import { clearDrafts } from "../lib/drafts";
import { useSessionState } from "../lib/useSessionState";
import { callsTo, changed, refuse, reply, resetApi, settle } from "../test/api";
import { endedSession, focusContext, session, settings } from "../test/fixtures";
import { Focus } from "./Focus";

vi.mock("../lib/api", async () => ({ api: (await import("../test/api")).fakeApi }));

function Page() {
  const sessions = useSessionState();
  const requests = { startSignal: 0, endRequested: false, clearEndRequest: () => {} };
  const deletion = useDeleteSession(sessions.open !== null);
  return <Focus sessions={sessions} requests={requests} deletion={deletion} />;
}

const timed = session({ status: "completed", loggedAt: 5, loggedMinutes: 50, quality: 4 });
const reading = session({
  id: "s2",
  intention: "Read the Pottier paper",
  status: "completed",
  loggedAt: 9,
  loggedMinutes: 90,
  quality: 4,
  accomplished: "Sections 1 to 3",
  noTimerReason: "In the library",
});

const field = (name: string) =>
  document.querySelector<HTMLInputElement>(`[name="${name}"]`) as HTMLInputElement;
const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } });
const form = () => screen.queryByRole("form", { name: "Add a session by hand" });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const open = () => press("Add a session by hand");
/** With the focus on nothing, as after a click. */
const submit = async () => {
  fireEvent.keyDown(document.body, { key: "Enter", ctrlKey: true });
  await settle();
};
const fillIn = () => {
  type("byHandIntention", "Read the Pottier paper");
  type("byHandStart", "14:00");
  type("byHandMinutes", "90");
  type("byHandAccomplished", "Sections 1 to 3");
  type("noTimerReason", "In the library");
  fireEvent.click(field("promised"));
};
const show = async () => {
  render(<Page />);
  await settle();
};

beforeEach(() => {
  Element.prototype.scrollIntoView = () => {};
  reply("getSettings", settings());
  reply("recentSessions", [timed]);
  reply("currentSession", null);
  reply("awaitingLog", []);
  reply("focusContext", focusContext());
  reply("addSessionByHand", reading);
});
afterEach(() => {
  cleanup();
  clearDrafts();
  resetApi();
  vi.restoreAllMocks();
});

it("adds a session by hand, says so, and Ctrl Enter starts nothing else", async () => {
  await show();
  type("intention", "Something for later");
  open();
  expect(document.activeElement).toBe(
    screen.getByRole("heading", { name: "Add a session by hand" }),
  );
  const warning =
    "Add only work you really did. An invented hour fools nobody but you, and a record you can't " +
    "trust is no use. This session will always say it was added by hand.";
  const said = document.activeElement?.getAttribute("aria-describedby") ?? "";
  expect(document.getElementById(said)?.textContent).toBe(warning);
  fillIn();
  press(/^Yesterday/);
  press(/Focused/);
  await submit();
  expect(callsTo("startSession")).toEqual([]);
  expect(callsTo("addSessionByHand")).toEqual([
    [
      {
        intention: "Read the Pottier paper",
        date: "2026-12-07",
        startMin: 840,
        noTimerReason: "In the library",
        log: { minutes: 90, quality: 4, accomplished: "Sections 1 to 3", distractionNotes: "" },
      },
    ],
  ]);
  expect(form()).toBeNull();
  expect(screen.getByTestId("found").textContent).toBe(
    "Added “Read the Pottier paper” (Tue 8 Dec, 1 h 30 min).",
  );
  expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Recent sessions" }));
  // The next one starts empty.
  open();
  expect(field("byHandIntention").value).toBe("");
});

it("suggests no time, and asks for everything, the promise each time", async () => {
  await show();
  open();
  expect([field("byHandStart").value, field("byHandMinutes").value]).toEqual(["", ""]);
  fillIn();
  const asked = ["byHandIntention", "byHandStart", "byHandAccomplished", "noTimerReason"];
  for (const name of [...asked, "byHandMinutes"]) {
    const { value } = field(name);
    type(name, "");
    await submit();
    expect(field(name).validity.valid, name).toBe(false);
    type(name, value);
  }
  fireEvent.click(field("promised"));
  await submit();
  expect(callsTo("addSessionByHand")).toEqual([]);

  // What you typed is kept while you look at another page; the promise isn't.
  fireEvent.click(field("promised"));
  cleanup();
  await show();
  open();
  expect(field("byHandAccomplished").value).toBe("Sections 1 to 3");
  expect(field("promised").checked).toBe(false);
});

it("stays about the day it was opened on", async () => {
  await show();
  open();
  const day = () => screen.getByRole("button", { pressed: true, name: /day/ }).textContent;
  expect(day()).toBe("Today Tue 8 Dec");
  reply("focusContext", focusContext({ today: "2026-12-09" }));
  await changed("sessions");
  expect(day()).toBe("Yesterday Tue 8 Dec");
});

it("says what a time before the day starts means, and refuses what isn't a time", async () => {
  await show();
  open();
  fillIn();
  type("byHandStart", "03:59");
  const night = screen.getByText("In the night after Tue 8 Dec.");
  expect(field("byHandStart").getAttribute("aria-describedby")).toBe(night.id);
  type("byHandStart", "04:00");
  expect(screen.queryByText(/^In the night/)).toBeNull();
  type("byHandStart", "afternoon");
  await submit();
  expect(field("byHandStart").validationMessage).toBe("Use a time like 14:00.");
  expect(callsTo("addSessionByHand")).toEqual([]);
});

it("keeps the form and says why when it is refused", async () => {
  refuse("addSessionByHand", "“Thesis”, from 14:00 to 15:00, already has part of that time.");
  await show();
  open();
  fillIn();
  await submit();
  expect(screen.getByRole("alert").textContent).toMatch(/^“Thesis”, from 14:00/);
  // Refused again for the same reason: brought into view again.
  const scroll = vi.spyOn(Element.prototype, "scrollIntoView");
  await submit();
  expect(scroll).toHaveBeenCalledWith({ block: "end" });
  expect(field("byHandAccomplished").value).toBe("Sections 1 to 3");
  press("Cancel");
  expect(form()).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Recent sessions" }));
  open();
  expect(field("byHandAccomplished").value).toBe("");
});

it("makes way for a search, and doesn't come back with the focus", async () => {
  reply("lookBack", { count: 1, minutes: 50, since: "2026-12-08", sessions: [timed] });
  await show();
  open();
  type("byHandIntention", "Half typed");
  field("findWork").focus();
  type("findWork", "thesis");
  await settle();
  expect(form()).toBeNull();
  type("findWork", "");
  await settle();
  expect(form()).toBeNull();
  expect(document.activeElement).toBe(field("findWork"));
  open();
  expect(field("byHandIntention").value).toBe("Half typed");
});

it("ends the undo of a delete, whose time it may have taken", async () => {
  reply("awaitingLog", [endedSession()]);
  await show();
  reply("awaitingLog", []);
  press("Delete this session");
  await settle();
  await changed("sessions");
  screen.getByTestId("undo");
  open();
  fillIn();
  refuse("addSessionByHand", "database is locked");
  await submit();
  screen.getByTestId("undo");
  reply("addSessionByHand", reading);
  await submit();
  expect(screen.queryByTestId("undo")).toBeNull();
});

it("keeps Ctrl Enter from the form above, also pressed twice", async () => {
  reply("awaitingLog", [endedSession()]);
  await show();
  open();
  await submit();
  expect(callsTo("logSession")).toEqual([]);
  fillIn();
  const clock = vi.spyOn(performance, "now").mockReturnValue(1000);
  await submit();
  expect(form()).toBeNull();
  await submit();
  expect(callsTo("logSession")).toEqual([]);
  clock.mockReturnValue(1500);
  await submit();
  expect(callsTo("logSession")).toHaveLength(1);
  expect(callsTo("addSessionByHand")).toHaveLength(1);
});

it("leaves the focus in a search begun before the answer", async () => {
  await show();
  open();
  fillIn();
  let answer = (): void => {};
  reply("addSessionByHand", () => new Promise((done) => (answer = () => done(reading))));
  await submit();
  field("findWork").focus();
  type("findWork", "t");
  answer();
  await settle();
  expect(document.activeElement).toBe(field("findWork"));
});

it("isn't offered before there is a session, nor while the day isn't known", async () => {
  reply("recentSessions", []);
  await show();
  expect(screen.queryByRole("button", { name: "Add a session by hand" })).toBeNull();
  cleanup();
  reply("recentSessions", [timed]);
  refuse("focusContext", "database is locked");
  await show();
  expect(screen.queryByRole("button", { name: "Add a session by hand" })).toBeNull();
});

it("is marked wherever it is listed, and in its correction", async () => {
  reply("recentSessions", [reading, timed]);
  reply("lookBack", { count: 1, minutes: 90, since: "2026-12-08", sessions: [reading] });
  reply("endedSession", endedSession({ session: reading, maxMinutes: 90 }));
  await show();
  const recent = screen.getByRole("list", { name: "Recent sessions" });
  expect(within(recent).getAllByText(/added by hand/)).toHaveLength(1);
  press("Read the Pottier paper");
  await settle();
  const found = screen.getByRole("list", { name: "Sessions found" });
  expect(found.textContent).toContain("1 h 30 min · added by hand");
  expect(found.textContent).toContain("No timer: In the library");
  press(/^Correct the log of/);
  await settle();
  const correction = screen.getByRole("form", { name: "Correct the log" });
  expect(correction.textContent).toContain(
    "Added by hand. Why the timer didn't run: In the library",
  );
  expect(correction.textContent).not.toContain("The timer measured");
  type("minutes", "60");
  expect(screen.queryByTestId("counted-hint")).toBeNull();
  expect(field("accomplished").required).toBe(true);
});
