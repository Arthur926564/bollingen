import { act } from "@testing-library/react";
import { vi } from "vitest";
import type { Topic } from "../bindings/Topic";
import type { api as realApi } from "../lib/api";

type Api = typeof realApi;
type Name = Exclude<keyof Api, "onChanged" | "onRequest" | "windowLabel">;
type Result<K extends Name> = Awaited<ReturnType<Api[K]>>;

const replies = new Map<string, (...args: never[]) => unknown>();
const listeners = new Set<(topic: Topic) => void>();
type WindowRequest = Parameters<Parameters<Api["onRequest"]>[0]>[0];
const requests = new Set<(what: WindowRequest) => void>();

/** Every backend call made, as `[name, ...args]`. */
export const calls: [name: string, ...args: unknown[]][] = [];
export const callsTo = (name: Name) =>
  calls.filter(([n]) => n === name).map(([, ...args]) => args as unknown);

/**
 * The backend, faked: use it as
 * `vi.mock("../lib/api", async () => ({ api: (await import("../test/api")).fakeApi }))`.
 * A call resolves to nothing unless a test sets its reply.
 */
export const fakeApi = new Proxy({} as Api, {
  get: (_, name: string) => {
    if (name === "windowLabel") return () => "main";
    if (name === "onRequest")
      return (handler: (request: WindowRequest) => void) => {
        requests.add(handler);
        return () => requests.delete(handler);
      };
    if (name === "onChanged")
      return (handler: (topic: Topic) => void) => {
        listeners.add(handler);
        return () => listeners.delete(handler);
      };
    return (stable[name] ??= async (...args: unknown[]) => {
      calls.push([name, ...args]);
      return replies.get(name)?.(...(args as never[]));
    });
  },
});
// One function per call, as in the real api: `useQuery` is given them.
const stable: Record<string, (...args: unknown[]) => Promise<unknown>> = {};

/** What a call answers: a value, or a function of its arguments. */
export function reply<K extends Name>(
  name: K,
  value: Result<K> | ((...args: Parameters<Api[K]>) => Result<K> | Promise<Result<K>>),
) {
  replies.set(name, (typeof value === "function" ? value : () => value) as () => unknown);
}

/** Make a call fail as the backend does. */
export function refuse(name: Name, message: string) {
  replies.set(name, () => Promise.reject({ kind: "io", message }));
}

/** The backend says these topics changed; the page reloads. */
export async function changed(...topics: Topic[]) {
  await act(async () => {
    for (const t of topics) for (const l of [...listeners]) l(t);
  });
}

/** A global shortcut or the tray asks the window for something. */
export const request = (what: WindowRequest) =>
  act(async () => requests.forEach((handler) => handler(what)));

/** Let the pending answers arrive. */
export const settle = () => act(async () => {});

export function resetApi() {
  replies.clear();
  calls.length = 0;
  vi.useRealTimers();
}
