import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "./App";
import { callsTo, changed, reply, request, resetApi, settle } from "./test/api";
import { stubDialog } from "./test/dialog";
import { block, dayPlan, settings, shutdownState } from "./test/fixtures";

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
