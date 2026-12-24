import assert from "node:assert/strict";
import { test } from "node:test";
import { at, startingAt } from "./clock.mjs";
import { freshDataDir, launch, waitFor } from "./harness.mjs";

const blocks = (app) =>
  app.execute(`return [...document.querySelectorAll('[data-block]')].map(b => ({
    kind: b.dataset.kind, text: b.innerText.trim().replace(/\\n/g, ' '), selected: b.getAttribute('aria-current') === 'true',
    locked: 'locked' in b.dataset }))`);

/** Viewport point at minute `min` on the timeline. */
const pointAt = (app, min) =>
  app.execute(
    `const t = document.querySelector('[data-testid=timeline]').getBoundingClientRect();
     return { x: t.left + 120, y: t.top + (arguments[0] - 240) * 1.2 };`,
    min,
  );

test("a title or time still being typed survives a press on the timeline", async () => {
  const app = await launch({ dataDir: freshDataDir(), env: startingAt(at(0, 10)) });
  const shown = async () => (await blocks(app)).map((b) => b.text);
  /** Waits for these blocks; if they don't come, says what is there instead. */
  const sees = (want, what) =>
    waitFor(async () => (await shown()).join() === want.join(), what).catch(async (e) => {
      const field = await app.execute(
        "return document.querySelector('input[name=blockTitle]')?.value ?? null",
      );
      throw new Error(`${e.message}; blocks: ${await shown()}; title field: ${field}`);
    });
  const press = async (min) => app.drag(await pointAt(app, min), await pointAt(app, min));
  try {
    await app.goTo("plan");
    await app.waitForText("No blocks yet");
    await app.drag(await pointAt(app, 660), await pointAt(app, 720));
    await sees(["Untitled 11:00–12:00"], "first block");
    await app.type("input[name=blockTitle]", "Write");
    await app.drag(await pointAt(app, 750), await pointAt(app, 795));
    await sees(["Write 11:00–12:00", "Untitled 12:30–13:15"], "title, next drawn");
    await app.type("input[name=blockTitle]", "Email");
    await press(690);
    await sees(["Write 11:00–12:00", "Email 12:30–13:15"], "title, other pressed");
    await app.type("input[name=blockEnd]", "12:15");
    await press(900);
    await sees(["Write 11:00–12:15", "Email 12:30–13:15"], "time, empty pressed");
    await press(690);
    await app.type("input[name=blockTitle]", "Draft");
    await app.drag(await pointAt(app, 690), await pointAt(app, 675));
    await sees(["Draft 10:45–12:00", "Email 12:30–13:15"], "title, block dragged");
    const stored = async () =>
      (await app.invoke("plan_load", { date: null, revision: null })).blocks.map((b) => b.title);
    await waitFor(async () => (await stored()).join() === "Draft,Email", "saved");
  } finally {
    await app.quit();
  }
});

test("plan a day, re-plan from now, start a session from a deep block", async () => {
  const dataDir = freshDataDir();
  let app = await launch({ dataDir, env: startingAt(at(0, 10)) });
  try {
    await app.goTo("plan");
    await app.waitForText("today", "[data-testid=plan-date]");
    await app.waitForText("No blocks yet");

    // Keyboard: new block at the current time, named straight away.
    await app.press("n");
    await waitFor(
      () => app.execute("return document.activeElement?.name === 'blockTitle'"),
      "title focus",
    );
    await app.type("input[name=blockTitle]", "Write chapter 3");
    await app.press("Enter");
    await app.press("Escape");
    await waitFor(
      async () => (await blocks(app))[0]?.text === "Write chapter 3 10:00–11:00",
      "first block",
    );

    // Mouse: draw a block from 11:30 to 12:30, then make it shallow and move it 15 min later.
    await app.drag(await pointAt(app, 690), await pointAt(app, 750));
    await waitFor(async () => (await blocks(app)).length === 2, "drawn block");
    await app.type("input[name=blockTitle]", "Email and chat");
    await app.press("Enter");
    await app.press("t");
    await app.press("Shift", "ArrowDown");
    await waitFor(async () => {
      const b = (await blocks(app))[1];
      return b?.kind === "shallow" && b.text === "Email and chat 11:45–12:45";
    }, "edited block");

    // Resize it with the mouse by dragging its bottom edge to 13:00.
    const edge = await app.execute(
      `const r = document.querySelectorAll('[data-block]')[1].getBoundingClientRect(); return { x: r.left + 40, y: r.bottom - 2 };`,
    );
    await app.drag(edge, await pointAt(app, 780));
    await waitFor(async () => (await blocks(app))[1]?.text.endsWith("11:45–13:00"), "resized");
    await app.press("Escape");
    await app.waitForText("1 h 15 min", "[data-testid=total-shallow]");

    // Delete it, think again: Ctrl Z brings it back, and the next edit keeps it.
    await app.press("j");
    await app.press("j");
    await app.press("Delete");
    await app.waitForText("Deleted “Email and chat”.", "[data-testid=undo]");
    await app.screenshot("m4-undo");
    await app.press("Control", "z");
    await waitFor(async () => (await blocks(app)).length === 2, "undone");
    await app.press("t");
    await waitFor(async () => (await blocks(app))[1]?.kind === "break", "edited after the undo");
    for (let i = 0; i < 4; i++) await app.press("t");
    await waitFor(async () => (await blocks(app))[1]?.kind === "shallow", "shallow again");
    // Half a title typed, then another screen: the title is saved on the way out.
    await app.press("Enter");
    await app.type("input[name=blockTitle]", "Email");
    await app.goTo("scoreboard");
    await app.goTo("plan");
    await waitFor(async () => (await blocks(app))[1]?.text === "Email 11:45–13:00", "title kept");
    await app.press("j");
    await app.press("j");
    await app.press("Enter");
    await app.type("input[name=blockTitle]", "Email and chat");
    await app.press("Enter");
    await app.press("Escape");
  } finally {
    await app.quit();
  }

  // 10:30: the morning went off plan.
  app = await launch({ dataDir, env: startingAt(at(0, 10, 30)) });
  try {
    await app.goTo("plan");
    await app.waitForText("Re-plan from now");
    await app.press("r");
    await app.waitForText("Re-planned at 10:30");
    await app.waitForText("1", "[data-testid=replans-day]");
    await app.waitForText("1", "[data-testid=replans-week]");
    const now = await blocks(app);
    assert.deepEqual(
      now.map((b) => [b.text, b.locked]),
      [
        ["Write chapter 3 10:00–10:30", true],
        ["Write chapter 3 10:30–11:00", false],
        ["Email and chat 11:45–13:00", false],
      ],
    );
    await app.screenshot("m4-replanned");

    // The first version is still there, read-only.
    await app.click("[aria-label=Revisions] button:nth-of-type(1)");
    await app.waitForText("Showing an earlier version");
    assert.equal((await blocks(app)).length, 2);
    await app.click("[aria-label=Revisions] button:nth-of-type(2)");
    await waitFor(async () => (await blocks(app)).length === 3, "back to latest");

    // Start a session from the remaining deep block.
    await app.press("j");
    await app.press("j");
    await waitFor(
      async () => (await blocks(app)).find((b) => b.selected)?.text.includes("10:30"),
      "selected remainder",
    );
    await app.press("s");
    await app.waitForText("Write chapter 3", "[data-testid=intention]");
    await waitFor(
      async () => /^(30:00|29:5\d)$/.test(await app.text("[data-testid=remaining]")),
      "30 min planned",
    );

    await app.goTo("plan");
    await app.waitForText("in session", "[data-testid=timeline]");
    await app.screenshot("m4-in-session");
  } finally {
    await app.quit();
  }
});

test("the move that makes room for a long block is only made when asked (D52)", async () => {
  const app = await launch({ dataDir: freshDataDir(), env: startingAt(at(0, 9)) });
  const starts = async () =>
    (await app.invoke("plan_load", { date: null, revision: null })).blocks.map(
      (b) => `${b.title} ${b.startMin}`,
    );
  try {
    const { date } = await app.invoke("plan_load", { date: null, revision: null });
    const row = (title, kind, startMin, endMin) => ({ title, kind, startMin, endMin });
    const blocks = [
      row("Write", "deep", 540, 570),
      row("Stand-up", "commitment", 600, 630),
      row("Report", "deep", 705, 795),
    ];
    await app.invoke("plan_save", { date, blocks });
    await app.goTo("plan");
    await app.waitForText("Move “Stand-up” from 10:00 to 09:45");
    await app.screenshot("m4-move");
    assert.deepEqual(await starts(), ["Write 540", "Stand-up 600", "Report 705"]);
    await app.clickButton("Move it");
    await waitFor(async () => (await starts())[1] === "Stand-up 585", "moved and saved");
    await app.clickButton("Undo");
    await waitFor(async () => (await starts())[1] === "Stand-up 600", "back again");
    await app.clickButton("Leave it there");
    await waitFor(
      () => app.execute("return !document.querySelector('[data-testid=move]')"),
      "not suggested again",
    );
  } finally {
    await app.quit();
  }
});
