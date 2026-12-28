import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import { test } from "node:test";
import { DAY, appToday, at, iso, monday, startingAt } from "./clock.mjs";
import { freshDataDir, launch, notificationHost, waitFor } from "./harness.mjs";
import { seedDistractions, seedPlan, seedSessions } from "./seed.mjs";

test("shutdown ritual: edit, review tomorrow, complete, calm until morning", async (t) => {
  const notes = await notificationHost();
  t.after(() => notes.stop());
  const dataDir = freshDataDir();
  let app = await launch({ dataDir });
  await app.quit();
  // A session of today's that ended with a next step is listed as left open.
  seedSessions(dataDir, [
    { day: appToday(), minutes: 50, intention: "Thesis: methods", nextStep: "the sampling" },
  ]);
  app = await launch({ dataDir, env: startingAt(at(0, 18)) });
  try {
    // 18:00 is past the default 17:30 reminder.
    await waitFor(
      () => notes.read().some((n) => n.summary === "Time to shut down"),
      "shutdown reminder",
    );

    await app.goTo("shutdown");
    await app.waitForText("Check email and messages one last time");
    await app.clickButton("Edit checklist");
    await app.type("input[name=item-4]", "Close the laptop and say: shutdown complete");
    await app.clickButton("Add step");
    await app.type("input[name=item-5]", "Water the plants");
    await app.clickButton("Save checklist");
    await app.waitForText("Water the plants");
    await app.waitForText("Close the laptop");

    await app.execute("document.querySelectorAll('input[type=checkbox]')[0].click()");
    await app.execute("document.querySelectorAll('input[type=checkbox]')[1].click()");
    await app.waitForText("4 steps unticked");
    // Enter on a step you just ticked doesn't end the day: the next lines need the page.
    await app.execute("document.querySelectorAll('input[type=checkbox]')[1].focus()");
    await app.press("Enter");

    // Review tomorrow: nothing yet, so plan its first block from here.
    await app.waitForText("Nothing planned yet");
    await app.clickButton("Open in the planner");
    await waitFor(
      async () => !(await app.text("[data-testid=plan-date]")).includes("today"),
      "tomorrow's plan",
    );
    await app.press("n");
    await app.type("input[name=blockTitle]", "Thesis: results section");
    await app.press("Enter");
    await app.goTo("shutdown");
    await app.waitForText("Thesis: results section", "[data-testid=tomorrow]");
    await app.waitForText("Thesis: methods: the sampling", "[data-testid=open-loops]");
    await app.waitForText("After this, Bollingen stays closed until Thursday at 04:00.");
    await app.screenshot("m5-shutdown");

    await app.press("Control", "Enter");
    await app.waitForText("Your workday is over.", "[data-testid=calm]");
    await app.waitForText("Tomorrow starts with “Thesis: results section” at 09:00");
    await app.screenshot("m5-calm");

    // Pressed by mistake: undone at once, the ticks still there.
    await app.waitForText("Pressed by mistake?");
    await app.clickButton("Undo");
    await app.waitForText("4 steps unticked");
    await app.press("Control", "Enter");
    await app.waitForText("Your workday is over.", "[data-testid=calm]");
  } finally {
    await app.quit();
  }

  // Later that night: still calm. The shutdown reminder is not repeated after the shutdown.
  const shutdownReminders = () =>
    notes.read().filter((n) => n.summary === "Time to shut down").length;
  const before = shutdownReminders();
  app = await launch({ dataDir, env: startingAt(at(0, 23)) });
  try {
    await app.waitForText("Your workday is over.", "[data-testid=calm]");
    await sleep(1500);
    assert.equal(shutdownReminders(), before, "no reminder after shutdown");
    // Closed: nothing to press, and no key leads out of it.
    assert.equal(await app.execute("return document.querySelectorAll('button').length"), 0);
    await app.press("1");
    await sleep(300);
    await app.waitForText("Your workday is over.", "[data-testid=calm]");
    await app.waitForText("Bollingen opens again on Thursday at 04:00.");
    await app.screenshot("m5-closed");
  } finally {
    await app.quit();
  }

  // Next morning the app is back, the checklist fresh.
  app = await launch({ dataDir, env: startingAt(at(1, 8)) });
  try {
    await app.waitForText("Start a deep session", "h1");
    await app.goTo("shutdown");
    await app.waitForText("6 steps unticked");
  } finally {
    await app.quit();
  }
});

test("weekly review: numbers, best and worst, distractions, target, next week's blocks", async (t) => {
  const notes = await notificationHost();
  t.after(() => notes.stop());
  const dataDir = freshDataDir();
  let app = await launch({ dataDir });
  await app.quit();

  // Review on this week's Friday at 16:00 (default review: Friday 15:00).
  const week = monday(appToday());
  const friday = (week + 4 * DAY - appToday()) / DAY;
  seedSessions(dataDir, [
    { day: week, minutes: 120, quality: 5, intention: "Proof of lemma 4" },
    {
      day: week + DAY,
      minutes: 45,
      quality: 2,
      timer: 60,
      intention: "Literature notes",
      notes: "Kept checking chat",
    },
    { day: week + 2 * DAY, minutes: 90, quality: 4, intention: "Refactor parser" },
  ]);
  seedPlan(dataDir, iso(week), [
    { blocks: [{ kind: "deep", title: "Proof of lemma 4", start: 540, end: 660 }] },
  ]);
  seedDistractions(dataDir, [
    { day: week + DAY, hour: 14 },
    { day: week + DAY, hour: 14 },
    { day: week + 2 * DAY, hour: 10 },
  ]);

  app = await launch({ dataDir, env: startingAt(at(friday, 16)) });
  try {
    await waitFor(() => notes.read().some((n) => n.summary === "Weekly review"), "review reminder");
    await app.goTo("review");
    await app.waitForText("4 h 15 min");
    await app.waitForText("5 h 45 min under the target");
    await app.waitForText(
      "Planned 2 h · logged 4 h 15 min",
      "[data-testid=planned-vs-logged-total]",
    );

    await app.clickButton("Next");
    await app.waitForText("Proof of lemma 4", "[data-testid=best-worst]");
    await app.waitForText("Literature notes", "[data-testid=best-worst]");
    await app.waitForText("45 min counted · timer 60", "[data-testid=best-worst]");
    await app.waitForText("1 with minutes adjusted from the timer");

    await app.clickButton("Next");
    await app.waitForText("3 urges resisted, 0.7 per deep hour.", "[data-testid=urges]");
    await app.waitForText("Most urges came around 14:00 (2) and 10:00 (1).");
    await app.waitForText("Kept checking chat");
    await app.screenshot("m5-review-distractions");

    await app.clickButton("Next");
    await app.type("textarea[name=wentWell]", "Starting at 8 before email");
    await app.clickButton("Write it freely instead");
    await app.waitForText("", "textarea[name=toChange]");
    await app.clickButton("Write it as an if-then plan");
    await app.type("input[name=planIf]", "it's 14:00 and chat pulls me in");
    await app.type("input[name=planThen]", "close it and press D");
    await app.clickButton("Next");
    await app.type("input[name=nextTarget]", "12");
    // Enter once too often on Next doesn't complete the review.
    await app.execute(
      `[...document.querySelectorAll("button")].find((b) => b.innerText.startsWith("Next")).focus()`,
    );
    await app.press("Enter");
    await app.waitForText("Complete review");
    await app.press("Enter");
    assert.equal((await app.invoke("review_load")).review.completedAt, null);

    const nextMonday = iso(week + 7 * DAY);
    const form = `form[aria-label^='Add a deep block'][aria-label$='${new Date(week + 7 * DAY).getUTCDate()} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][new Date(week + 7 * DAY).getUTCMonth()]}']`;
    await app.type(`${form} input[aria-label=Focus]`, "Thesis: discussion");
    await app.execute(`document.querySelector("${form.replace(/"/g, '\\"')} button").click()`);
    await app.waitForText("1 h 30 min", "[data-testid=planned-total]");
    await app.waitForText("09:00–10:30 Thesis: discussion");
    await app.screenshot("m5-review-plan");
    await app.clickButton("Complete review");
    await app.waitForText("Reviewed. You can still change it.");
    await app.waitForText("Earlier reviews");

    // The block is in next Monday's plan, and next week's target is 12 h.
    await app.goTo("plan");
    const shown = () => app.text("[data-testid=plan-date]");
    const nextNumber = String(new Date(nextMonday).getUTCDate());
    await waitFor(shown, "the plan");
    for (let i = 0; i < 8 && !(await shown()).includes(nextNumber); i++) {
      // Pressed again before the next day is there, the key could skip one.
      const before = await shown();
      await app.press("]");
      await waitFor(async () => (await shown()) !== before, "the next day");
    }
    await app.waitForText("Thesis: discussion", "[data-testid=timeline]");
  } finally {
    await app.quit();
  }

  const plan = "If it's 14:00 and chat pulls me in, then I'll close it and press D.";
  app = await launch({ dataDir, env: startingAt(at(friday + 3, 10)) });
  try {
    await app.waitForText(`This week's plan: ${plan}`, "[data-testid=context-plan]");
    await app.goTo("scoreboard");
    await app.waitForText("of 12 h", "[data-testid=week-total]");
  } finally {
    await app.quit();
  }

  // The next review asks whether the plan happened.
  app = await launch({ dataDir, env: startingAt(at(friday + 7, 16)) });
  try {
    await app.goTo("review");
    await app.clickButton("Reflect");
    await app.waitForText(plan, "[data-testid=previous-plan]");
    await app.clickButton("Partly");
    await app.clickButton("Plan deep blocks");
    await app.clickButton("Complete review");
    await app.waitForText("Reviewed. You can still change it.");
    await app.click("details summary");
    await app.waitForText(`Plan: ${plan}`);
    await app.waitForText("The plan before it: partly happened");
  } finally {
    await app.quit();
  }
});
