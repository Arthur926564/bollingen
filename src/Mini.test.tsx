import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Mini } from "./Mini";
import { calls, callsTo, reply, resetApi, settle } from "./test/api";
import { openSession } from "./test/fixtures";

vi.mock("./lib/api", async () => ({ api: (await import("./test/api")).fakeApi }));

let line: HTMLElement;
beforeEach(async () => {
  // jsdom has no pointer capture.
  Element.prototype.setPointerCapture = () => {};
  reply("currentSession", openSession());
  reply("awaitingLog", []);
  render(<Mini />);
  await settle();
  line = screen.getByTestId("mini-intention");
});
afterEach(() => {
  cleanup();
  resetApi();
  vi.useRealTimers();
});

const at = (x: number, buttons = 1) => ({
  pointerId: 1,
  button: 0,
  buttons,
  screenX: x,
  screenY: 10,
  clientX: innerWidth / 4,
  clientY: innerHeight / 2,
});
const drags = () => calls.map(([name]) => name).filter((name) => name.startsWith("miniDrag"));
const aFrame = () => new Promise((done) => requestAnimationFrame(done));

it("moves when dragged by its text, and stops when let go", async () => {
  fireEvent.pointerDown(line, at(100));
  fireEvent.pointerMove(line, at(103));
  expect(drags()).toEqual([]);
  fireEvent.pointerMove(line, at(110));
  // Two moves in one frame are one.
  fireEvent.pointerMove(line, at(120));
  fireEvent.pointerMove(line, at(130));
  await aFrame();
  expect(drags()).toEqual(["miniDragStart", "miniDragMove"]);
  fireEvent.pointerMove(line, at(135));
  fireEvent.pointerUp(line, at(135, 0));
  fireEvent.pointerMove(line, at(140, 0));
  await aFrame();
  expect(drags()).toEqual(["miniDragStart", "miniDragMove", "miniDragMove", "miniDragEnd"]);
  expect(callsTo("miniDragStart")).toEqual([[0.25, 0.5]]);
});

it("ends a drag whose release it never heard", async () => {
  fireEvent.pointerDown(line, at(100));
  fireEvent.pointerMove(line, at(120));
  fireEvent.pointerMove(line, at(200, 0));
  expect(drags()).toEqual(["miniDragStart", "miniDragEnd"]);
});

it("starts again after a drag that never ended", async () => {
  for (const x of [100, 200]) {
    fireEvent.pointerDown(line, at(x));
    fireEvent.pointerMove(line, at(x + 20));
  }
  expect(drags()).toEqual(["miniDragStart", "miniDragEnd", "miniDragStart"]);
});

it("doesn't follow a finger", () => {
  fireEvent.pointerDown(line, { ...at(100), pointerType: "touch" });
  fireEvent.pointerMove(line, { ...at(150), pointerType: "touch" });
  expect(drags()).toEqual([]);
});

it("isn't dragged by a button, whose × hides it", async () => {
  const hide = screen.getByRole("button", { name: /^Hide until this session ends/ });
  fireEvent.pointerDown(hide, at(300));
  fireEvent.pointerMove(hide, at(340));
  expect(drags()).toEqual([]);
  fireEvent.click(hide);
  expect(callsTo("miniHide")).toHaveLength(1);
});

it("shows its controls for a while after a tap", async () => {
  const shell = line.closest("[data-depth]") as HTMLElement;
  vi.useFakeTimers();
  fireEvent.pointerDown(line, { ...at(100), pointerType: "touch" });
  expect(shell.hasAttribute("data-tapped")).toBe(false);
  fireEvent.click(line);
  expect(shell.hasAttribute("data-tapped")).toBe(true);
  await vi.advanceTimersByTimeAsync(5000);
  await settle();
  expect(shell.hasAttribute("data-tapped")).toBe(false);
});
