import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";
import { EVIDENCE } from "../lib/evidence";
import { stubDialog } from "../test/dialog";
import { Page } from "./Page";

beforeEach(stubDialog);
afterEach(cleanup);

it("shows each claim with its strength, its limits and its source, when asked", () => {
  render(
    <Page title="Weekly review" why={EVIDENCE.review}>
      text
    </Page>,
  );
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /^Why\?/ }));
  const said = screen.getByRole("dialog", { name: "Why review the week" }).textContent;
  for (const c of EVIDENCE.review.claims) {
    expect(said).toContain(c.found);
    expect(said).toContain(c.limits);
    expect(said).toContain(c.sources[0]?.doi);
  }
  expect(said).toContain("Moderate");
  expect(said).toContain("nobody has tested whether this app makes people focus better");
  fireEvent.click(screen.getByRole("button", { name: /Close/ }));
  expect(screen.queryByRole("dialog")).toBeNull();
});
