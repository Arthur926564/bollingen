import assert from "node:assert/strict";
import { test } from "node:test";
import { DAY, appToday } from "./clock.mjs";
import { freshDataDir, launch, waitFor } from "./harness.mjs";
import { seedSessions } from "./seed.mjs";

const PAST = "[aria-label='Sessions found']";
const FIND = "input[name=findWork]";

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
