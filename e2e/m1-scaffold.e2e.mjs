import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { desktop } from "./desktop.mjs";
import { BINARY, launch, freshDataDir, runCli, waitFor, xclose } from "./harness.mjs";

test("shell renders, keyboard navigates, settings survive a restart", async () => {
  const dataDir = freshDataDir();
  let app = await launch({ dataDir });
  try {
    assert.ok(existsSync(join(dataDir, "deepwork.db")), "database created");
    await app.waitForText("Start a deep session", "h1");
    await app.screenshot("m1-focus");

    // Focus starts in the intention field: Escape leaves it, then a bare digit navigates.
    const settingsKey = await app.execute(
      "return document.querySelector('[data-view=settings] kbd').textContent",
    );
    await app.press(settingsKey);
    assert.equal(await app.value("textarea[name=intention]"), settingsKey);
    await app.press("Escape");
    await app.press(settingsKey);
    await app.waitForText("Settings", "h1");
    // On screen, not just in the DOM: the page once rendered below a full-height empty view.
    const top = await app.execute(
      "return document.querySelector('h1').getBoundingClientRect().top",
    );
    assert.ok(top >= 0 && top < 200, `settings heading at the top of the page (top: ${top})`);
    await app.select("select[name=dayStartHour]", "6");
    await app.select("select[name=weekStartsOn]", "7");
    await app.clickButton("Save settings");
    await app.waitForText("Settings saved");
    await app.screenshot("m1-settings");

    // The theme applies and saves as soon as it is picked; the form's save keeps it.
    const background = () => app.execute("return getComputedStyle(document.body).backgroundColor");
    const light = await background();
    await app.click("label:has(input[name=theme][value=dark])");
    await waitFor(async () => (await background()) !== light, "dark background");
    assert.equal(await app.execute("return document.documentElement.dataset.theme"), "dark");
    await app.screenshot("m1-settings-dark");
    await app.clickButton("Save settings");
    await app.waitForText("Settings saved");
  } finally {
    await app.quit();
  }

  app = await launch({ dataDir });
  const settingsKey = await app.execute(
    "return document.querySelector('[data-view=settings] kbd').textContent",
  );
  try {
    await app.press("Alt", settingsKey);
    assert.equal(await app.value("select[name=dayStartHour]"), "6");
    assert.equal(await app.value("select[name=weekStartsOn]"), "7");
    assert.equal(await app.execute("return document.documentElement.dataset.theme"), "dark");
    assert.equal(await app.value("input[name=theme]:checked"), "dark");
    await app.waitForText(dataDir);
  } finally {
    await app.quit();
  }
});

test("data that can't be opened: the app says so in a box, then ends", async (t) => {
  const dataDir = freshDataDir();
  mkdirSync(join(dataDir, "deepwork.db")); // A folder: no database anyone could open.
  const desk = process.platform === "win32" ? desktop() : undefined;
  t.after(() => desk?.stop());
  await desk?.clear();
  const app = spawn(BINARY, [], {
    env: { ...process.env, BOLLINGEN_DATA_DIR: dataDir },
    stdio: ["ignore", "ignore", "pipe"],
  });
  t.after(() => app.kill("SIGKILL"));
  let said = "";
  app.stderr.on("data", (d) => (said += d));

  if (desk) await waitFor(async () => (await desk.window("Bollingen"))?.visible, "the box", 30_000);
  else await waitFor(() => said.includes("could not open the data"), "the reason", 30_000);
  // Someone starts it again: the app has no data to act on, and must not end over that.
  runCli(dataDir, "--toggle");
  if (desk) {
    // In front, or the key would go to another window.
    const box = await desk.window("Bollingen");
    await desk.click(box.x + 8, box.y + 8);
    await waitFor(async () => (await desk.front()) === "Bollingen", "the box in front");
    await desk.shot("m1-cannot-open");
    await desk.type("{ENTER}");
  } else {
    await waitFor(() => xclose(app.pid, "Bollingen"), "a box to close");
  }
  await waitFor(() => app.exitCode !== null, "the app's end");
  assert.equal(app.exitCode, 1, said);
  assert.doesNotMatch(said, /panicked/);
});
