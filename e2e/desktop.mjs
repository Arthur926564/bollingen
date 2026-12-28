// A real mouse, keyboard and second app on Windows (e2e/desktop.ps1). WebDriver's own mouse only
// exists inside a page: it moves no cursor, and takes the keyboard from no one.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { setTimeout as sleep } from "node:timers/promises";

export function desktop() {
  const typed = join(process.env.E2E_TMP, "typed.txt");
  const shots = resolve(import.meta.dirname, "../artifacts/screenshots");
  // The PowerShell every Windows has: the newer one splits the drawing library it needs.
  const args = [
    "-NoProfile",
    "-ExecutionPolicy",
    "Bypass",
    "-File",
    join(import.meta.dirname, "desktop.ps1"),
    "-Typed",
    typed,
  ];
  const shell = spawn("powershell.exe", args, { stdio: ["pipe", "pipe", "inherit"] });
  const lines = createInterface({ input: shell.stdout })[Symbol.asyncIterator]();
  const ask = async (command) => {
    shell.stdin.write(`${JSON.stringify(command)}\n`);
    const { value, done } = await lines.next();
    if (done) throw new Error("the desktop helper ended");
    const answer = JSON.parse(value);
    if (answer?.error) throw new Error(`${command.do}: ${answer.error}`);
    return answer;
  };
  const at = (x, y) => ask({ do: "move", x: Math.round(x), y: Math.round(y) });
  const desk = {
    move: at,
    click: async (x, y) => {
      await at(x, y);
      await sleep(150);
      await ask({ do: "down" });
      await sleep(60);
      await ask({ do: "up" });
      await sleep(300);
    },
    down: () => ask({ do: "down" }),
    up: () => ask({ do: "up" }),
    drag: async (from, to) => {
      await at(from.x, from.y);
      await sleep(200);
      await ask({ do: "down" });
      for (let i = 1; i <= 20; i++) {
        await at(from.x + ((to.x - from.x) * i) / 20, from.y + ((to.y - from.y) * i) / 20);
        await sleep(25);
      }
      await sleep(200);
      await ask({ do: "up" });
      await sleep(300);
    },
    type: (text) => ask({ do: "type", text }),
    typed: () => (existsSync(typed) ? readFileSync(typed, "utf8") : ""),
    front: () => ask({ do: "front" }),
    window: (title) => ask({ do: "window", title }),
    /** As its X does, also when another window covers it. Whether it was there. */
    close: (title) => ask({ do: "close", title }),
    area: () => ask({ do: "area" }),
    /** Minimise what is open: the machine's own console comes forward when an app closes. */
    clear: () => ask({ do: "clear" }),
    editor: () => ask({ do: "editor" }),
    shot: (name) => {
      mkdirSync(shots, { recursive: true });
      return ask({ do: "shot", path: join(shots, `${name}.png`) });
    },
    stop: () => shell.kill(),
  };
  return desk;
}
