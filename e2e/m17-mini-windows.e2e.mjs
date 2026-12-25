// The mini window on Windows with a real mouse, beside another app: Linux leaves its place and
// its dragging to the window manager.
import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { desktop } from "./desktop.mjs";
import { freshDataDir, launch, waitFor } from "./harness.mjs";

const skip = process.platform === "win32" ? false : "Windows only";
const MINI = "Bollingen mini";
const OTHER = "Another app";

test(
  "the mini window stays where you put it, and you keep typing elsewhere",
  { skip },
  async () => {
    const dataDir = freshDataDir();
    const desk = desktop();
    let app;
    const startSession = async () => {
      await app.switchTo("main");
      await app.type("textarea[name=intention]", "Write the parser tests");
      await app.clickButton("25 min");
      await app.press("Control", "Enter");
      await app.waitForText("Write the parser tests", "[data-testid=intention]");
    };
    /** Work in the other app, and wait for the mini window. */
    const goElsewhere = async () => {
      const other = await desk.window(OTHER);
      await desk.click(other.x + 60, other.y + 60);
      await waitFor(async () => (await desk.window(MINI)).visible, "the mini window");
      await sleep(500);
    };
    const place = async () => {
      const { x, y, w, h } = await desk.window(MINI);
      return { x, y, w, h };
    };
    /** Type one more letter: it must arrive in the other app. */
    let written = "";
    const stillTyping = async (letter, when) => {
      await desk.type(letter);
      written += letter;
      await waitFor(() => desk.typed() === written, `"${written}" typed ${when}`, 3000).catch(
        async (e) => {
          throw new Error(`${e.message}: got "${desk.typed()}", in front: ${await desk.front()}`);
        },
      );
    };
    try {
      await desk.clear();
      app = await launch({ dataDir });
      await desk.editor();
      await waitFor(async () => (await desk.window(OTHER))?.visible, "the other app", 20_000);
      await startSession();
      await goElsewhere();
      await stillTyping("a", "once it appeared");
      const area = await desk.area();
      const first = await place();
      assert.deepEqual([first.w, first.h], [320, 48]);
      assert.deepEqual(
        [first.x, first.y],
        [area.x + area.w - 320 - 16, area.y + area.h - 48 - 16],
        "bottom right first",
      );
      await desk.shot("m17-first-place");
      // WS_EX_TOOLWINDOW without WS_EX_APPWINDOW: neither in Alt+Tab nor in the taskbar.
      const { exStyle } = await desk.window(MINI);
      assert.equal(exStyle & 0x40080, 0x80);

      await desk.click(first.x + 30, first.y + 24);
      await stillTyping("b", "after a click on it");

      // By its text; the window is under the cursor all the way.
      const from = { x: first.x + 100, y: first.y + 24 };
      await desk.drag(from, { x: from.x - 500, y: from.y - 300 });
      await stillTyping("c", "after dragging it");
      const moved = await place();
      // Held where it was pressed, but for rounding.
      const near = (a, b) => Math.abs(a - b) <= 2;
      assert.ok(
        near(moved.x, first.x - 500) && near(moved.y, first.y - 300),
        JSON.stringify(moved),
      );
      assert.deepEqual([moved.w, moved.h], [320, 48]);

      // Its edge can't be pulled.
      await desk.drag({ x: moved.x + 319, y: moved.y + 1 }, { x: moved.x + 380, y: moved.y + 1 });
      const pulled = await place();
      assert.deepEqual([pulled.w, pulled.h], [320, 48]);

      // Let go half off the screen, it comes back whole.
      const grip = { x: pulled.x + 100, y: pulled.y + 24 };
      await desk.drag(grip, { x: area.x + area.w - 5, y: grip.y });
      const edge = await place();
      assert.equal(edge.x, area.x + area.w - 320, "whole, at the edge");

      // A button works, and takes nothing from the other app either.
      await desk.move(edge.x + 200, edge.y + 24);
      await sleep(400);
      await desk.shot("m17-reached");
      await app.switchTo("mini");
      const button = async (label) => {
        const [x, y] = await app.execute(
          `const r = document.querySelector("button[aria-label^='" + arguments[0] + "']").getBoundingClientRect();
         return [r.x + r.width / 2, r.y + r.height / 2]`,
          label,
        );
        assert.ok(x > 0, `${label} shows`);
        await desk.click(edge.x + x, edge.y + y);
      };
      await button("Pause");
      await waitFor(
        () => app.execute("return document.querySelector('[data-paused]') !== null"),
        "paused",
      );
      await stillTyping("d", "after pausing");

      // The next start finds it where it was left.
      await app.quit();
      app = await launch({ dataDir });
      await goElsewhere();
      assert.deepEqual(await place(), edge);
      await stillTyping("e", "after the restart");

      // Its × puts it away for this session.
      await desk.move(edge.x + 200, edge.y + 24);
      await sleep(400);
      await app.switchTo("mini");
      await button("Hide");
      await waitFor(async () => !(await desk.window(MINI)).visible, "hidden");
      await sleep(1500);
      assert.equal((await desk.window(MINI)).visible, false, "it stays away");
      await stillTyping("f", "after hiding it");
    } catch (error) {
      await desk.shot("m17-failed").catch(() => {});
      throw error;
    } finally {
      desk.stop();
      await app?.quit();
    }
  },
);
