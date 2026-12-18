import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NumberField } from "./NumberField";
import { TimeField } from "./plan/BlockPanel";

afterEach(cleanup);

function Minutes({ onSave }: { onSave: (n: number) => void }) {
  const [minutes, setMinutes] = useState(25);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSave(minutes);
      }}
    >
      <NumberField aria-label="Minutes" min={1} max={720} value={minutes} onChange={setMinutes} />
      <button type="button" onClick={() => setMinutes(90)}>
        90 min
      </button>
      <button type="submit">Start</button>
    </form>
  );
}

describe("NumberField (plan 2.9)", () => {
  const field = () => screen.getByLabelText<HTMLInputElement>("Minutes");

  it("keeps an emptied field empty while you type, then takes the new number", () => {
    const onSave = vi.fn();
    render(<Minutes onSave={onSave} />);
    fireEvent.change(field(), { target: { value: "" } });
    expect(field().value).toBe(""); // Number("") made it 0 before
    fireEvent.change(field(), { target: { value: "45" } });
    fireEvent.submit(field().form!);
    expect(onSave).toHaveBeenCalledWith(45);
  });

  it("marks an invalid number when you leave it, and the form refuses it", () => {
    render(<Minutes onSave={() => {}} />);
    fireEvent.change(field(), { target: { value: "0" } });
    expect(field().getAttribute("aria-invalid")).toBeNull(); // not while typing
    fireEvent.blur(field());
    expect(field().getAttribute("aria-invalid")).toBe("true");
    expect(field().title).toBe("At least 1.");
    expect(field().validationMessage).toBe("At least 1.");
    expect(field().form!.checkValidity()).toBe(false);
  });

  it("takes a value changed without an input event when you leave it", () => {
    render(<Minutes onSave={() => {}} />);
    field().value = ""; // what WebDriver's clear does
    fireEvent.blur(field());
    expect(field().value).toBe("");
    fireEvent.change(field(), { target: { value: "8" } });
    expect(field().value).toBe("8");
  });

  it("follows a value set from outside", () => {
    render(<Minutes onSave={() => {}} />);
    fireEvent.click(screen.getByText("90 min"));
    expect(field().value).toBe("90");
  });
});

describe("TimeField (plan 2.9)", () => {
  it("shows why a time was refused, and keeps the text", () => {
    const onCommit = vi.fn((text: string) =>
      text === "25:00" ? "Not a time in this day." : undefined,
    );
    render(
      <TimeField
        label="Starts"
        name="blockStart"
        value={540}
        disabled={false}
        onCommit={onCommit}
      />,
    );
    const input = screen.getByLabelText<HTMLInputElement>("Starts");
    fireEvent.change(input, { target: { value: "25:00" } });
    fireEvent.blur(input);
    expect(input.value).toBe("25:00");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText("Not a time in this day.")).toBeTruthy();
    fireEvent.change(input, { target: { value: "9:30" } });
    fireEvent.blur(input);
    expect(input.getAttribute("aria-invalid")).toBeNull();
    expect(screen.queryByText("Not a time in this day.")).toBeNull();
  });
});
