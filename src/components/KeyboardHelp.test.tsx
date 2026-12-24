import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useShortcuts } from "../lib/shortcuts";
import { stubDialog } from "../test/dialog";
import { KeyboardHelp } from "./KeyboardHelp";

function Page({ undo }: { undo: () => void }) {
  useShortcuts("undo", { undo });
  return null;
}

describe("KeyboardHelp", () => {
  beforeEach(stubDialog);
  afterEach(cleanup);

  it("lists Enter and Delete, and closes on Esc and ?", () => {
    const close = vi.fn();
    render(<KeyboardHelp onClose={close} />, { wrapper: StrictMode });
    expect(screen.getByText("Rename the block")).toBeTruthy();
    expect(screen.getByText("Delete the block")).toBeTruthy();
    expect(close).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: "Escape" });
    fireEvent.keyDown(document.body, { key: "?" });
    expect(close).toHaveBeenCalledTimes(2);
  });

  it("keeps the page's shortcuts quiet while it is open", () => {
    const undo = vi.fn();
    const { rerender } = render(
      <>
        <Page undo={undo} />
        <KeyboardHelp onClose={() => {}} />
      </>,
    );
    // Even with the focus on the page, where a click on the list's text can leave it.
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    expect(undo).not.toHaveBeenCalled();
    rerender(<Page undo={undo} />);
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    expect(undo).toHaveBeenCalledTimes(1);
  });
});
