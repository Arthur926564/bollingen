import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "./App";
import { changed, reply, resetApi, settle } from "./test/api";
import { stubDialog } from "./test/dialog";
import { settings, shutdownState } from "./test/fixtures";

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
