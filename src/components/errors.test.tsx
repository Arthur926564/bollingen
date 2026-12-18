import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Every backend call resolves to nothing unless a test sets its reply (plan 2.8).
const replies = vi.hoisted(() => new Map<string, () => Promise<unknown>>());
vi.mock("../lib/api", () => ({
  api: new Proxy(
    {},
    {
      get: (_, name: string) => {
        if (name === "onChanged") return () => () => {};
        if (name === "windowLabel") return () => "main";
        return (...args: unknown[]) => {
          void args;
          return (replies.get(name) ?? (() => Promise.resolve(undefined)))();
        };
      },
    },
  ),
}));

import type { OpenSession } from "../bindings/OpenSession";
import { Mini } from "../Mini";
import { BlockingView } from "../views/BlockingView";
import { Focus } from "../views/Focus";
import { ShutdownView } from "../views/ShutdownView";
import { ErrorBoundary } from "./ErrorBoundary";

const fail = (message: string) => () => Promise.reject({ kind: "io", message });
const ok = (value: unknown) => () => Promise.resolve(value);
const flush = () => act(async () => {});

afterEach(() => {
  cleanup();
  replies.clear();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("ErrorBoundary", () => {
  let broken = true;
  function Fragile() {
    if (broken) throw new Error("the plan has no day");
    return <p>Plan for today</p>;
  }
  beforeEach(() => {
    broken = true;
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("shows what broke on a page, and Try again draws it anew", () => {
    render(
      <ErrorBoundary page>
        <Fragile />
      </ErrorBoundary>,
    );
    expect(screen.getByRole("alert").textContent).toContain("This page stopped working.");
    expect(screen.getByRole("alert").textContent).toContain("the plan has no day");
    broken = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(screen.getByText("Plan for today")).toBeTruthy();
  });

  it("around the whole window, it offers a reload instead", () => {
    render(
      <ErrorBoundary>
        <Fragile />
      </ErrorBoundary>,
    );
    expect(screen.getByRole("button", { name: "Reload" })).toBeTruthy();
    expect(screen.queryByText(/sidebar/)).toBeNull();
  });
});

describe("a failed read is shown, never a blank screen", () => {
  it("Focus without its settings says why", async () => {
    replies.set("getSettings", fail("database is locked"));
    const sessions = { loaded: true, open: null, awaitingLog: [], reload: () => {} };
    const requests = { startSignal: 0, endRequested: false, clearEndRequest: () => {} };
    render(<Focus sessions={sessions} requests={requests} />);
    await flush();
    expect(screen.getByRole("alert").textContent).toBe("database is locked");
  });

  it("Blocking shows a status that can't be read", async () => {
    replies.set("blocklist", ok([]));
    replies.set("blockingStatus", fail("status unavailable"));
    render(<BlockingView />);
    await flush();
    expect(screen.getByRole("alert").textContent).toBe("status unavailable");
  });

  it("Shutdown shows why it has nothing to show", () => {
    render(<ShutdownView state={undefined} loadError="no such table" onOpenPlan={() => {}} />);
    expect(screen.getByRole("alert").textContent).toBe("no such table");
  });
});

describe("the mini window", () => {
  const open = {
    session: {
      id: "s1",
      intention: "Write the chapter",
      status: "running",
      plannedMinutes: 50,
    },
    focusedMs: 0,
    asOf: 0,
    distractionCount: 0,
    pauseNote: null,
    openPauseNote: null,
    pausedAt: null,
  } as unknown as OpenSession;

  it("shows a failed button in place of the intention, then the intention again", async () => {
    vi.useFakeTimers();
    replies.set("currentSession", ok(open));
    replies.set("awaitingLog", ok([]));
    replies.set("recordDistraction", fail("session already ended"));
    render(<Mini />);
    await flush();
    expect(screen.getByTestId("mini-intention").textContent).toBe("Write the chapter");
    fireEvent.click(screen.getByTitle("Log an urge you resisted"));
    await flush();
    expect(screen.getByTestId("mini-error").textContent).toBe("session already ended");
    act(() => vi.advanceTimersByTime(6000));
    expect(screen.queryByTestId("mini-error")).toBeNull();
    expect(screen.getByTestId("mini-intention")).toBeTruthy();
  });
});
