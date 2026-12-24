import { expect, test, vi } from "vitest";

// Subscribing takes a trip to the backend: what it says meanwhile is not heard.
const backend = vi.hoisted(() => ({
  heard: [] as ((e: { payload: unknown }) => void)[],
  subscribe: [] as (() => void)[],
}));
vi.mock("@tauri-apps/api/event", () => ({
  listen: (_name: string, handler: (e: { payload: unknown }) => void) =>
    new Promise((resolve) =>
      backend.subscribe.push(() => {
        backend.heard.push(handler);
        resolve(() => {});
      }),
    ),
}));

test("a screen just opened hears of a save that ends at that moment", async () => {
  const { api } = await import("./api");
  const say = (topic: string) => backend.heard.forEach((h) => h({ payload: topic }));
  api.onChanged(() => {});
  backend.subscribe.splice(0).forEach((done) => done());

  const opened = vi.fn();
  const leave = api.onChanged(opened);
  say("plan");
  expect(opened).toHaveBeenCalledExactlyOnceWith("plan");

  leave();
  say("plan");
  expect(opened).toHaveBeenCalledOnce();
});
