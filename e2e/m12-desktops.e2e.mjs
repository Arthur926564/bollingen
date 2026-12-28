import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import {
  appPid,
  desktopPortal,
  freshDataDir,
  launch,
  runCli,
  trayHost,
  waitFor,
} from "./harness.mjs";

// The app still runs on the test's X server; only what it reads about the session changes.
const GNOME = { XDG_SESSION_TYPE: "wayland", XDG_CURRENT_DESKTOP: "ubuntu:GNOME" };
const HYPRLAND = { XDG_SESSION_TYPE: "wayland", HYPRLAND_INSTANCE_SIGNATURE: "e2e" };

const miniSetting = async (app) => (await app.invoke("get_settings")).miniWindow;

test("GNOME on Wayland: shortcut steps instead of fields, mini window off when new", async () => {
  const app = await launch({ env: GNOME });
  try {
    // The shell tells each window its system before the page loads (D35).
    assert.equal(await app.execute("return window.__BOLLINGEN_PLATFORM__"), "linux");
    assert.equal(await miniSetting(app), false, "a new database starts with it off");
    await app.goTo("settings");
    await app.waitForText("Shortcuts on GNOME", "[data-testid=wayland-shortcuts]");
    await app.waitForText("Custom Shortcuts", "[data-testid=wayland-shortcuts]");
    await app.waitForText("bollingen --toggle", "[data-testid=wayland-shortcuts]");
    assert.equal(
      await app.execute("return document.querySelector('input[name=hotkeyStart]')"),
      null,
      "no shortcut fields that would do nothing",
    );
    await app.waitForText("behind them", "[data-testid=mini-help]");
    assert.equal(
      await app.execute("return document.querySelector('[name=miniWindow]').checked"),
      false,
    );
    await app.screenshot("m12-settings-gnome");
    await app.execute(
      "document.querySelector('[data-testid=wayland-shortcuts]').scrollIntoView({ block: 'center' })",
    );
    await app.screenshot("m12-settings-gnome-shortcuts");
    // Saving keeps the stored shortcuts it doesn't show.
    await app.clickButton("Save settings");
    await app.waitForText("Settings saved");
    assert.equal((await app.invoke("get_settings")).hotkeyStart, "Ctrl+Alt+S");
  } finally {
    await app.quit();
  }
});

test("an existing database keeps its mini window; Hyprland starts with it on", async () => {
  const dataDir = freshDataDir();
  let app = await launch({ dataDir });
  try {
    assert.equal(await miniSetting(app), true);
    await app.goTo("settings");
    await app.find("input[name=hotkeyStart]");
  } finally {
    await app.quit();
  }
  app = await launch({ dataDir, env: GNOME });
  try {
    assert.equal(await miniSetting(app), true, "an existing install is left as it was");
  } finally {
    await app.quit();
  }
  app = await launch({ env: HYPRLAND });
  try {
    assert.equal(await miniSetting(app), true);
    await app.goTo("settings");
    await app.waitForText("Shortcuts on Hyprland", "[data-testid=wayland-shortcuts]");
  } finally {
    await app.quit();
  }
});

test("with no tray on Wayland, closing keeps a session in reach and quits otherwise", async () => {
  const dataDir = freshDataDir();
  const app = await launch({ dataDir, env: GNOME });
  try {
    await app.type("textarea[name=intention]", "Outline chapter two");
    await app.clickButton("25 min");
    await app.press("Control", "Enter");
    await app.waitForText("Outline chapter two", "[data-testid=intention]");

    app.closeMain();
    await sleep(1000);
    assert.ok(appPid(dataDir), "still running");
    // Minimised (a no-op without a window manager), never hidden with no way back.
    assert.equal(await app.execute("return document.visibilityState"), "visible");
    assert.equal(await app.text("[data-testid=intention]"), "Outline chapter two");

    await app.press("e");
    await app.press("Enter");
    await app.waitForText("Log your session", "h1");
    await waitFor(async () => !(await app.invoke("session_current")), "no open session");
    app.closeMain();
    await waitFor(() => !appPid(dataDir), "quit when nothing runs");
  } finally {
    await app.quit();
  }
});

test("with a tray on Wayland, closing still hides to the tray", async (t) => {
  const tray = await trayHost();
  t.after(() => tray.stop());
  const dataDir = freshDataDir();
  const app = await launch({ dataDir, env: GNOME });
  const hidden = () => app.execute("return document.visibilityState === 'hidden'");
  try {
    await waitFor(() => tray.read().length > 0, "tray item");
    assert.equal(await hidden(), false);
    app.closeMain();
    await waitFor(hidden, "hidden to the tray");
    assert.ok(appPid(dataDir), "still running");
    runCli(dataDir, "--show");
    await waitFor(async () => !(await hidden()), "shown again");
  } finally {
    await app.quit();
  }
});

test("lists and menus follow the theme in Settings; System follows the desktop", async (t) => {
  // Dark in GTK's own file, as on Hyprland or Sway; the desktop itself has no preference.
  const config = freshDataDir();
  mkdirSync(join(config, "gtk-3.0"));
  writeFileSync(
    join(config, "gtk-3.0/settings.ini"),
    "[Settings]\ngtk-application-prefer-dark-theme=1\n",
  );
  const desktop = await desktopPortal("none");
  t.after(() => desktop.stop());
  const start = (dataDir) => launch({ dataDir, env: { XDG_CONFIG_HOME: config } });
  let app = await start();
  const restart = async () => {
    await app.quit();
    app = await start(app.dataDir);
  };
  // What GTK draws in, which is also what the page sees as the system's; then the page's own.
  const shows = (gtk, page) =>
    waitFor(async () => {
      const now = await app.execute(
        `return [matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light",
                 document.documentElement.dataset.theme]`,
      );
      if (now.join() === [gtk, page].join()) return true;
      throw new Error(`GTK ${now[0]}, page ${now[1]}`);
    }, `GTK ${gtk}, page ${page}`);
  const choose = async (theme) => {
    await app.goTo("settings");
    await app.click(`input[name=theme][value=${theme}] + *`);
  };
  try {
    await shows("dark", "dark");
    await choose("light");
    await shows("light", "light");
    desktop.prefer("dark");
    await sleep(500); // It must stay as it is.
    await shows("light", "light");
    await choose("system");
    await shows("dark", "dark");
    desktop.prefer("light");
    await shows("light", "light");
    await choose("dark");
    await shows("dark", "dark");
    desktop.prefer("dark");
    desktop.prefer("light");
    await sleep(500);
    await shows("dark", "dark");
    await restart();
    await shows("dark", "dark");
    await choose("system");
    await shows("light", "light");
    // The desktop now asks for light, unlike the file.
    await restart();
    await shows("light", "light");
  } finally {
    await app.quit();
  }
});
