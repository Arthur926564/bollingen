import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../lib/api", async () => ({ api: (await import("../test/api")).fakeApi }));

import { Mini } from "../Mini";
import { BlockingView } from "../views/BlockingView";
import { useDeleteSession } from "./session/useDeleteSession";
import { Focus } from "../views/Focus";
import { ShutdownView } from "../views/ShutdownView";
import { refuse, reply, resetApi, settle } from "../test/api";
import { openSession } from "../test/fixtures";
import { ErrorBoundary } from "./ErrorBoundary";

afterEach(() => {
  cleanup();
  resetApi();
  vi.restoreAllMocks();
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
    refuse("getSettings", "database is locked");
    const sessions = { loaded: true, open: null, awaitingLog: [] };
    const requests = { startSignal: 0, endRequested: false, clearEndRequest: () => {} };
    const Page = () => (
      <Focus sessions={sessions} requests={requests} deletion={useDeleteSession(false)} />
    );
    render(<Page />);
    await settle();
    expect(screen.getByRole("alert").textContent).toBe("database is locked");
  });

  it("Blocking shows a status that can't be read", async () => {
    reply("blocklist", []);
    refuse("blockingStatus", "status unavailable");
    render(<BlockingView />);
    await settle();
    expect(screen.getByRole("alert").textContent).toBe("status unavailable");
  });

  it("Shutdown shows why it has nothing to show", () => {
    render(
      <ShutdownView
        state={undefined}
        loadError="no such table"
        unlogged={0}
        onOpenLog={() => {}}
        onOpenPlan={() => {}}
        onOpenReview={() => {}}
      />,
    );
    expect(screen.getByRole("alert").textContent).toBe("no such table");
  });
});

describe("the mini window", () => {
  it("shows a failed button in place of the intention, then the intention again", async () => {
    vi.useFakeTimers();
    reply("currentSession", openSession());
    reply("awaitingLog", []);
    refuse("recordDistraction", "session already ended");
    render(<Mini />);
    await settle();
    expect(screen.getByTestId("mini-intention").textContent).toBe("Write the chapter");
    fireEvent.click(screen.getByTitle("Log an urge you resisted"));
    await settle();
    expect(screen.getByTestId("mini-error").textContent).toBe("session already ended");
    act(() => vi.advanceTimersByTime(6000));
    expect(screen.queryByTestId("mini-error")).toBeNull();
    expect(screen.getByTestId("mini-intention")).toBeTruthy();
  });
});
