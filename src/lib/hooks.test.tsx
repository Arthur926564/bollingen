import { act, cleanup, renderHook } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Topic } from "../bindings/Topic";

const listeners = vi.hoisted(() => new Set<(topic: string) => void>());
vi.mock("./api", () => ({
  api: {
    onChanged: (handler: (topic: string) => void) => {
      listeners.add(handler);
      return () => listeners.delete(handler);
    },
  },
}));

import { useChanged } from "./useChanged";
import { useQuery } from "./useQuery";

const flush = () => act(async () => {});
const emit = (...topics: Topic[]) => {
  for (const t of topics) for (const l of [...listeners]) l(t);
};

/** A load whose answers the test gives by hand. */
function controlled() {
  const calls: { arg: string; answer: (value: string) => void }[] = [];
  const load = (arg: string) =>
    new Promise<string>((answer) => {
      calls.push({ arg, answer });
    });
  return { calls, load };
}

afterEach(cleanup);

describe("useQuery", () => {
  it("reads again when an argument changes, and drops the older answer", async () => {
    const { calls, load } = controlled();
    const { result, rerender } = renderHook(({ day }) => useQuery(load, day), {
      initialProps: { day: "mon" },
    });
    rerender({ day: "tue" });
    expect(calls.map((c) => c.arg)).toEqual(["mon", "tue"]);
    calls[1]?.answer("Tuesday");
    await flush();
    calls[0]?.answer("Monday");
    await flush();
    expect(result.current.data).toBe("Tuesday");
  });

  it("asked again and again while reading, reads once more", async () => {
    const { calls, load } = controlled();
    const { result } = renderHook(() => useQuery(load, "x"));
    act(() => {
      result.current.reload();
      result.current.reload();
      result.current.reload();
    });
    expect(calls).toHaveLength(1);
    calls[0]?.answer("old");
    await flush();
    expect(calls).toHaveLength(2);
    calls[1]?.answer("new");
    await flush();
    expect(result.current.data).toBe("new");
    expect(calls).toHaveLength(2);
  });

  it("keeps the last value when a reload fails, and says why", async () => {
    const load = vi.fn().mockResolvedValueOnce("v").mockRejectedValueOnce({ message: "locked" });
    const { result } = renderHook(() => useQuery(load));
    await flush();
    act(() => result.current.reload());
    await flush();
    expect(result.current).toMatchObject({ data: "v", error: "locked" });
  });

  it("settles under StrictMode's double mount", async () => {
    const load = vi.fn().mockResolvedValue("v");
    const { result } = renderHook(() => useQuery(load), { wrapper: StrictMode });
    await flush();
    expect(result.current.data).toBe("v");
  });
});

describe("a write that names several topics", () => {
  it("costs a page at most two reads, and other topics none", async () => {
    const { calls, load } = controlled();
    const { unmount } = renderHook(() => {
      const query = useQuery(load, "x");
      useChanged(["plan", "sessions", "settings"], query.reload);
    });
    calls[0]?.answer("first");
    await flush();
    act(() => emit("sessions", "settings", "plan", "blocking"));
    calls[1]?.answer("second");
    await flush();
    calls[2]?.answer("third");
    await flush();
    expect(calls).toHaveLength(3);
    act(() => emit("blocking"));
    expect(calls).toHaveLength(3);
    unmount();
    expect(listeners.size).toBe(0);
  });
});
