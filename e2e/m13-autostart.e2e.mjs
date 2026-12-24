import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { BINARY, freshDataDir, launch, runCli, trayHost, waitFor } from "./harness.mjs";

// run.sh points XDG_CONFIG_HOME here; dev builds write their own entry.
const ENTRY = join(process.env.E2E_TMP, "config/autostart/bollingen-dev.desktop");

test("start at login writes and removes the autostart entry", async () => {
  const app = await launch();
  const checked = () => app.execute("return document.querySelector('[name=autostart]').checked");
  try {
    await app.goTo("settings");
    await app.find("[name=autostart]:not(:disabled)");
    assert.equal(await checked(), false);
    assert.equal(existsSync(ENTRY), false);

    await app.click("[name=autostart]");
    await waitFor(() => existsSync(ENTRY), "entry written");
    await waitFor(checked, "toggle on");
    const text = readFileSync(ENTRY, "utf8");
    assert.match(text, /^\[Desktop Entry\]$/m);
    assert.ok(text.includes(`Exec=${BINARY} --background\n`), text);
    await app.screenshot("m13-start-at-login");

    await app.click("[name=autostart]");
    await waitFor(() => !existsSync(ENTRY), "entry removed");
    await waitFor(async () => !(await checked()), "toggle off");
  } finally {
    await app.quit();
  }
});

test("a login start stays in the tray until opened", async (t) => {
  const tray = await trayHost();
  t.after(() => tray.stop());
  const dataDir = freshDataDir();
  const app = await launch({ dataDir, args: ["--background"] });
  const visibility = () => app.execute("return document.visibilityState");
  try {
    await waitFor(() => tray.read().length > 0, "tray item");
    assert.equal(await visibility(), "hidden");
    // A second login start (autostart next to a compositor's exec) doesn't open it.
    runCli(dataDir, "--background");
    await sleep(1000);
    assert.equal(await visibility(), "hidden");
    runCli(dataDir, "--show");
    await waitFor(async () => (await visibility()) === "visible", "opened");
  } finally {
    await app.quit();
  }
});

test("with no tray, a login start waits minimised instead of hidden", async () => {
  const app = await launch({
    args: ["--background"],
    env: { XDG_SESSION_TYPE: "wayland", XDG_CURRENT_DESKTOP: "GNOME" },
  });
  try {
    // Minimising is a no-op without a window manager: what matters is it isn't hidden.
    assert.equal(await app.execute("return document.visibilityState"), "visible");
  } finally {
    await app.quit();
  }
});
