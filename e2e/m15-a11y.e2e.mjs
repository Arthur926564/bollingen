import assert from "node:assert/strict";
import { test } from "node:test";
import { DAY, appToday, at, iso, startingAt } from "./clock.mjs";
import { freshDataDir, launch, waitFor } from "./harness.mjs";
import { seedPlan, seedSessions } from "./seed.mjs";

// Every screen, in every palette, has no serious or critical accessibility violation (plan 4.7).

const SCREENS = ["focus", "plan", "scoreboard", "shutdown", "review", "blocking", "settings"];

test("axe finds nothing serious on any screen, in any theme or in a session", async () => {
  const dataDir = freshDataDir();
  const env = startingAt(at(0, 10, 30));
  // The first launch makes the database; then some weeks to show.
  await (await launch({ dataDir, env })).quit();
  const today = appToday();
  seedSessions(
    dataDir,
    Array.from({ length: 20 }, (_, i) => ({ day: today - i * DAY, minutes: 30 + 10 * (i % 5) })),
  );
  const kinds = ["deep", "shallow", "break", "admin", "commitment"];
  // Last week too, for how the week shows a day that is over.
  const past = kinds.map((kind, i) => ({ kind, title: `Past ${kind}`, start: 540 + i * 60 }));
  seedPlan(dataDir, iso(today - 7 * DAY), [
    { blocks: past.map((b) => ({ ...b, end: b.start + 55 })) },
  ]);
  const app = await launch({ dataDir, env });
  const problems = [];
  const check = async (what) => {
    for (const p of await app.axe()) problems.push(`${what}: ${p}`);
  };
  const theme = async (name) => {
    await app.invoke("settings_update", { patch: { theme: name } });
    await waitFor(
      () => app.execute("return document.documentElement.dataset.theme === arguments[0]", name),
      name,
    );
  };
  try {
    const week = async (what) => {
      await app.press("w");
      await app.waitForText("this week", "h1");
      await check(`${what}, the week`);
      await app.clickButton("Export week…");
      await app.waitForText("It is a copy", "[role=alertdialog]");
      await check(`${what}, the export's question`);
      await app.press("Escape");
      await app.press("[");
      await app.waitForText("Past deep", "[data-week-block]");
      await check(`${what}, last week`);
    };
    // A plan with every kind of block, before and after a re-plan at 10:30.
    const { date } = await app.invoke("plan_load", { date: null, revision: null });
    const row = (from) =>
      kinds.map((kind, i) => ({
        kind,
        title: `A ${kind} block`,
        startMin: from + i * 45,
        endMin: from + i * 45 + 40,
      }));
    const refused = await app.invoke("plan_save", { date, blocks: [...row(360), ...row(660)] });
    assert.equal(refused?.error, undefined, JSON.stringify(refused));
    await app.invoke("plan_replan");
    await app.invoke("blocklist_add", { kind: "site", value: "example.com" });

    for (const name of ["light", "dark"]) {
      await theme(name);
      for (const screen of SCREENS) {
        await app.goTo(screen);
        await waitFor(() => app.execute("return document.querySelector('main h1') !== null"));
        await check(`${name}, ${screen}`);
        // Only the page scrolls, never the window around it: Windows shows a second scrollbar.
        assert.equal(
          await app.execute("return document.documentElement.scrollHeight - window.innerHeight"),
          0,
          `${name}, ${screen}: the window scrolls`,
        );
      }
      await app.goTo("plan");
      await waitFor(() => app.execute("return document.querySelector('[data-locked]') !== null"));
      await app.press("j");
      await check(`${name}, a block chosen`);
      await app.screenshot(`m15-plan-${name}`);
      await week(name);
      await app.screenshot(`m15-week-${name}`);
      await app.goTo("review");
      for (let step = 1; step <= 6; step++) {
        await app.click(`[aria-label="Review steps"] li:nth-child(${step}) button`);
        await check(`${name}, review step ${step}`);
      }
      await app.clickButton("Why?");
      await app.waitForText("Why review the week", "dialog");
      await check(`${name}, why`);
      if (name === "light") await app.screenshot("m15-why");
      await app.press("Escape");
      await waitFor(() => app.execute("return !document.querySelector('dialog')"));

      await app.press("?");
      await app.waitForText("Keyboard shortcuts", "dialog");
      await check(`${name}, help`);
      await app.press("Escape");
    }

    await app.goTo("focus");
    await app.type("textarea[name=intention]", "Prove the lemma");
    await app.press("Control", "Enter");
    await app.waitForText("Working on");
    await check("running");
    for (const screen of SCREENS.slice(1)) {
      await app.goTo(screen);
      await check(`in a session, ${screen}`);
    }
    await app.screenshot("m15-session-settings");
    await app.goTo("plan");
    await app.screenshot("m15-session-plan");
    await week("in a session");
    await app.goTo("focus");
    await app.press(" ");
    await app.waitForText("Paused");
    await check("paused");
    await app.switchTo("mini");
    await check("mini window");
    await app.switchTo("main");
    await app.press("e");
    await app.waitForText("End and log");
    await check("end choices");
    await app.press("Enter");
    await app.waitForText("Log your session", "h1");
    await check("log form");

    await app.goTo("shutdown");
    await app.waitForText("One session isn't logged yet", "[data-testid=unlogged]");
    await app.clickButton("Shutdown complete");
    await waitFor(() =>
      app.execute("return document.querySelector('[data-testid=calm]') !== null"),
    );
    await check("calm");
    assert.deepEqual(problems, []);
  } finally {
    await app.quit();
  }
});
