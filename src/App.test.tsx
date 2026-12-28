import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "./App";
import type { AppInfo } from "./bindings/AppInfo";
import { callsTo, changed, refuse, reply, request, resetApi, settle } from "./test/api";
import { stubDialog } from "./test/dialog";
import { stubLayout } from "./test/layout";
import {
  block,
  dayPlan,
  endedSession,
  openSession,
  reviewData,
  settings,
  shutdownState,
  weekPlan,
} from "./test/fixtures";

vi.mock("./lib/api", async () => ({ api: (await import("./test/api")).fakeApi }));

beforeEach(() => {
  stubDialog();
  reply("getSettings", settings());
  reply("currentSession", null);
  reply("awaitingLog", []);
});
afterEach(() => {
  cleanup();
  resetApi();
});

it("opens no help from the calm screen, then or later", async () => {
  reply("shutdownState", shutdownState({ done: true }));
  render(<App />);
  await settle();
  expect(screen.getByTestId("calm")).toBeTruthy();
  fireEvent.keyDown(document.body, { key: "?" });
  reply("shutdownState", shutdownState({ done: false }));
  await changed("shutdown");
  expect(screen.queryByTestId("calm")).toBeNull();
  expect(document.querySelector("dialog[open]")).toBeNull();
  fireEvent.keyDown(document.body, { key: "?" });
  await settle();
  expect(document.querySelector("dialog[open]")).not.toBeNull();
});

it("opens the week from the weekly review's last step", async () => {
  stubLayout();
  Element.prototype.scrollTo ??= () => {};
  reply("shutdownState", shutdownState());
  reply("review", reviewData());
  reply("loadWeek", weekPlan("2026-12-14"));
  render(<App />);
  await settle();
  fireEvent.keyDown(document.body, { key: "5", code: "Digit5" });
  await settle();
  fireEvent.click(screen.getByRole("button", { name: /Plan deep blocks/ }));
  await settle();
  fireEvent.click(screen.getByRole("button", { name: "See the week" }));
  await settle();
  expect(callsTo("loadWeek")).toEqual([["2026-12-14"]]);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Week of Mon 14 Dec");
});

it("saves a half-typed title when a global shortcut switches to Focus", async () => {
  Element.prototype.scrollTo ??= () => {};
  reply("shutdownState", shutdownState());
  reply("loadPlan", dayPlan([block("a", "Write", 540, 660)]));
  reply("recurringList", []);
  render(<App />);
  await settle();
  for (const key of ["2", "j"]) {
    fireEvent.keyDown(document.body, { key, code: key === "2" ? "Digit2" : "KeyJ" });
    await settle();
  }
  const title = document.querySelector<HTMLInputElement>("[name=blockTitle]") as HTMLInputElement;
  title.focus();
  fireEvent.change(title, { target: { value: "Write chapter 3" } });
  await request("focusStart");
  expect(document.querySelector("[name=blockTitle]")).toBeNull();
  expect(callsTo("savePlan").at(-1)).toMatchObject(["2026-12-08", [{ title: "Write chapter 3" }]]);
});

it("says so when a change to the plan is refused after you left it", async () => {
  Element.prototype.scrollTo ??= () => {};
  reply("shutdownState", shutdownState());
  reply("loadPlan", dayPlan([block("a", "Write", 540, 660)]));
  reply("recurringList", []);
  refuse("savePlan", "This block has started.");
  render(<App />);
  await settle();
  for (const key of ["2", "j"]) {
    fireEvent.keyDown(document.body, { key, code: key === "2" ? "Digit2" : "KeyJ" });
    await settle();
  }
  const title = document.querySelector<HTMLInputElement>("[name=blockTitle]") as HTMLInputElement;
  title.focus();
  fireEvent.change(title, { target: { value: "Write chapter 3" } });
  await request("focusStart");
  await settle();
  expect(screen.getByRole("alert").textContent).toBe(
    "Your last change to Tuesday 8 December wasn't saved. This block has started.",
  );
  fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
  expect(screen.queryByRole("alert")).toBeNull();
});

it("still says so when the change was refused just before the click that leaves", async () => {
  Element.prototype.scrollTo ??= () => {};
  reply("shutdownState", shutdownState());
  reply("loadPlan", dayPlan([block("a", "Write", 540, 660)]));
  reply("recurringList", []);
  refuse("savePlan", "This block has started.");
  render(<App />);
  await settle();
  for (const key of ["2", "j"]) {
    fireEvent.keyDown(document.body, { key, code: key === "2" ? "Digit2" : "KeyJ" });
    await settle();
  }
  const title = document.querySelector<HTMLInputElement>("[name=blockTitle]") as HTMLInputElement;
  fireEvent.change(title, { target: { value: "Write chapter 3" } });
  // Pressing the mouse takes the focus away, which saves; the click comes after.
  fireEvent.blur(title);
  await settle();
  fireEvent.click(screen.getByRole("button", { name: /^Focus/ }));
  await settle();
  expect(document.querySelector("[name=blockTitle]")).toBeNull();
  expect(screen.getByRole("alert").textContent).toBe(
    "Your last change to Tuesday 8 December wasn't saved. This block has started.",
  );
});

it("tells of a damaged database, until dismissed", async () => {
  reply("shutdownState", shutdownState());
  reply("appInfo", {
    ...({ version: "1", dataDir: "/data", dev: false, store: false } as AppInfo),
    recovered: { day: "2026-12-07", damaged: "/data/damaged-1.db" },
  });
  render(<App />);
  await settle();
  expect(screen.getByRole("alert").textContent).toBe(
    "The file with your data was damaged, so Bollingen opened its copy of Monday 7 December. " +
      "Anything you added after that copy was made is missing. The damaged file is kept: /data/damaged-1.db",
  );
  fireEvent.keyDown(document.body, { key: "7" });
  await settle();
  fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
  expect(screen.queryByText(/was damaged/)).toBeNull();
  expect(callsTo("recoverySeen")).toHaveLength(1);
});

it("tells of a database that was gone", async () => {
  reply("shutdownState", shutdownState());
  reply("appInfo", {
    ...({ version: "1", dataDir: "/data", dev: false, store: false } as AppInfo),
    recovered: { day: "2026-12-07", damaged: null },
  });
  render(<App />);
  await settle();
  expect(screen.getByRole("alert").textContent).toBe(
    "The file with your data was gone, so Bollingen opened its copy of Monday 7 December. " +
      "Anything you added after that copy was made is missing.",
  );
});

it("keeps the undo of a deleted session while you look at another page", async () => {
  reply("shutdownState", shutdownState());
  reply("recentSessions", []);
  reply("awaitingLog", [endedSession()]);
  render(<App />);
  await settle();
  reply("awaitingLog", []);
  fireEvent.click(screen.getByRole("button", { name: "Delete this session" }));
  await settle();
  await changed("sessions");
  fireEvent.click(screen.getByRole("button", { name: /^Settings/ }));
  await settle();
  // Shown where it happened: elsewhere, Ctrl Z may be another page's undo.
  expect(screen.queryByTestId("undo")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /^Focus/ }));
  await settle();
  expect(screen.getByTestId("undo").textContent).toContain("Deleted");
  expect(document.activeElement?.tagName).not.toBe("TEXTAREA");
  fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
  await settle();
  expect(callsTo("restoreSession")).toEqual([["s1"]]);
});

it("lifts the calm in the morning by itself, and never hides a session under it", async () => {
  vi.useFakeTimers();
  reply("shutdownState", shutdownState({ done: true }));
  render(<App />);
  await settle();
  expect(screen.getByTestId("calm")).toBeTruthy();
  reply("currentSession", openSession());
  await changed("sessions");
  expect(screen.queryByTestId("calm")).toBeNull();
  expect(screen.getByTestId("remaining")).toBeTruthy();
  reply("currentSession", null);
  await changed("sessions");
  expect(screen.getByTestId("calm")).toBeTruthy();
  reply("shutdownState", shutdownState({ done: false }));
  await act(async () => void vi.advanceTimersByTime(60_000));
  expect(screen.queryByTestId("calm")).toBeNull();
});

it("leads from the shutdown to a review that still waits, and drops the line once it is done", async () => {
  reply("shutdownState", shutdownState({ reviewWaiting: true }));
  render(<App />);
  await settle();
  fireEvent.keyDown(document.body, { key: "4" });
  await settle();
  expect(screen.getByTestId("review-waiting")).toBeTruthy();
  reply("shutdownState", shutdownState());
  await changed("review");
  expect(screen.queryByTestId("review-waiting")).toBeNull();
  reply("shutdownState", shutdownState({ reviewWaiting: true }));
  await changed("shutdown");
  fireEvent.click(screen.getByRole("button", { name: "Do it first" }));
  await settle();
  expect(document.querySelector("nav [aria-current=page]")?.textContent).toContain("Weekly review");
});
