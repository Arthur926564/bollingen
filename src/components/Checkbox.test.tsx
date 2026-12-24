import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { flushSync } from "react-dom";
import { afterEach, expect, it, vi } from "vitest";
import { Checkbox } from "./Checkbox";

afterEach(cleanup);

it("asks for the other state, from the box or its label", () => {
  const onChange = vi.fn();
  const { rerender } = render(
    <label>
      <Checkbox checked={false} onChange={onChange} /> Water the plants
    </label>,
  );
  const box = screen.getByRole<HTMLInputElement>("checkbox");
  fireEvent.click(screen.getByText("Water the plants"));
  expect(onChange.mock.calls).toEqual([[true]]);
  expect(box.checked).toBe(false);
  rerender(<Checkbox checked onChange={onChange} />);
  fireEvent.click(screen.getByRole("checkbox"));
  expect(onChange).toHaveBeenLastCalledWith(false);
});

it("keeps a click that a redraw overtakes", () => {
  const onChange = vi.fn();
  let redraw = () => {};
  function Page() {
    const [n, setN] = useState(0);
    redraw = () => flushSync(() => setN((x) => x + 1));
    return <Checkbox checked={false} onChange={onChange} data-n={n} />;
  }
  render(<Page />);
  // An answer from the backend, between the browser's toggle and React's handler.
  document.addEventListener("click", () => redraw(), { capture: true, once: true });
  fireEvent.click(screen.getByRole("checkbox"));
  expect(onChange.mock.calls).toEqual([[true]]);
});
