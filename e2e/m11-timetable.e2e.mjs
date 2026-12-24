import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { at, startingAt } from "./clock.mjs";
import { freshDataDir, launch, waitFor } from "./harness.mjs";

const pad = (n) => String(n).padStart(2, "0");

/** A weekly, open-ended lecture from tomorrow, in floating (local) time. */
function timetable(name, hour) {
  const d = new Date(at(1, 10));
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  const path = join(process.env.E2E_TMP, `${name}.ics`);
  writeFileSync(
    path,
    [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "X-WR-CALNAME:Autumn",
      "BEGIN:VEVENT",
      "UID:algo@uni",
      `DTSTART:${ymd}T${pad(hour)}1500`,
      `DTEND:${ymd}T${pad(hour + 1)}4500`,
      "RRULE:FREQ=WEEKLY",
      "SUMMARY:Algorithms",
      "LOCATION:BC 01",
      "END:VEVENT",
      "END:VCALENDAR",
      "",
    ].join("\r\n"),
  );
  return path;
}

/** Open the plan on tomorrow, once today's plan has loaded (keys wait for it). */
async function openTomorrow(app) {
  await app.goTo("plan");
  await waitFor(
    () => app.execute("return !!document.querySelector('[data-testid=plan-date]')"),
    "plan",
  );
  const before = await app.text("[data-testid=plan-date]");
  await app.press("]");
  await waitFor(async () => (await app.text("[data-testid=plan-date]")) !== before, "tomorrow");
}

const lecture = (app) =>
  app.execute(
    "const b = document.querySelector('[data-block][data-event]'); return b && b.innerText.trim().replace(/\\n/g, ' ')",
  );

test("a timetable imported from a file fills the plan, and an update moves it", async () => {
  const app = await launch({
    dataDir: freshDataDir(),
    env: startingAt(at(0, 10)),
  });
  try {
    await app.goTo("settings");
    await app.upload("input[name=icsFile]", timetable("first", 9));
    await app.waitForText("Algorithms · BC 01 ×", "[data-testid=timetable-groups]");
    await app.screenshot("m11-preview");
    await app.clickButton("Import");
    await app.waitForText("Imported “Autumn”", "[data-testid=timetable-status]");

    await openTomorrow(app);
    await waitFor(
      async () => (await lecture(app))?.includes("Algorithms · BC 01 09:15–10:45"),
      "lecture",
    );

    await app.goTo("settings");
    await app.upload("[data-testid=ics-update]", timetable("second", 10));
    await app.waitForText("moved or renamed", "[data-testid=timetable-change]");
    await app.clickButton("Update");
    await app.waitForText("Updated “Autumn”", "[data-testid=timetable-status]");

    await openTomorrow(app);
    await waitFor(async () => (await lecture(app))?.includes("10:15–11:45"), "moved lecture");
    await app.screenshot("m11-plan");
  } finally {
    await app.quit();
  }
});
