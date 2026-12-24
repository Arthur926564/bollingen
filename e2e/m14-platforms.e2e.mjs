import assert from "node:assert/strict";
import { test } from "node:test";
import { launch } from "./harness.mjs";

// The pages as on macOS and Windows (D35). BOLLINGEN_FAKE_PLATFORM changes only what the
// page is told; the shell still acts as Linux, so blocking itself is not shown here.
const as = (platform) => ({ env: { BOLLINGEN_FAKE_PLATFORM: platform } });
const has = (app, css) => app.execute("return document.querySelector(arguments[0]) !== null", css);

test("macOS: Mac keys, no Linux-only settings, a way to new versions", async () => {
  const app = await launch(as("macos"));
  try {
    assert.equal(await app.execute("return window.__BOLLINGEN_PLATFORM__"), "macos");
    await app.goTo("settings");
    await app.waitForText("Check for new versions");
    // The form below loads from the app: wait for it before checking what it leaves out.
    await app.waitForText("M toggles it.");
    assert.equal(await has(app, "input[name=autostart]"), false, "no start at login yet");
    const text = await app.text();
    assert.ok(!text.includes("bollingen --mini"), "no command lines");
    assert.ok(!text.includes("Wayland"), "no Wayland note");
    assert.ok(!text.includes("tray icon?"), "the tray note is Windows only");
    await app.screenshot("m14-mac-settings");

    // Away from the start form's text field, so "?" isn't typed into it.
    await app.press("?");
    await app.waitForText("⌘ Enter", "dialog");
    await app.waitForText("⌥ 1–7", "dialog");
    await app.screenshot("m14-mac-keys");
  } finally {
    await app.quit();
  }
});

test("Windows: Ctrl keys, the tray note, a way to new versions", async () => {
  const app = await launch(as("windows"));
  try {
    await app.goTo("settings");
    await app.waitForText("Check for new versions");
    await app.waitForText("behind the ^ arrow");
    assert.equal(await has(app, "input[name=autostart]"), false, "no start at login yet");
    await app.screenshot("m14-windows-settings");
    await app.press("?");
    await app.waitForText("Ctrl Enter", "dialog");
  } finally {
    await app.quit();
  }
});

test("Linux: as before", async () => {
  const app = await launch();
  try {
    await app.goTo("settings");
    await app.waitForText("Open Bollingen when you log in");
    await app.waitForText("bollingen --mini");
    assert.ok(!(await app.text()).includes("Check for new versions"));
  } finally {
    await app.quit();
  }
});

test("The Store's copy: no other way to new versions, and a warning before uninstalling", async () => {
  const app = await launch(as("windows-store"));
  try {
    assert.equal(await app.execute("return window.__BOLLINGEN_PLATFORM__"), "windows");
    await app.goTo("settings");
    await app.waitForText("Uninstalling Bollingen also deletes your data");
    const text = await app.text();
    assert.ok(!text.includes("Check for new versions"), "the Store brings them");
    assert.ok(!text.includes("Your data is in"), "Windows keeps it in a folder of its own");
    await app.screenshot("m14-store-settings");
  } finally {
    await app.quit();
  }
});
