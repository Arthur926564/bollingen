import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SESSION_UNDO_MS } from "../components/UndoNote";
import { useDeleteSession } from "../components/session/useDeleteSession";
import { clearDrafts } from "../lib/drafts";
import { useSessionState } from "../lib/useSessionState";
import { callsTo, changed, refuse, reply, resetApi, settle } from "../test/api";
import { endedSession, focusContext, openSession, session, settings } from "../test/fixtures";
import { Focus } from "./Focus";

vi.mock("../lib/api", async () => ({ api: (await import("../test/api")).fakeApi }));

/** As App shows it: the session's state, and the page. */
function Page({ startSignal = 0 }: { startSignal?: number }) {
  const sessions = useSessionState();
  const requests = { startSignal, endRequested: false, clearEndRequest: () => {} };
  const deletion = useDeleteSession(sessions.open !== null);
  return <Focus sessions={sessions} requests={requests} deletion={deletion} />;
}
const field = (name: string) =>
  document.querySelector<HTMLInputElement>(`[name="${name}"]`) as HTMLInputElement;
const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } });
const press = (key: string) => fireEvent.keyDown(document.body, { key });

const scrolled = vi.fn();
beforeEach(() => {
  // jsdom has no layout, so no scrolling either.
  Element.prototype.scrollIntoView = scrolled;
  scrolled.mockClear();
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
    const pickUp = { localDate: "2026-12-07", intention: "Lemma 4", nextStep: "the base case" };
    reply("focusContext", focusContext({ pickUp, lines: ["pickUp"] }));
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

describe("Past sessions", () => {
  const thesis = session({
    status: "completed",
    intention: "Thesis: chapter 2",
    loggedMinutes: 50,
    quality: 4,
    accomplished: "Two pages",
    nextStep: "the base case",
  });
  const found = { count: 1, minutes: 50, since: "2026-12-08", sessions: [thesis] };
  const list = () => screen.getByRole("list", { name: "Sessions found" });

  it("shows no search before there is anything to find", async () => {
    render(<Page />);
    await settle();
    expect(field("findWork")).toBeNull();
    expect(screen.queryByRole("button", { name: "Show all" })).toBeNull();
  });

  it("finds past work by its words, and adds it up", async () => {
    reply("recentSessions", [thesis]);
    reply("lookBack", (words) =>
      words === "exam" ? { count: 0, minutes: 0, since: null, sessions: [] } : found,
    );
    render(<Page />);
    await settle();
    type("findWork", " thesis ");
    await settle();
    expect(callsTo("lookBack")).toEqual([["thesis"]]);
    expect(screen.getByTestId("found").textContent).toBe(
      "1 session · 50 min counted · since Tue 8 Dec 2026",
    );
    expect(list().textContent).toContain("Two pages");
    expect(list().textContent).toContain("Next: the base case");

    type("findWork", "exam");
    await settle();
    expect(screen.getByTestId("found").textContent).toBe("Nothing found.");

    fireEvent.click(screen.getByRole("button", { name: "Back to recent" }));
    expect(field("findWork").value).toBe("");
    screen.getByRole("heading", { name: "Recent sessions" });
  });

  it("searches a two-line intention as one line", async () => {
    reply("recentSessions", [session({ intention: "Thesis\nchapter 2" })]);
    render(<Page />);
    await settle();
    fireEvent.click(screen.getByRole("button", { name: /^Thesis/ }));
    await settle();
    expect(callsTo("lookBack")).toEqual([["Thesis chapter 2"]]);
  });

  it("opens a session's work from the list, or the whole notebook", async () => {
    reply("recentSessions", [thesis]);
    reply("lookBack", { ...found, count: 201 });
    render(<Page />);
    await settle();
    fireEvent.click(screen.getByRole("button", { name: "Thesis: chapter 2" }));
    await settle();
    expect(field("findWork").value).toBe("Thesis: chapter 2");
    expect(document.activeElement).toBe(screen.getAllByRole("listitem")[0]);
    fireEvent.click(screen.getByRole("button", { name: "Back to recent" }));
    fireEvent.click(screen.getByRole("button", { name: "Show all" }));
    await settle();
    expect(callsTo("lookBack")).toEqual([["Thesis: chapter 2"], [""]]);
    expect(screen.getByTestId("found").textContent).toContain("the latest 1 are below");
    // Ctrl Enter in the search starts nothing.
    type("intention", "Half a thought");
    fireEvent.keyDown(field("findWork"), { key: "Enter", ctrlKey: true });
    expect(callsTo("startSession")).toEqual([]);
    // A session logged elsewhere, such as from the tray, joins the list.
    await changed("sessions");
    expect(callsTo("lookBack")).toHaveLength(3);
  });

  it("opens the list at the session you pressed, among others with the same words", async () => {
    const [newer, older] = [session({ id: "s2", intention: "Thesis" }), { ...thesis }];
    older.intention = "Thesis";
    reply("recentSessions", [newer, older]);
    reply("lookBack", { ...found, count: 2, sessions: [newer, older] });
    render(<Page />);
    await settle();
    fireEvent.click(screen.getAllByRole("button", { name: "Thesis" })[1] as HTMLElement);
    await settle();
    const [first, second] = screen.getAllByRole("listitem");
    expect(second?.getAttribute("aria-current")).toBe("true");
    expect(first?.getAttribute("aria-current")).toBeNull();
    expect(document.activeElement).toBe(second);
    expect(scrolled.mock.contexts).toEqual([second]);
    // Read again, also after a failure, it leaves the focus where you are.
    field("intention").focus();
    await changed("sessions");
    refuse("lookBack", "database is locked");
    await changed("sessions");
    reply("lookBack", { ...found, count: 2, sessions: [newer, older] });
    await changed("sessions");
    expect(document.querySelector("[aria-current=true]")).not.toBeNull();
    expect(document.activeElement).toBe(field("intention"));
    // Another search asks for no session in particular, and keeps the focus in the field.
    field("findWork").focus();
    type("findWork", "thes");
    await settle();
    expect(document.querySelector("[aria-current=true]")).toBeNull();
    expect(document.activeElement).toBe(field("findWork"));
    // The next one you press is shown just the same.
    fireEvent.click(screen.getByRole("button", { name: "Back to recent" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Thesis" })[0] as HTMLElement);
    await settle();
    expect(document.activeElement).toBe(screen.getAllByRole("listitem")[0]);
  });

  it("keeps the focus in the search when the session you pressed can't be shown", async () => {
    reply("recentSessions", [thesis]);
    refuse("lookBack", "database is locked");
    render(<Page />);
    await settle();
    fireEvent.click(screen.getByRole("button", { name: "Thesis: chapter 2" }));
    await settle();
    expect(screen.getByRole("alert").textContent).toBe("database is locked");
    expect(document.activeElement).toBe(field("findWork"));
    // Shown on a later try, it doesn't call you back from elsewhere.
    field("intention").focus();
    reply("lookBack", { ...found, count: 2, sessions: [thesis, session({ id: "s2" })] });
    await changed("sessions");
    expect(document.querySelector("[aria-current=true]")).not.toBeNull();
    expect(document.activeElement).toBe(field("intention"));
  });

  it("corrects a log where it stands, and Ctrl Enter means that form", async () => {
    const logged = { ...thesis, loggedAt: 5, focusedMs: 50 * 60_000 };
    reply("recentSessions", [logged]);
    reply("lookBack", { ...found, sessions: [logged, session({ id: "s2" })] });
    reply("endedSession", endedSession({ session: logged }));
    render(<Page />);
    await settle();
    type("intention", "A session I haven't started");
    fireEvent.click(screen.getByRole("button", { name: "Show all" }));
    await settle();
    // Only what was logged can be corrected.
    const correct = screen.getAllByRole("button", { name: /^Correct the log of/ });
    expect(correct).toHaveLength(1);

    fireEvent.click(correct[0] as HTMLElement);
    await settle();
    expect(document.activeElement).toBe(field("accomplished"));
    expect(
      [field("accomplished"), field("minutes"), field("nextStep")].map((f) => f.value),
    ).toEqual(["Two pages", "50", "the base case"]);
    type("accomplished", "Three pages");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(field("accomplished")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Correct the log of/ }));
    await settle();
    expect(field("accomplished").value).toBe("Two pages");

    type("accomplished", "Three pages");
    fireEvent.click(screen.getByRole("button", { name: /Absorbed/ }));
    // As after a mouse click: the focus is on nothing.
    const clock = vi.spyOn(performance, "now").mockReturnValue(1000);
    fireEvent.keyDown(document.body, { key: "Enter", ctrlKey: true });
    await settle();
    expect(callsTo("startSession")).toEqual([]);
    expect(callsTo("logSession")).toEqual([
      [
        "s1",
        {
          minutes: 50,
          quality: 5,
          accomplished: "Three pages",
          distractionNotes: "",
          nextStep: "the base case",
        },
      ],
    ]);
    expect(field("accomplished")).toBeNull();

    // Closed again, the key belongs to the start form, unless it was only pressed twice.
    fireEvent.keyDown(document.body, { key: "Enter", ctrlKey: true });
    expect(callsTo("startSession")).toEqual([]);
    clock.mockReturnValue(1500);
    fireEvent.keyDown(document.body, { key: "Enter", ctrlKey: true });
    expect(callsTo("startSession")).toHaveLength(1);
    clock.mockRestore();
  });

  it("gives the focus back to Correct, also when the next frame comes before the button", async () => {
    vi.stubGlobal("requestAnimationFrame", (frame: () => void) => (frame(), 0));
    const logged = { ...thesis, loggedAt: 5 };
    reply("recentSessions", [logged]);
    reply("lookBack", { ...found, sessions: [logged] });
    reply("endedSession", endedSession({ session: logged }));
    render(<Page />);
    await settle();
    type("findWork", "thesis");
    await settle();
    fireEvent.click(screen.getByRole("button", { name: /^Correct the log of/ }));
    await settle();
    fireEvent.submit(screen.getByRole("form", { name: "Correct the log" }));
    await settle();
    expect(callsTo("logSession")).toHaveLength(1);
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: /^Correct the log of/ }),
    );
    vi.unstubAllGlobals();
  });

  it("closes a correction whose session is searched away, and leaves the focus in the search", async () => {
    const logged = { ...thesis, loggedAt: 5 };
    reply("recentSessions", [logged]);
    reply("lookBack", (words) =>
      words === "thesisx" ? { ...found, sessions: [] } : { ...found, sessions: [logged] },
    );
    reply("endedSession", endedSession({ session: logged }));
    render(<Page />);
    await settle();
    type("findWork", "thesis");
    await settle();
    fireEvent.click(screen.getByRole("button", { name: /^Correct the log of/ }));
    await settle();
    type("accomplished", "Half a correction");
    field("findWork").focus();
    type("findWork", "thesisx");
    await settle();
    type("findWork", "thesis");
    await settle();
    expect(field("accomplished")).toBeNull();
    expect(document.activeElement).toBe(field("findWork"));
    // What was typed is still there when it is opened again.
    fireEvent.click(screen.getByRole("button", { name: /^Correct the log of/ }));
    await settle();
    expect(field("accomplished").value).toBe("Half a correction");
  });

  it("gives Ctrl Enter to the correction, also when the start form comes after it", async () => {
    const logged = { ...thesis, loggedAt: 5 };
    reply("recentSessions", [logged]);
    reply("lookBack", { ...found, sessions: [logged] });
    reply("endedSession", endedSession({ session: logged }));
    reply("awaitingLog", [endedSession({ session: session({ id: "s2" }) })]);
    render(<Page />);
    await settle();
    fireEvent.click(screen.getByRole("button", { name: "Show all" }));
    await settle();
    fireEvent.click(screen.getByRole("button", { name: /^Correct the log of/ }));
    await settle();
    reply("awaitingLog", []);
    await changed("sessions");
    type("intention", "Not yet");
    fireEvent.keyDown(document.body, { key: "Enter", ctrlKey: true });
    await settle();
    expect(callsTo("startSession")).toEqual([]);
    expect(callsTo("logSession")).toHaveLength(1);
  });

  it("keeps the form and says why when a correction is refused", async () => {
    const logged = { ...thesis, loggedAt: 5 };
    reply("recentSessions", [logged]);
    reply("lookBack", { ...found, sessions: [logged] });
    reply("endedSession", endedSession({ session: logged }));
    refuse("logSession", "Minutes must be between 0 and 60, the length of the session.");
    render(<Page />);
    await settle();
    type("findWork", "thesis");
    await settle();
    fireEvent.click(screen.getByRole("button", { name: /^Correct the log of/ }));
    await settle();
    type("accomplished", "Three pages");
    fireEvent.submit(screen.getByRole("form", { name: "Correct the log" }));
    await settle();
    expect(screen.getByRole("alert").textContent).toMatch(/^Minutes must be/);
    expect(field("accomplished").value).toBe("Three pages");
  });
});

describe("Deleting a session", () => {
  const minutes = 60_000;
  const logged = (id: string, intention: string) =>
    session({ id, intention, status: "completed", loggedAt: 5, loggedMinutes: 2, quality: 3 });
  const all = (sessions: ReturnType<typeof session>[]) => ({
    count: sessions.length,
    minutes: 2,
    since: "2026-12-08",
    sessions,
  });
  const undoKey = () =>
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "z", ctrlKey: true });
  const deleteThis = () => screen.getByRole("button", { name: "Delete this session" });
  const deleteOf = (intention: string) =>
    screen.getByRole("button", { name: `Delete the session of Tue 8 Dec 2026: ${intention}` });
  const note = () => screen.queryByTestId("undo");

  it("takes back a session started by mistake, without logging it, and Ctrl Z returns it", async () => {
    reply("awaitingLog", [endedSession()]);
    // As the backend does: the pages hear of it before the call returns.
    reply("deleteSession", async () => {
      reply("awaitingLog", []);
      await changed("sessions");
      return null;
    });
    const { rerender } = render(<Page />);
    await settle();
    type("accomplished", "Two pages");
    fireEvent.click(deleteThis());
    await settle();
    expect(callsTo("deleteSession")).toEqual([["s1"]]);
    expect(callsTo("logSession")).toEqual([]);
    expect(note()?.textContent).toContain("Deleted “Write the chapter” (Tue 8 Dec)");
    // Not in the form's field, where Ctrl Z would be the field's own.
    expect(document.activeElement).toBe(
      screen.getByRole("heading", { name: "Start a deep session" }),
    );

    reply("awaitingLog", [endedSession()]);
    // From the keyboard: the button that has the focus goes.
    const button = screen.getByRole("button", { name: /^Undo/ });
    button.focus();
    fireEvent.click(button);
    await settle();
    await changed("sessions");
    expect(callsTo("restoreSession")).toEqual([["s1"]]);
    expect(note()).toBeNull();
    expect(field("accomplished").value).toBe("Two pages");
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Log your session" }));

    // A request to start still goes to the field, while the note shows.
    fireEvent.click(deleteThis());
    await settle();
    // The press came too soon after the last delete to count.
    expect(callsTo("deleteSession")).toHaveLength(1);
    const later = performance.now() + 600;
    const clock = vi.spyOn(performance, "now").mockReturnValue(later);
    fireEvent.click(deleteThis());
    await settle();
    clock.mockRestore();
    expect(callsTo("deleteSession")).toHaveLength(2);
    expect(document.activeElement).not.toBe(field("intention"));
    rerender(<Page startSignal={1} />);
    expect(document.activeElement).toBe(field("intention"));
  });

  it("can be undone for 30 seconds, and the start form doesn't take the focus after", async () => {
    reply("awaitingLog", [endedSession()]);
    render(<Page />);
    await settle();
    vi.useFakeTimers();
    reply("awaitingLog", []);
    fireEvent.click(deleteThis());
    await settle();
    await changed("sessions");
    act(() => void vi.advanceTimersByTime(SESSION_UNDO_MS - 1));
    expect(note()).not.toBeNull();
    act(() => void vi.advanceTimersByTime(1));
    expect(note()).toBeNull();
    expect(document.activeElement).not.toBe(field("intention"));
  });

  it("deletes one session on a double click, not the one that takes its place", async () => {
    const [first, second] = [logged("s1", "A mistake"), logged("s2", "Real work")];
    reply("recentSessions", [first, second]);
    reply("lookBack", all([first, second]));
    render(<Page />);
    await settle();
    fireEvent.click(screen.getByRole("button", { name: "Show all" }));
    await settle();
    let answer = (): void => {};
    reply("deleteSession", () => new Promise((done) => (answer = () => done(null))));
    fireEvent.click(deleteOf("A mistake"));
    fireEvent.click(deleteOf("A mistake"));
    reply("lookBack", all([second]));
    await changed("sessions");
    fireEvent.click(deleteOf("Real work"));
    answer();
    await settle();
    fireEvent.click(deleteOf("Real work"));
    await settle();
    expect(callsTo("deleteSession")).toEqual([["s1"]]);
    expect(note()?.textContent).toContain("Deleted “A mistake” (Tue 8 Dec, 2 min)");
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Past sessions" }));
  });

  it("leaves no dead end when the only session is deleted", async () => {
    const only = logged("s1", "A mistake");
    reply("recentSessions", [only]);
    reply("lookBack", all([only]));
    render(<Page />);
    await settle();
    screen.getByText("Press a session to read, correct or delete it.");
    fireEvent.click(screen.getByRole("button", { name: "A mistake" }));
    await settle();
    reply("recentSessions", []);
    reply("lookBack", { count: 0, minutes: 0, since: null, sessions: [] });
    fireEvent.click(deleteOf("A mistake"));
    await settle();
    await changed("sessions");
    screen.getByRole("heading", { name: "Recent sessions" });
    screen.getByText("Finished sessions appear here.");
    expect(note()).not.toBeNull();
  });

  it("goes back to the other sessions when the only one found is deleted", async () => {
    const [mistake, work] = [logged("s1", "A mistake"), logged("s2", "Real work")];
    reply("recentSessions", [mistake, work]);
    reply("lookBack", all([mistake]));
    render(<Page />);
    await settle();
    fireEvent.click(screen.getByRole("button", { name: "A mistake" }));
    await settle();
    // Refused: it stays where it is, and says why beside it.
    refuse("deleteSession", "database is locked");
    fireEvent.click(deleteOf("A mistake"));
    await settle();
    expect(deleteOf("A mistake").closest("li")?.textContent).toContain("database is locked");
    reply("deleteSession", null);
    reply("recentSessions", [work]);
    reply("lookBack", all([]));
    fireEvent.click(deleteOf("A mistake"));
    await changed("sessions");
    await settle();
    expect(field("findWork").value).toBe("");
    screen.getByRole("heading", { name: "Recent sessions" });
    screen.getByRole("button", { name: "Real work" });
  });

  it("undoes a delete that is still running, once it is done", async () => {
    reply("awaitingLog", [endedSession()]);
    let answer = (): void => {};
    reply("deleteSession", () => new Promise((done) => (answer = () => done(null))));
    render(<Page />);
    await settle();
    fireEvent.click(deleteThis());
    undoKey();
    await settle();
    expect(callsTo("restoreSession")).toEqual([]);
    answer();
    await settle();
    expect(callsTo("restoreSession")).toEqual([["s1"]]);
    expect(note()).toBeNull();
  });

  describe("fills the start form in again", () => {
    const mis = { location: "Library", rules: "No phone", plannedMinutes: 120 };
    const deleteIt = async (over: Partial<ReturnType<typeof session>> = {}) => {
      reply("awaitingLog", [endedSession({ session: session({ ...mis, ...over }) })]);
      render(<Page />);
      await settle();
      reply("awaitingLog", []);
      fireEvent.click(deleteThis());
      await settle();
      await changed("sessions");
    };
    const form = () =>
      ["intention", "location", "rules", "plannedMinutes"].map((name) => field(name).value);

    it("with what was never logged, until that is undone", async () => {
      await deleteIt();
      expect(form()).toEqual(["Write the chapter", "Library", "No phone", "120"]);
      undoKey();
      await settle();
      cleanup();
      render(<Page />);
      await settle();
      expect(form()).toEqual(["", "", "", "90"]);
    });

    it("but not over what you typed, nor from a planned block", async () => {
      render(<Page />);
      await settle();
      type("intention", "For later");
      cleanup();
      await deleteIt();
      expect(form()).toEqual(["For later", "", "", "90"]);
      cleanup();
      clearDrafts();
      vi.spyOn(performance, "now").mockReturnValue(1e9);
      await deleteIt({ planBlockKey: "k1" });
      expect(form()).toEqual(["", "", "", "90"]);
      vi.restoreAllMocks();
    });

    it("but not with one that was logged", async () => {
      const done = logged("s1", "A mistake");
      reply("recentSessions", [done]);
      reply("lookBack", all([done]));
      render(<Page />);
      await settle();
      fireEvent.click(screen.getByRole("button", { name: "Show all" }));
      await settle();
      fireEvent.click(deleteOf("A mistake"));
      await settle();
      cleanup();
      render(<Page />);
      await settle();
      expect(form()).toEqual(["", "", "", "90"]);
    });

    it("but not when it is refused", async () => {
      refuse("deleteSession", "database is locked");
      await deleteIt();
      expect(form()).toEqual(["", "", "", "90"]);
    });
  });

  it("offers it for a session that isn't logged, but not beside an open correction", async () => {
    const [done, waiting] = [logged("s1", "Done"), session({ id: "s2", intention: "Waiting" })];
    reply("recentSessions", [done, waiting]);
    reply("lookBack", all([done, waiting]));
    reply("endedSession", endedSession({ session: { ...done, focusedMs: 2 * minutes } }));
    render(<Page />);
    await settle();
    fireEvent.click(screen.getByRole("button", { name: "Show all" }));
    await settle();
    deleteOf("Waiting");
    fireEvent.click(screen.getByRole("button", { name: /^Correct the log of/ }));
    await settle();
    expect(screen.queryByRole("button", { name: /^Delete the session of .*Done$/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete this session" })).toBeNull();
    // Deleting another leaves the correction and what was typed in it.
    type("accomplished", "Half a correction");
    fireEvent.click(deleteOf("Waiting"));
    reply("lookBack", all([done]));
    await settle();
    await changed("sessions");
    expect(field("accomplished").value).toBe("Half a correction");
  });

  it("says why when it is refused, and offers no undo", async () => {
    reply("awaitingLog", [endedSession()]);
    refuse("deleteSession", "database is locked");
    render(<Page />);
    await settle();
    fireEvent.click(deleteThis());
    await settle();
    expect(screen.getByRole("alert").textContent).toBe("database is locked");
    expect(note()).toBeNull();
    // It can be tried again at once.
    reply("deleteSession", null);
    fireEvent.click(deleteThis());
    await settle();
    expect(callsTo("deleteSession")).toHaveLength(2);
    expect(note()).not.toBeNull();
    // A refused undo stays, to try again.
    refuse("restoreSession", "database is locked");
    undoKey();
    await settle();
    expect(screen.getByRole("alert").textContent).toBe("database is locked");
    expect(note()).not.toBeNull();
    // Done at last: the error goes with the note.
    reply("restoreSession", null);
    undoKey();
    await settle();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps an undo's error no longer than its note, nor past the next delete", async () => {
    const clock = vi.spyOn(performance, "now").mockReturnValue(1000);
    reply("awaitingLog", [endedSession()]);
    refuse("restoreSession", "database is locked");
    render(<Page />);
    await settle();
    fireEvent.click(deleteThis());
    await settle();
    undoKey();
    await settle();
    screen.getByRole("alert");
    clock.mockReturnValue(2000);
    fireEvent.click(deleteThis());
    await settle();
    expect(callsTo("deleteSession")).toHaveLength(2);
    expect(screen.queryByRole("alert")).toBeNull();
    clock.mockRestore();

    vi.useFakeTimers();
    // The timer of an offer made before the clock was faked can't be moved on: make another.
    vi.spyOn(performance, "now").mockReturnValue(9000);
    fireEvent.click(deleteThis());
    await settle();
    undoKey();
    await settle();
    screen.getByRole("alert");
    act(() => void vi.advanceTimersByTime(SESSION_UNDO_MS));
    expect(note()).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    vi.restoreAllMocks();
  });

  it("keeps the undo of a session deleted while another is being put back", async () => {
    const clock = vi.spyOn(performance, "now").mockReturnValue(1000);
    const [first, second] = [logged("s1", "First"), logged("s2", "Second")];
    reply("recentSessions", [first, second]);
    reply("lookBack", all([first, second]));
    let answer = (): void => {};
    reply("restoreSession", () => new Promise((done) => (answer = () => done(null))));
    render(<Page />);
    await settle();
    fireEvent.click(screen.getByRole("button", { name: "Show all" }));
    await settle();
    fireEvent.click(deleteOf("First"));
    await settle();
    undoKey();
    await settle();
    clock.mockReturnValue(2000);
    fireEvent.click(deleteOf("Second"));
    await settle();
    answer();
    await settle();
    expect(callsTo("restoreSession")).toEqual([["s1"]]);
    expect(note()?.textContent).toContain("Second");
    clock.mockRestore();
  });

  it("withdraws the undo once another session starts", async () => {
    reply("awaitingLog", [endedSession()]);
    render(<Page />);
    await settle();
    reply("awaitingLog", []);
    fireEvent.click(deleteThis());
    await settle();
    await changed("sessions");
    reply("currentSession", openSession({ session: session({ id: "s2" }) }));
    await changed("sessions");
    reply("currentSession", null);
    reply("awaitingLog", [endedSession({ session: session({ id: "s2" }) })]);
    await changed("sessions");
    deleteThis();
    expect(note()).toBeNull();
  });
});
