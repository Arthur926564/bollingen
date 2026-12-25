import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { desktop } from "./desktop.mjs";
import { freshDataDir, launch } from "./harness.mjs";

test("trial", { timeout: 180_000 }, async () => {
  const desk = desktop();
  const app = await launch({ dataDir: freshDataDir() });
  const say = async (what) =>
    console.log(
      "TRIAL",
      what,
      JSON.stringify({
        front: await desk.front(),
        typed: desk.typed(),
        mini: await desk.window("Bollingen mini"),
      }),
    );
  try {
    await app.switchTo("main");
    await desk.editor();
    await sleep(2000);
    console.log("TRIAL area", JSON.stringify(await desk.area()));
    await app.type("textarea[name=intention]", "Write the parser tests");
    await app.clickButton("25 min");
    await app.press("Control", "Enter");
    await app.waitForText("Write the parser tests", "[data-testid=intention]");
    await say("session started");
    // Go and work in the other app, by its title bar's side: the mini window appears.
    const other = await desk.window("Another app");
    console.log("TRIAL other", JSON.stringify(other));
    await desk.click(other.x + 60, other.y + 60);
    await desk.type("a");
    await sleep(2500);
    await desk.type("b");
    await say("appeared, typed ab");
    await desk.shot("trial-1-appeared");
    const m = await desk.window("Bollingen mini");
    await desk.click(m.x + 30, m.y + 24);
    await say("clicked");
    await desk.type("c");
    await say("typed c after the click");
    const from = { x: m.x + 100, y: m.y + 24 };
    await desk.move(from.x, from.y);
    await sleep(200);
    await desk.down();
    for (let i = 1; i <= 20; i++) {
      await desk.move(from.x + i * 10, from.y + i * 8);
      await sleep(25);
      if (i % 5 === 0)
        console.log(
          "TRIAL drag",
          i * 10,
          i * 8,
          JSON.stringify(await desk.window("Bollingen mini")),
        );
    }
    await desk.up();
    await sleep(400);
    await say("dragged by 200,160");
    await desk.type("d");
    await say("typed d after the drag");
    await desk.shot("trial-2-dragged");
    // Its Pause button, with the real mouse.
    const n = await desk.window("Bollingen mini");
    await desk.move(n.x + 200, n.y + 24);
    await sleep(400);
    await desk.shot("trial-3-reached");
    await desk.click(n.x + n.w - 60, n.y + 24);
    await app.switchTo("mini");
    console.log("TRIAL mini text", JSON.stringify(await app.text("body")));
    await desk.type("e");
    await say("typed e after a button");
    // Top edge: resizing?
    await desk.drag({ x: n.x + 150, y: n.y + 1 }, { x: n.x + 150, y: n.y - 60 });
    await say("dragged the top edge up by 61");
  } finally {
    await app.quit();
    desk.stop();
  }
});
