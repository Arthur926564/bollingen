import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { DAY, appToday, at, monday, startingAt } from "./clock.mjs";
import { freshDataDir, launch, waitFor } from "./harness.mjs";
import { seedSessions } from "./seed.mjs";

const PAST = "[aria-label='Sessions found']";
const FIND = "input[name=findWork]";
/** On Windows, Ctrl+Alt would take letters from AltGr (D63). */
const START_KEYS = process.platform === "win32" ? "Alt+Shift+S" : "Ctrl+Alt+S";

/** A semester: a thesis most days, and what came between. */
function semester() {
  const thesis = [
    ["Thesis: related work", "Read Danvy 2008 and Pottier 2017.\nOne paragraph on each.", ""],
    ["Thesis: soundness proof", "Lemma 4 done, except the let case.", "The let case, by induction"],
    ["Thèse, chapitre 2", "Three pages, rough.", ""],
  ];
  const other = [
    ["Exam sheet: databases", "Questions 1 to 6.", ""],
    ["Read https://example.org/" + "a-very-long-address-".repeat(9), "", ""],
    ["Reading group", "Notes for the thesis: compare with row types.", ""],
  ];
  return Array.from({ length: 60 }, (_, i) => {
    const [intention, accomplished, nextStep] = [...thesis, ...other][i % 6];
    return { day: appToday() - (i + 1) * DAY, minutes: 45, intention, accomplished, nextStep };
  });
}

test("past work is found by its words, and the whole notebook can be read", async () => {
  const dataDir = freshDataDir();
  let app = await launch({ dataDir });
  await app.waitForText("Finished sessions appear here.");
  assert.equal(await app.execute(`return document.querySelector("${FIND}")`), null);
  await app.quit();

  seedSessions(dataDir, semester());
  app = await launch({ dataDir });
  const summary = () => app.text("[data-testid=found]");
  const entries = () => app.execute(`return document.querySelectorAll("${PAST} li").length`);
  try {
    await app.waitForText("Thesis: related work", "[aria-label='Recent sessions']");
    await app.screenshot("m16-recent");
    await app.type(FIND, "these");
    await app.waitForText("Thèse, chapitre 2", PAST);

    await app.type(FIND, "thesis let");
    await app.waitForText("Next: The let case, by induction", PAST);
    await waitFor(async () => (await entries()) === 10, "only the sessions with both words");
    assert.match(await summary(), /^10 sessions · 7 h 30 min counted · since /);
    await app.screenshot("m16-found");
    assert.deepEqual(await app.axe(), []);
    const wide = `const m = document.querySelector("main"); return m.scrollWidth - m.clientWidth`;
    assert.equal(await app.execute(wide), 0, "a long address stays on the page");

    // A correction, in place: saved, still found, and the timer's own minutes stay beside yours.
    await app.clickButton("Correct");
    await app.waitForText("Correct this log", PAST);
    await app.screenshot("m16-correct");
    assert.deepEqual(await app.axe(), []);
    await app.type("textarea[name=accomplished]", "Lemma 4 done, the let case too.");
    await app.type("input[name=minutes]", "40");
    await app.press("Control", "Enter");
    await app.waitForText("Lemma 4 done, the let case too.", PAST);
    await app.waitForText("40 min counted · timer 45", PAST);
    await waitFor(async () => (await summary()).startsWith("10 sessions · 7 h 25 min"), "new sum");
    await waitFor(
      () => app.execute("return document.activeElement?.dataset.correct !== undefined"),
      "the focus back on Correct",
    );
    assert.equal(
      await app.execute("return document.querySelector('[data-testid=intention]')"),
      null,
    );

    await app.type(FIND, "holiday");
    await app.waitForText("Nothing found.");
    await app.clickButton("Back to recent");
    await app.waitForText("Recent sessions", "h2");

    // One press on a session shows all of the same work.
    await app.clickButton("Thesis: related work");
    await app.waitForText("One paragraph on each.", PAST);
    await app.clickButton("Back to recent");
    await app.clickButton("Show all");
    await waitFor(async () => (await entries()) === 60, "every session");
    assert.equal(await app.execute(wide), 0, "a long address stays on the page");
    await app.screenshot("m16-all");
  } finally {
    await app.quit();
  }
});

test("a session started or logged by mistake can be taken back", async () => {
  const dataDir = freshDataDir();
  let app = await launch({ dataDir });
  const note = () => app.text("[data-testid=undo]");
  const focused = (css) =>
    app.execute(`return document.activeElement === document.querySelector("${css}")`);
  const work = async (intention) => {
    await app.waitForText("Start a deep session", "h1");
    await app.type("textarea[name=intention]", intention);
    await app.clickButton("Start session");
    await app.waitForText(intention, "[data-testid=intention]");
    const timerTop = () =>
      app.execute(
        "return Math.round(document.querySelector('[role=timer]').getBoundingClientRect().top)",
      );
    // Also in a window too narrow for all the buttons on one line.
    for (const width of [1000, 1120]) {
      await app.resize(width, 749);
      await sleep(200);
      const top = await timerTop();
      await app.press("e");
      await app.waitForText("End and log");
      await app.waitForText("Started by mistake? End it, then delete it on the next page.");
      assert.equal(await timerTop(), top, `the end choices don't move the timer (${width})`);
      if (width === 1000) {
        await app.press("Escape");
        await app.waitForText("Mini window");
      }
    }
    await app.screenshot("m16-mis-start");
    await app.press("Enter");
    await app.waitForText("Log your session", "h1");
  };
  try {
    // Never logged: gone from its form, back with a real Ctrl Z, gone again.
    await work("Pressed by mistake");
    await app.type("textarea[name=accomplished]", "Nothing, really");
    await app.screenshot("m16-delete-form");
    await app.clickButton("Delete this session");
    await app.waitForText("Deleted “Pressed by mistake”", "[data-testid=undo]");
    await app.waitForText("Start a deep session", "h1");
    await app.waitForText("Finished sessions appear here.");
    await waitFor(() => focused("h1"), "the focus on the title, not in the form");
    // Wrong only in its length, say: the words are back in the form.
    assert.equal(await app.value("textarea[name=intention]"), "Pressed by mistake");
    // A look at another page doesn't lose it.
    await app.goTo("scoreboard");
    await app.goTo("focus");
    await app.waitForText("Deleted “Pressed by mistake”", "[data-testid=undo]");
    assert.deepEqual(await app.axe(), []);
    await app.screenshot("m16-deleted");
    await app.press("Control", "z");
    await app.waitForText("Log your session", "h1");
    assert.equal(await app.value("textarea[name=accomplished]"), "Nothing, really");
    await waitFor(async () => !(await note()), "the note gone");
    await sleep(600); // A press sooner after the last delete would be a double click's.
    await app.clickButton("Delete this session");
    await app.waitForText("Start a deep session", "h1");

    // Logged: found in the list, and deleted there; the others are back on screen at once.
    await work("Real work");
    await app.clickButton("Save log");
    await work("Logged by mistake");
    assert.ok(!(await note()), "the old note doesn't come back");
    await app.clickButton("Save log");
    await app.waitForText("Press a session to read, correct or delete it.");
    await app.clickButton("Logged by mistake");
    await app.waitForText("Correct", PAST);
    await app.screenshot("m16-delete-list");
    assert.deepEqual(await app.axe(), []);
    await app.execute(`document.querySelector("${PAST} [aria-label^=Delete]").click()`);
    await app.waitForText("Real work", "[aria-label='Recent sessions']");
    await app.quit();

    app = await launch({ dataDir });
    await app.waitForText("Real work", "[aria-label='Recent sessions']");
    assert.ok(!(await app.text()).includes("mistake"));
  } finally {
    await app.quit();
  }
});

test("among sessions with the same words, the one you pressed is the one you see", async () => {
  const dataDir = freshDataDir();
  let app = await launch({ dataDir });
  await app.quit();
  const days = Array.from({ length: 30 }, (_, i) => i + 1);
  seedSessions(
    dataDir,
    days.map((i) => ({
      day: appToday() - i * DAY,
      minutes: 30 + i,
      intention: "Thesis",
      accomplished: "Two paragraphs.\nOne figure.\nA list of what is missing.",
    })),
  );
  app = await launch({ dataDir });
  try {
    await app.waitForText("Thesis", "[aria-label='Recent sessions']");
    // The start form takes the focus when it opens, a moment before or after the list is there.
    await waitFor(
      () => app.execute("return document.activeElement?.name === 'intention'"),
      "the page settled",
    );
    await app.execute(
      "document.querySelectorAll(`[aria-label='Recent sessions'] button`)[6].click()",
    );
    const marked = `${PAST} [aria-current=true]`;
    await app.waitForText("37 min", marked);
    const inView = `const r = document.querySelector("${marked}").getBoundingClientRect();
      return r.top >= 0 && r.bottom <= innerHeight`;
    await waitFor(() => app.execute(inView), "the pressed session in view");
    assert.deepEqual(await app.axe(), []);
    await app.screenshot("m16-pressed");
    // From the keyboard its own buttons come next.
    const TAB = "\uE004";
    await app.press(TAB);
    await app.press(TAB);
    await app.press("Enter");
    await app.waitForText(", 37 min)", "[data-testid=undo]");
    await app.screenshot("m16-pressed-deleted");
  } finally {
    await app.quit();
  }
});

test("a forgotten session is added by hand, and says so for good", async () => {
  const dataDir = freshDataDir();
  let app = await launch({ dataDir });
  await app.waitForText("Finished sessions appear here.");
  assert.ok(!(await app.text()).includes("by hand"), "nothing about it before the first session");
  await app.quit();

  // On Friday, a session from 10:00 to 11:00 today, and nothing for yesterday afternoon.
  const friday = (monday(appToday()) + 4 * DAY - appToday()) / DAY;
  const day = appToday() + friday * DAY;
  seedSessions(dataDir, [{ day, minutes: 60, intention: "Thesis" }]);
  app = await launch({ dataDir, env: startingAt(at(friday, 16)) });
  const RECENT = "[aria-label='Recent sessions']";
  const FORM = "form[aria-labelledby=by-hand-heading]";
  try {
    await app.waitForText("Forgot the timer?");
    await app.screenshot("m16-by-hand-offer");
    await app.clickButton("Add a session by hand");
    await app.waitForText("Add only work you really did.", FORM);
    assert.equal(await app.execute("return document.activeElement.id"), "by-hand-heading");
    await app.screenshot("m16-by-hand-form");
    assert.deepEqual(await app.axe(), []);

    await app.type("input[name=byHandIntention]", "Read the Pottier paper");
    await app.type("input[name=byHandStart]", "10:30");
    await app.type("input[name=byHandMinutes]", "90");
    await app.type("textarea[name=byHandAccomplished]", "Sections 1 to 3, with notes.");
    await app.type("input[name=noTimerReason]", "In the library, without my laptop");
    // Without the promise nothing is sent.
    await app.press("Control", "Enter");
    await sleep(300);
    assert.ok(await app.execute(`return document.querySelector("${FORM}") !== null`));
    assert.equal(await app.execute(`return document.querySelector("${FORM} [role=alert]")`), null);
    await app.click("input[name=promised]");
    // The timer already has 10:00 to 11:00 today.
    await app.press("Control", "Enter");
    await app.waitForText("“Thesis”, from 10:00 to 11:00, already has part of that time.", FORM);
    const inView = `const r = document.querySelector("${FORM} [role=alert]").getBoundingClientRect();
      return r.top >= 0 && r.bottom <= innerHeight`;
    await waitFor(() => app.execute(inView), "why it was refused, in view");
    await app.screenshot("m16-by-hand-refused");
    assert.deepEqual(await app.axe(), []);
    await app.clickButton("Yesterday");
    await app.type("input[name=byHandStart]", "14:00");
    await app.press("Control", "Enter");
    await app.waitForText("Added “Read the Pottier paper”", "[data-testid=found]");
    await app.waitForText("1 h 30 min · added by hand", RECENT);
    await app.screenshot("m16-by-hand-added");
    assert.deepEqual(await app.axe(), []);

    // It counts, and the review says no timer measured it.
    await app.goTo("review");
    await app.waitForText("1 h 30 min of this was added by hand", "[data-testid=by-hand]");
    await app.screenshot("m16-by-hand-review");
    await app.goTo("focus");

    // A correction keeps the mark; a delete takes it back.
    await app.clickButton("Read the Pottier paper");
    await app.waitForText("No timer: In the library, without my laptop", PAST);
    await app.clickButton("Correct");
    await app.waitForText("Added by hand. Why the timer didn't run: In the library", PAST);
    await app.type("input[name=minutes]", "75");
    await app.press("Control", "Enter");
    await app.waitForText("1 h 15 min · added by hand", PAST);
    await app.screenshot("m16-by-hand-corrected");
    await app.execute(`document.querySelector("${PAST} [aria-label^=Delete]").click()`);
    await app.waitForText("Deleted “Read the Pottier paper”", "[data-testid=undo]");
    await waitFor(async () => {
      const recent = await app.text(RECENT);
      return recent && !recent.includes("by hand");
    }, "it is gone from the recent sessions");
  } finally {
    await app.quit();
  }
});

test("the notebook moves to another computer in one file", async () => {
  const old = freshDataDir();
  let app = await launch({ dataDir: old });
  await app.quit();
  seedSessions(old, [{ day: appToday() - DAY, minutes: 60, intention: "Thesis" }]);
  app = await launch({ dataDir: old });
  let file;
  try {
    await app.waitForText("Thesis", "[aria-label='Recent sessions']");
    await app.goTo("settings");
    await app.clickButton("Export JSON");
    await app.waitForText("Exported to", "[data-testid=data-status]");
    file = (await app.text("[data-testid=data-status]")).replace("Exported to ", "").trim();
    assert.equal((await app.invoke("get_settings")).hotkeyStart, START_KEYS);
  } finally {
    await app.quit();
  }
  // As a file from Linux has it.
  const doc = JSON.parse(readFileSync(file, "utf8"));
  doc.tables.settings.find((s) => s.key === "hotkeyStart").value = '"Ctrl+Alt+S"';
  writeFileSync(file, JSON.stringify(doc));

  app = await launch({ dataDir: freshDataDir() });
  try {
    await app.waitForText("Finished sessions appear here.");
    await app.goTo("settings");
    await app.waitForText("To move to another computer");
    await app.upload("input[name=importFile]", file);
    await app.clickButton("Replace my data");
    await app.waitForText("Imported", "[data-testid=data-status]");
    assert.equal((await app.invoke("get_settings")).hotkeyStart, START_KEYS);
    await app.goTo("focus");
    await app.waitForText("Thesis", "[aria-label='Recent sessions']");
  } finally {
    await app.quit();
  }
});

test("ten years of notes are still searched at once", async () => {
  const dataDir = freshDataDir();
  let app = await launch({ dataDir });
  await app.quit();
  const days = Array.from({ length: 3650 * 3 }, (_, i) => ({
    day: appToday() - (Math.floor(i / 3) + 1) * DAY,
    minutes: 60,
    intention: `Work ${i % 40}`,
    accomplished: "A paragraph about what got done, as long as most people write them. ".repeat(3),
  }));
  for (let i = 0; i < days.length; i += 2000) seedSessions(dataDir, days.slice(i, i + 2000));
  app = await launch({ dataDir });
  try {
    await app.waitForText("Work 0", "[aria-label='Recent sessions']");
    const times = await app.execute(`window.__took = []; (async () => {
      for (const words of ["work 7", "paragraph", ""]) {
        const from = performance.now();
        await window.__TAURI_INTERNALS__.invoke("session_look_back", { words });
        window.__took.push(performance.now() - from);
      } window.__done = true; })()`);
    assert.equal(times, null);
    await waitFor(() => app.execute("return window.__done === true"), "three searches");
    const took = await app.execute("return window.__took.map(Math.round)");
    console.log(`look back over ${days.length} sessions: ${took.join(", ")} ms`);
    assert.ok(Math.max(...took) < 1000, `took ${took} ms`);
  } finally {
    await app.quit();
  }
});
