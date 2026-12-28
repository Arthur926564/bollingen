import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { at, startingAt } from "./clock.mjs";
import { freshDataDir, launch, waitFor } from "./harness.mjs";

const blocks = (app) =>
  app.execute(`return [...document.querySelectorAll('[data-block]')].map(b => ({
    kind: b.dataset.kind, recurring: b.hasAttribute('data-recurring'),
    text: b.innerText.trim().replace(/\\n/g, ' ') }))`);

/** Move `days` days forward in the plan (backward when negative). */
async function shift(app, days) {
  // One day at a time: a key pressed before the next day has loaded would move from the
  // old one again.
  for (let i = 0; i < Math.abs(days); i++) {
    const before = await app.text("[data-testid=plan-date]");
    await app.press(days > 0 ? "]" : "[");
    await waitFor(async () => (await app.text("[data-testid=plan-date]")) !== before, "moved");
  }
}

/**
 * Replace a filled text field's value and press Enter. WebDriver's clear doesn't empty a
 * React-controlled input that already has text, so set it the way the harness sets selects.
 */
async function fill(app, css, value) {
  await app.execute(
    `const el = document.querySelector(arguments[0]);
     el.focus();
     Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, arguments[1]);
     el.dispatchEvent(new Event("input", { bubbles: true }));`,
    css,
    value,
  );
  await app.press("Enter");
}

const only = async (app, title) => {
  const [b, ...rest] = await blocks(app);
  return rest.length === 0 && b?.kind === "commitment" && b.recurring && b.text.includes(title);
};

test("a weekly commitment repeats, follows edits, and stops", async () => {
  const dataDir = freshDataDir();
  const app = await launch({ dataDir, env: startingAt(at(0, 10)) });
  try {
    await app.goTo("plan");
    await app.waitForText("No blocks yet");

    // TA this afternoon, as a commitment.
    await app.press("n");
    await waitFor(
      () => app.execute("return document.activeElement?.name === 'blockTitle'"),
      "title focus",
    );
    await app.type("input[name=blockTitle]", "TA CS-200");
    await app.press("Enter");
    await app.clickButton("Commitment");
    await fill(app, "input[name=blockEnd]", "16:00");
    await fill(app, "input[name=blockStart]", "14:15");
    await waitFor(async () => {
      const [b] = await blocks(app);
      return b?.kind === "commitment" && b.text.endsWith("TA CS-200 14:15–16:00");
    }, "commitment block");

    // Repeat it on this weekday for 14 weeks.
    await app.clickButton("Repeat weekly");
    await app.clickButton("Repeat");
    await waitFor(async () => (await blocks(app))[0]?.recurring, "linked to its rule");
    await app.waitForText("Every", "[data-testid=repeat]");
    await app.screenshot("m10-repeat");

    // Tomorrow is free; next week has it.
    await app.press("Escape");
    await shift(app, 1);
    await app.waitForText("No blocks yet");
    await shift(app, 6);
    await waitFor(() => only(app, "TA CS-200 14:15–16:00"), "next week");

    // Rename next week's copy, then apply that to it and the following ones.
    await app.press("j");
    await fill(app, "input[name=blockTitle]", "TA CS-200 lab");
    await app.waitForText("Changed on this day only");
    await app.clickButton("Apply to following");
    await app.clickButton("Apply to this and following");
    await app.waitForText("Change repeat", "[data-testid=repeat]");

    await app.press("Escape");
    await shift(app, 7);
    await waitFor(() => only(app, "TA CS-200 lab"), "the week after follows");

    // Today keeps its name: edits apply from the day you make them. The rule split in two.
    await app.press(".");
    await waitFor(() => only(app, "TA CS-200 14:15"), "today unchanged");
    await app.press("Escape");
    await waitFor(
      async () =>
        (await app.execute("return document.querySelectorAll('[data-testid=rule]').length")) === 2,
      "two rules listed",
    );
    await app.waitForText("TA CS-200 lab", "aside");
    await app.screenshot("m10-summary");

    // Two weeks from now: delete this and later.
    await shift(app, 14);
    await waitFor(() => only(app, "TA CS-200 lab"), "two weeks out");
    await app.press("j");
    await app.clickButton("Delete this and later");
    await app.waitForText("No blocks yet");
    await shift(app, 7);
    await app.waitForText("No blocks yet");
    await shift(app, -14);
    await waitFor(() => only(app, "TA CS-200 lab"), "next week kept");
  } finally {
    await app.quit();
  }
});

test("the week shows days never opened as they will be, and leads to them (D67)", async () => {
  const app = await launch({ dataDir: freshDataDir(), env: startingAt(at(0, 10)) });
  const heading = (text) => app.waitForText(text, "main h1");
  /** What each day of the week on screen has. */
  const week = () =>
    app.execute(`return [...document.querySelectorAll('[data-day]')].map((d) =>
      [...d.querySelectorAll('[data-week-block]')].map((b) => b.title).join(' + '))`);
  const shows = (day, text) =>
    waitFor(async () => {
      const days = await week();
      if (days.length === 7 && days[day]?.includes(text)) return true;
      throw new Error(JSON.stringify(days));
    }, `${text} on day ${day}`);
  try {
    const { date } = await app.invoke("plan_load", { date: null, revision: null });
    const block = { kind: "deep", title: "Thesis", startMin: 540, endMin: 660 };
    await app.invoke("plan_save", { date, blocks: [block] });
    const { blocks: saved } = await app.invoke("plan_load", { date, revision: null });
    const repeat = { weekdays: [1, 2, 3, 4, 5, 6, 7], endsOn: null };
    await app.invoke("recurring_create", { date, blockId: saved[0].id, repeat });

    await app.goTo("plan");
    await heading("today");
    await app.press("w");
    await heading("this week");
    await app.press("]");
    await waitFor(async () => !(await app.text("main h1")).includes("this week"), "next week");
    for (let day = 0; day < 7; day++) await shows(day, "Thesis, Deep, 09:00 to 11:00");
    await app.waitForText("14 h", "[data-testid=week-deep]");
    await app.screenshot("m10-week");

    // A block of a day that has no plan yet: opening it there plans the day, and selects it.
    await app.click("[data-day]:nth-of-type(3) [data-week-block]");
    await app.waitForText("Thesis, Deep, 09:00 to 11:00", "[data-testid=selected-block]");
    await fill(app, "input[name=blockTitle]", "Thesis, chapter 2");
    await app.press("w");
    await shows(2, "Thesis, chapter 2, Deep");
    await shows(3, "Thesis, Deep");

    // The same week as a file for another calendar.
    await app.clickButton("Export week…");
    await app.waitForText("It is a copy", "[role=alertdialog]");
    await app.screenshot("m10-export");
    await app.click("[role=alertdialog] .btn-primary");
    await app.waitForText("Exported 7 blocks to", "[data-testid=week-exported]");
    const [file] = readdirSync(process.env.BOLLINGEN_EXPORT_DIR).filter((f) => f.endsWith(".ics"));
    const ics = readFileSync(join(process.env.BOLLINGEN_EXPORT_DIR, file), "utf8");
    assert.equal(ics.match(/BEGIN:VEVENT/g).length, 7);
    assert.match(ics, /SUMMARY:Thesis\\, chapter 2\r\n/);

    // It fits the window: the hours fill it to 40 px from its end, and nothing scrolls. In the
    // smallest one the hours keep a size to read, so they scroll; the days still all fit.
    for (const [width, height, scrolls] of [
      [1120, 780, false],
      [1600, 1000, false],
      [820, 560, true],
    ]) {
      await app.resize(width, height);
      await waitFor(async () => {
        const now = await app.execute(
          `const m = document.querySelector('main');
           const end = document.querySelector('[data-day] ul').getBoundingClientRect().bottom;
           return [innerWidth, m.scrollWidth - m.clientWidth, m.scrollHeight - m.clientHeight, innerHeight - end]`,
        );
        const [w, sideways, down, below] = now;
        if (w === width && sideways === 0 && (scrolls ? down > 0 : down === 0 && below < 42))
          return true;
        throw new Error(JSON.stringify(now));
      }, `the week in a window of ${width} by ${height}`);
      if (width === 1600) await app.screenshot("m10-week-large");
    }
  } finally {
    await app.quit();
  }
});
