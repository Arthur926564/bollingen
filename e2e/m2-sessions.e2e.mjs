import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import { test } from "node:test";
import { DAY, appToday, now, startingAt } from "./clock.mjs";
import { freshDataDir, launch, runCli, trayHost, waitFor, xkey } from "./harness.mjs";
import { seedSessions } from "./seed.mjs";

const count = (app) => app.text("[data-testid=distraction-count]").then(Number);

test("a full session: start, distractions, pause, end, log", async (t) => {
  const tray = await trayHost();
  t.after(() => tray.stop());
  const dataDir = freshDataDir();
  const app = await launch({ dataDir });
  try {
    await app.type("textarea[name=intention]", "Draft the methods section");
    await app.type("input[name=rules]", "No email");
    await app.clickButton("25 min");
    await app.screenshot("m2-start");
    await app.clickButton("Start session");

    await app.waitForText("Draft the methods section", "[data-testid=intention]");
    const background = () =>
      app.execute(
        "return getComputedStyle(document.querySelector('[data-depth]')).backgroundColor",
      );
    await waitFor(async () => (await background()) === "rgb(11, 36, 51)", "deep background");
    await waitFor(
      async () => /^24:5\d$/.test(await app.text("[data-testid=remaining]")),
      "countdown",
    );

    // Tray shows the remaining time, like a status bar would.
    const item = await waitFor(
      () => tray.read().find((i) => /^2[45]:\d\d$/.test(i.label)),
      "tray label",
    );
    assert.ok(item.menu.includes("Pause"), JSON.stringify(item));
    assert.ok(item.menu.includes("End session"));
    // The menu's first row counts down as well, updated in place (D34).
    const first = item.menu[0];
    await waitFor(
      () => tray.read().some((i) => /^2[45]:\d\d$/.test(i.menu[0]) && i.menu[0] !== first),
      "tray menu ticks",
    );

    // Distractions: in-app key, the CLI (compositor binding), the X11 global shortcut.
    await app.press("d");
    await waitFor(async () => (await count(app)) === 1, "in-app tally");
    runCli(dataDir, "--distraction");
    await waitFor(async () => (await count(app)) === 2, "CLI tally");
    xkey("Control_L", "Alt_L", "d");
    await waitFor(async () => (await count(app)) === 3, "global shortcut tally");
    // A mouse click leaves no focus behind, so Space below still pauses (plan 2.6).
    await app.click("[data-testid=distraction]");
    await waitFor(async () => (await count(app)) === 4, "clicked tally");
    await waitFor(() => tray.read().some((i) => i.menu.includes("Log an urge (4)")), "tray tally");

    // Pause from the keyboard; the timer stops and the tray says so.
    await app.press(" ");
    await app.waitForText("Paused");
    await waitFor(() => tray.read().some((i) => i.label.startsWith("Paused")), "tray paused");
    await waitFor(() => tray.read().some((i) => i.menu.includes("Resume")), "tray resume");
    const frozen = await app.text("[data-testid=remaining]");
    await sleep(1500);
    assert.equal(await app.text("[data-testid=remaining]"), frozen, "paused timer is frozen");
    // Where you stopped: N focuses the note; the shortcut's resume keeps what was typed.
    await app.press("n");
    await waitFor(
      () => app.execute("return document.activeElement?.name === 'pauseNote'"),
      "N focuses the note",
    );
    await app.type("input[name=pauseNote]", "Methods done to 2.3; next, the sampling");
    await app.screenshot("m2-paused");

    // Resume through the global shortcut, then end and log.
    xkey("Control_L", "Alt_L", "s");
    await app.waitForText("Working on");
    await app.waitForText(
      "You stopped at: Methods done to 2.3; next, the sampling",
      "[data-testid=stopped-at]",
    );
    await waitFor(() => tray.read().some((i) => i.menu.includes("Pause")), "tray pause again");
    await app.screenshot("m2-running");
    // Enter on a keyboard-focused control is that control's: Keep going keeps going.
    await app.press("e");
    await app.waitForText("End and log");
    await app.execute(
      `[...document.querySelectorAll("button")].find((b) => b.innerText.startsWith("Keep going")).focus()`,
    );
    await app.press("Enter");
    await waitFor(
      async () => !(await app.text("body")).includes("End and log"),
      "Keep going closed the end choices",
    );
    assert.ok((await app.text("body")).includes("Working on"), "still running");
    assert.equal(await app.text("[data-testid=intention]"), "Draft the methods section");
    await app.press("e");
    await app.waitForText("End and log");
    await app.press("Enter");

    await app.waitForText("Log your session", "h1");
    await app.waitForText("4 urges resisted");
    await waitFor(async () => (await background()) !== "rgb(11, 36, 51)", "surface background");
    await app.clickButton("Absorbed");
    await app.type("textarea[name=accomplished]", "Outline and first two paragraphs");
    // Looking something up on another screen loses nothing you typed.
    await app.goTo("plan");
    await app.goTo("focus");
    assert.equal(
      await app.value("textarea[name=accomplished]"),
      "Outline and first two paragraphs",
      "the log's draft is kept",
    );
    // It stopped before its plan, so the next step is asked for; the resumed pause's note
    // is not offered.
    assert.equal(
      await app.execute("return document.querySelector('textarea[name=nextStep]').value"),
      "",
    );
    await app.type("textarea[name=nextStep]", "Write up the sampling");
    await app.screenshot("m2-log");
    await app.clickButton("Save log");

    await app.waitForText("Start a deep session", "h1");
    await app.waitForText(
      "Draft the methods section: Write up the sampling",
      "[data-testid=context-pick-up]",
    );
    await app.waitForText("Start now");
    await app.clickButton("Continue this");
    await waitFor(
      async () =>
        (await app.execute("return document.querySelector('textarea[name=intention]').value")) ===
        "Draft the methods section",
      "Continue this fills the intention",
    );
    await app.waitForText("Draft the methods section", "[aria-label='Recent sessions']");
    await app.waitForText("felt 5/5", "[aria-label='Recent sessions']");
    await waitFor(() => tray.read().some((i) => i.menu.includes("Start session…")), "tray idle");
  } finally {
    await app.quit();
  }
});

test("a session interrupted by a crash comes back paused, without the lost time", async () => {
  const dataDir = freshDataDir();
  let app = await launch({ dataDir });
  try {
    await app.type("textarea[name=intention]", "Prove lemma 3");
    await app.press("Control", "Enter");
    await app.waitForText("Prove lemma 3", "[data-testid=intention]");
  } finally {
    await app.quit(); // The process is killed; no clean shutdown happens.
  }

  // Three hours later.
  app = await launch({ dataDir, env: startingAt(now() + 3 * 3600_000) });
  try {
    await app.waitForText("Paused");
    await app.waitForText("the computer slept");
    await app.waitForText("0 min focused");
    await app.screenshot("m2-interrupted");
    // A note typed just before an end from outside the window (the tray) still reaches the log.
    await app.type("input[name=pauseNote]", "Lemma 3: retry from the second case");
    await app.invoke("session_end", { abandoned: true });
    await app.waitForText("Session ended early");
    await app.waitForText("Log your session", "h1");
    await waitFor(
      async () =>
        (await app.execute("return document.querySelector('textarea[name=nextStep]')?.value")) ===
        "Lemma 3: retry from the second case",
      "the late note in the log",
    );
  } finally {
    await app.quit();
  }
});

test("abandoned and unlogged sessions never count as logged time", async () => {
  const dataDir = freshDataDir();
  const app = await launch({ dataDir });
  try {
    await app.type("textarea[name=intention]", "Something I'll give up on");
    await app.clickButton("Start session");
    await app.waitForText("Working on");
    await app.clickButton("End");
    await app.clickButton("End early");
    await app.waitForText("Session ended early");
    await app.waitForText("What got in the way? (optional)");
    await app.clickButton("Save log");
    await app.waitForText("(ended early)", "[aria-label='Recent sessions']");
    await app.waitForText("0 min", "[aria-label='Recent sessions']");
  } finally {
    await app.quit();
  }
});

test("the start form shows how long sessions planned there really ran", async () => {
  const dataDir = freshDataDir();
  let app = await launch({ dataDir });
  await app.quit();

  const day = appToday() - DAY;
  seedSessions(dataDir, [
    ...Array.from({ length: 6 }, () => ({ day, minutes: 68, planned: 90 })),
    // Started from planner blocks: planned as what was left of the block, so left out.
    ...Array.from({ length: 2 }, () => ({ day, minutes: 30, planned: 30, blockKey: "block" })),
  ]);

  app = await launch({ dataDir });
  try {
    await app.waitForText("Start a deep session", "h1");
    await app.waitForText(
      "Your last 6 sessions started here: planned 1 h 30 min, timer 1 h 8 min (medians).",
      "[data-testid=context-lengths]",
    );
  } finally {
    await app.quit();
  }
});
