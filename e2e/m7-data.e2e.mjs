import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { DAY, appToday } from "./clock.mjs";
import { freshDataDir, launch, waitFor, xkey } from "./harness.mjs";
import { seedSessions } from "./seed.mjs";

const exports = process.env.BOLLINGEN_EXPORT_DIR;
const statusPath = async (app) => {
  await app.waitForText("Exported to", "[data-testid=data-status]");
  return (await app.text("[data-testid=data-status]")).replace("Exported to ", "").trim();
};
const withoutStamp = (doc) => ({ ...doc, exportedAt: 0 });

test("export JSON and CSV, change things, import restores them exactly", async () => {
  const dataDir = freshDataDir();
  const app = await launch({ dataDir });
  try {
    // Some data worth keeping.
    await app.goTo("scoreboard");
    await app.type("input[name=goal]", "Finish the compiler");
    await app.clickButton("Save goal");
    await app.waitForText("Finish the compiler", "[data-testid=goal]");
    await app.goTo("focus");
    await app.type("textarea[name=intention]", "Type checker, part 2");
    await app.press("Control", "Enter");
    await app.waitForText("Type checker, part 2", "[data-testid=intention]");
    await app.press("e");
    await app.press("Enter");
    await app.clickButton("Save log");
    await app.waitForText("Start a deep session", "h1");

    await app.goTo("settings");
    await app.clickButton("Export JSON");
    const jsonPath = await statusPath(app);
    assert.ok(jsonPath.startsWith(exports) && existsSync(jsonPath), jsonPath);
    const first = JSON.parse(readFileSync(jsonPath, "utf8"));
    assert.equal(first.format, "bollingen-export");
    assert.equal(first.tables.goals[0].statement, "Finish the compiler");
    assert.equal(first.tables.sessions[0].intention, "Type checker, part 2");

    await app.clickButton("Export CSV");
    await waitFor(
      async () => (await app.text("[data-testid=data-status]")).includes("bollingen-csv-"),
      "csv",
    );
    const csvDir = await statusPath(app);
    assert.ok(readdirSync(csvDir).includes("sessions.csv"));
    assert.match(readFileSync(join(csvDir, "sessions.csv"), "utf8"), /Type checker, part 2/);

    // Change things after the export.
    await app.goTo("scoreboard");
    await app.clickButton("Change goal");
    await app.type("input[name=goal]", "Something else entirely");
    await app.clickButton("Save goal");
    await app.waitForText("Something else entirely", "[data-testid=goal]");

    // Import the export: confirm, then everything is as it was. The question has the focus.
    await app.goTo("settings");
    await app.upload("input[name=importFile]", jsonPath);
    await app.waitForText("Replace all your data with");
    await app.screenshot("m7-import-confirm");
    assert.equal(
      await app.execute("return document.activeElement.getAttribute('role')"),
      "alertdialog",
    );
    await app.clickButton("Replace my data");
    await app.waitForText("Imported", "[data-testid=data-status]");
    const backup = (await app.text("[data-testid=data-status]")).split("Backup: ")[1].trim();
    assert.ok(existsSync(backup), "backup written before import");

    await app.goTo("scoreboard");
    await app.waitForText("Finish the compiler", "[data-testid=goal]");

    await app.goTo("settings");
    await app.clickButton("Export JSON");
    await waitFor(async () => (await statusPath(app)) !== jsonPath, "second export");
    const second = JSON.parse(readFileSync(await statusPath(app), "utf8"));
    assert.deepEqual(
      withoutStamp(second),
      withoutStamp(first),
      "export → import → export is lossless",
    );

    // An older export naming a program protected since (D40): imported switched off, and said.
    const older = structuredClone(first);
    older.tables.blocklist.push({
      id: "java-entry",
      created_at: 1,
      updated_at: 1,
      deleted_at: null,
      kind: "app",
      value: "java",
      enabled: 1,
    });
    older.tables.settings.find((s) => s.key === "hotkeyDistraction").value = '"Ctrl+Alt+J"';
    const olderPath = join(dirname(jsonPath), "older-export.json");
    writeFileSync(olderPath, JSON.stringify(older));
    await app.upload("input[name=importFile]", olderPath);
    await app.clickButton("Replace my data");
    // Right after the first import: two in the same second once failed (backup name taken).
    await waitFor(
      async () =>
        (await app.text("[data-testid=data-status]")).includes(
          "Switched off: java runs many programs",
        ),
      "the java notice",
    ).catch(async (e) => {
      throw new Error(`${e.message}; status: ${await app.text("[data-testid=data-status]")}`);
    });

    // Its shortcut works at once, without a restart.
    xkey("Control_L", "Alt_L", "j");
    await waitFor(async () => {
      const file = await app.invoke("data_export_json");
      return JSON.parse(readFileSync(file, "utf8")).tables.distractions.length === 1;
    }, "an urge logged with the imported shortcut");

    // A file that isn't an export is refused, and nothing changes.
    await app.upload("input[name=importFile]", join(csvDir, "sessions.csv"));
    await app.clickButton("Replace my data");
    await app.waitForText("not valid JSON", "[data-testid=data-status]");
  } finally {
    await app.quit();
  }
});

test("keyboard help: a modal over the session, closed with Escape", async () => {
  const app = await launch();
  const helpOpen = () => app.execute("return document.querySelector('dialog[open]') !== null");
  try {
    await app.type("textarea[name=intention]", "Read the paper");
    await app.press("Control", "Enter");
    await app.waitForText("Working on");
    await app.press("?");
    await app.waitForText("Keyboard shortcuts", "dialog");
    await app.waitForText("Delete the block", "dialog");
    await app.screenshot("m7-keyboard-help");

    // Nothing behind it hears a key, not even after a click on the list's own text.
    const heading = await app.execute(
      `const r = document.querySelector("dialog[open] h2").getBoundingClientRect();
       return { x: r.left + 5, y: r.top + 5 };`,
    );
    await app.drag(heading, heading);
    await app.press(" ");
    await app.press("d");
    await app.press("3");
    assert.equal(await helpOpen(), true);
    await app.press("Escape");
    await waitFor(async () => !(await helpOpen()), "closed");
    assert.match(await app.text("[data-testid=intention]"), /Read the paper/, "same screen");
    assert.ok((await app.text()).includes("Working on"), "Space didn't pause");
    assert.equal(await app.text("[data-testid=distraction-count]"), "0", "D logged nothing");
    // The shortcuts are back.
    await app.press(" ");
    await app.waitForText("Paused");
  } finally {
    await app.quit();
  }
});

test("a damaged database: the day's copy is opened, and the damaged file kept", async () => {
  const dataDir = freshDataDir();
  seedSessions(dataDir, [{ day: appToday() - DAY, minutes: 45, intention: "Lemma 4" }]);
  const copies = () => {
    const dir = join(dataDir, "backups");
    return existsSync(dir) ? readdirSync(dir).filter((f) => f.startsWith("daily-")) : [];
  };
  const first = await launch({ dataDir });
  try {
    await waitFor(() => copies().length === 1, "the day's copy", 20_000);
  } finally {
    await first.quit();
  }

  const db = join(dataDir, "deepwork.db");
  writeFileSync(db, "not a database any more ".repeat(1000));
  // Started and quit without anyone reading it, as at login: the next start still says it.
  const unread = await launch({ dataDir });
  await unread.waitForText("The file with your data was damaged").finally(() => unread.quit());

  const app = await launch({ dataDir });
  try {
    await app.waitForText("The file with your data was damaged");
    await app.waitForText("Lemma 4");
    await app.screenshot("m7-recovered");
    assert.deepEqual(await app.axe(), []);
    const kept = readdirSync(dataDir).filter((f) => f.startsWith("damaged-"));
    // SQLite's own files (-wal, -shm), if any were left, go with it.
    assert.deepEqual(
      kept.map((f) => f.replace(/\d+/, "N")).filter((f) => !/-(wal|shm)$/.test(f)),
      ["damaged-N.db"],
      kept.join(),
    );
    assert.match(readFileSync(join(dataDir, kept.sort()[0]), "utf8"), /^not a database any more/);
    await app.clickButton("Dismiss");
    await waitFor(async () => (await app.invoke("app_info")).recovered === null, "it seen");
  } finally {
    await app.quit();
  }

  // The same if the file is gone: never an empty notebook next to a copy of a full one.
  rmSync(db);
  const missing = await launch({ dataDir });
  try {
    await missing.waitForText("The file with your data was gone");
    await missing.waitForText("Lemma 4");
  } finally {
    await missing.quit();
  }
});
