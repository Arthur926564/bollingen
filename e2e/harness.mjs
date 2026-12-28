// Minimal W3C WebDriver client driving the real app through tauri-driver.
import { execFileSync, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { basename, join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { now, startingAt } from "./clock.mjs";

const root = resolve(import.meta.dirname, "..");
const WINDOWS = process.platform === "win32";
const EXE = WINDOWS ? ".exe" : "";
/** `BOLLINGEN_BINARY` tests another build, e.g. the one inside the Arch package. */
export const BINARY = process.env.BOLLINGEN_BINARY ?? join(root, `target/release/bollingen${EXE}`);
const DEVROOT_DRIVER = join(root, ".devroot/cargo/bin/tauri-driver");
/** `make devroot` installs one; otherwise the one on PATH. */
const DRIVER =
  process.env.TAURI_DRIVER ?? (existsSync(DEVROOT_DRIVER) ? DEVROOT_DRIVER : "tauri-driver");
const SHOTS = process.env.SHOTS_DIR ?? join(root, "artifacts/screenshots");
const AXE = () => readFileSync(join(root, "node_modules/axe-core/axe.min.js"), "utf8");
/** In the page: waits until nothing moves, by finishing what does. An animation can start a moment
 * after its cause, so it looks again until none has for a while. (Timers, not animation frames: a
 * hidden window draws none.) */
const SETTLED = `const settled = async () => {
  for (let quiet = 0, tries = 0; quiet < 3; tries++) {
    if (tries > 40) throw new Error("the page never stops moving");
    await new Promise((r) => setTimeout(r, 30));
    document.body.getBoundingClientRect(); // Applies pending styles, which starts them.
    const moving = document.getAnimations();
    quiet = moving.length ? 0 : quiet + 1;
    for (const a of moving) a.finish();
  }
};`;
const ELEMENT = "element-6066-11e4-a52e-4f735466cecf";
// WebDriver encodes named keys as private-use codepoints.
const KEYS = {
  Enter: "\uE007",
  Escape: "\uE00C",
  Control: "\uE009",
  Alt: "\uE00A",
  Shift: "\uE008",
  Backspace: "\uE003",
  Delete: "\uE017",
  ArrowUp: "\uE013",
  ArrowDown: "\uE015",
};

export const freshDataDir = () => mkdtempSync(join(process.env.E2E_TMP, "app-"));

/**
 * Run the binary as a second instance; it forwards its flags to the running app and exits.
 * It gets no display: GTK would fail to start, so this throws unless the launch hands over
 * before starting anything (src-tauri/src/handover.rs).
 */
export const runCli = (dataDir, ...args) =>
  execFileSync(BINARY, args, {
    env: {
      ...process.env,
      DISPLAY: undefined,
      ...(dataDir ? { BOLLINGEN_DATA_DIR: dataDir } : {}),
    },
    timeout: 10_000,
    stdio: "ignore",
  });

/** PID of the app instance using `dataDir`, or of any of this run's when null (from /proc). On
 * Windows, of any instance: the tests run one at a time there, on a machine of their own. */
export function appPid(dataDir, binary = BINARY) {
  if (WINDOWS) {
    const filter = `IMAGENAME eq ${basename(binary)}`;
    const list = execFileSync("tasklist", ["/FI", filter, "/FO", "CSV", "/NH"], {
      encoding: "utf8",
    });
    return Number(/^"[^"]+","(\d+)"/m.exec(list)?.[1]) || undefined;
  }
  const [name, value] = dataDir
    ? ["BOLLINGEN_DATA_DIR", dataDir]
    : ["E2E_TMP", process.env.E2E_TMP];
  for (const entry of readdirSync("/proc")) {
    if (!/^\d+$/.test(entry)) continue;
    try {
      const environ = readFileSync(`/proc/${entry}/environ`, "latin1").split("\0");
      const exe = readlinkSync(`/proc/${entry}/exe`);
      if (exe === binary && environ.includes(`${name}=${value}`)) return Number(entry);
    } catch {
      // Process gone or not ours.
    }
  }
  return undefined;
}

/** Press keys on the X server, outside the webview, as a real keyboard would. */
export const xkey = (...keys) =>
  execFileSync("python3", ["-I", join(root, "e2e/xkey.py"), ...keys], { timeout: 5_000 });

/** Ask the X window titled `title` of process `pid` to close, as its close button would. */
export const xclose = (pid, title) =>
  execFileSync("python3", ["-I", join(root, "e2e/xclose.py"), String(pid), title], {
    timeout: 5_000,
  });

/** Start a notification daemon on the test bus; `read()` returns what was shown. */
export async function notificationHost() {
  const out = join(process.env.E2E_TMP, `notify-${randomUUID()}.jsonl`);
  const proc = spawn("python3", ["-I", join(root, "e2e/notifications.py"), out], {
    stdio: "inherit",
  });
  // It writes the file once it owns its name on the bus.
  await waitFor(() => existsSync(out), "a fake daemon");
  return {
    read: () => {
      try {
        return readFileSync(out, "utf8")
          .trim()
          .split("\n")
          .filter(Boolean)
          .map((l) => JSON.parse(l));
      } catch {
        return [];
      }
    },
    stop: () => proc.kill(),
  };
}

/** Start a tray host on the test bus; `read()` returns the registered items. */
export async function trayHost() {
  const out = join(process.env.E2E_TMP, `tray-${randomUUID()}.json`);
  const proc = spawn("python3", ["-I", join(root, "e2e/tray_watcher.py"), out], {
    stdio: "inherit",
  });
  // It writes the file once it owns its name on the bus.
  await waitFor(() => existsSync(out), "a fake daemon");
  return {
    read: () => {
      try {
        return JSON.parse(readFileSync(out, "utf8"));
      } catch {
        return [];
      }
    },
    stop: () => proc.kill(),
  };
}

const SCHEMES = { none: 0, dark: 1, light: 2 };

/** A desktop that prefers dark, light or neither on the test bus; `prefer()` changes its mind. */
export async function desktopPortal(scheme) {
  const proc = spawn("python3", ["-I", join(root, "e2e/portal.py"), String(SCHEMES[scheme])], {
    stdio: ["pipe", "pipe", "inherit"],
  });
  let ready = false;
  proc.stdout.on("data", () => (ready = true));
  await waitFor(() => ready, "a fake desktop portal");
  return {
    prefer: (next) => proc.stdin.write(`${SCHEMES[next]}\n`),
    stop: () => proc.kill(),
  };
}

const freePort = () =>
  new Promise((done) => {
    const server = createServer().listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => done(port));
    });
  });

/** Whether nothing holds `port` any more: a closed app's webview can, for a moment. */
const isFree = (port) =>
  new Promise((done) => {
    const server = createServer()
      .once("error", () => done(false))
      .listen(port, "127.0.0.1", () => server.close(() => done(true)));
  });

export async function waitFor(probe, what = "condition", timeout = 10_000) {
  const end = Date.now() + timeout;
  let last;
  for (;;) {
    try {
      const value = await probe();
      if (value) return value;
    } catch (error) {
      last = error;
    }
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`, { cause: last });
    await sleep(100);
  }
}

/** tauri-driver, answering. Another process can take a port between finding and using it: then
 * tauri-driver exits, or, if the native driver's port was taken, runs on and never answers. */
async function startDriver(env) {
  for (let attempt = 1; ; attempt++) {
    const [port, nativePort] = [await freePort(), await freePort()];
    const ports = ["--port", port, "--native-port", nativePort].map(String);
    const driver = spawn(DRIVER, [...ports, "--native-driver", "/usr/bin/WebKitWebDriver"], {
      env,
      stdio: "ignore",
    });
    let failed;
    driver.on("error", (e) => (failed = e));
    const answers = () =>
      fetch(`http://127.0.0.1:${port}/status`, { signal: AbortSignal.timeout(2_000) }).then(
        (r) => r.ok,
      );
    const problem = await waitFor(
      () => failed || driver.exitCode !== null || answers(),
      "tauri-driver",
    ).then(
      () => driver.exitCode !== null && new Error(`tauri-driver exited with ${driver.exitCode}`),
      (error) => error,
    );
    if (failed) throw new Error(`cannot run ${DRIVER}: ${failed.message}`);
    if (!problem) return { driver, port };
    driver.kill();
    if (attempt === 3) throw problem;
  }
}

/**
 * Windows: the app itself, built with a debugging port (DEBUG_PORT, previews.yml) that Edge's
 * driver attaches to: the webview ignores one asked for in the environment. Through
 * tauri-driver no session starts on GitHub's machines (actions/runner-images#14738).
 */
async function startAttached(env, binary, args) {
  // `appPid` can't tell a test's app from your own there, and `stop` ends what it finds.
  if (process.env.GITHUB_ACTIONS !== "true") throw new Error("on Windows, these run in CI only");
  const [port, debugPort] = [await freePort(), process.env.DEBUG_PORT];
  // Else the driver could attach to the last test's webview, or this one go without the port.
  await waitFor(() => isFree(debugPort), "the last app to let go of the debugging port", 30_000);
  const app = spawn(binary, args, {
    env: {
      ...env,
      // Its own, or it would join a browser still closing from the last test.
      WEBVIEW2_USER_DATA_FOLDER: mkdtempSync(join(process.env.E2E_TMP, "webview-")),
    },
    stdio: ["ignore", "inherit", "inherit"],
  });
  const driver = spawn(process.env.EDGE_DRIVER, [`--port=${port}`], { stdio: "ignore" });
  const answers = (p, path) =>
    fetch(`http://127.0.0.1:${p}${path}`, { signal: AbortSignal.timeout(2_000) }).then((r) => r.ok);
  try {
    await waitFor(() => answers(debugPort, "/json/version"), "the app's debugging port", 30_000);
    // Before the driver attaches: a page still blank here is the app's own doing, and attaching to
    // one that hasn't left about:blank seems to keep it there. Its address says where it is going,
    // its title that it has arrived.
    await waitFor(
      async () => {
        const response = await fetch(`http://127.0.0.1:${debugPort}/json/list`, {
          signal: AbortSignal.timeout(2_000),
        });
        const pages = (await response.json()).filter((t) => t.type === "page");
        if (pages.length > 0 && pages.every((p) => p.title === "Bollingen")) return true;
        throw new Error(`pages: ${pages.map((p) => `"${p.title}" at ${p.url}`).join(", ")}`);
      },
      "the app's pages, without a driver",
      30_000,
    );
    await waitFor(() => answers(port, "/status"), "msedgedriver");
  } catch (error) {
    driver.kill();
    // Which arguments the webview really got.
    const list =
      "Get-CimInstance Win32_Process -Filter \"Name='msedgewebview2.exe'\" | % CommandLine";
    execFileSync("powershell", ["-NoProfile", "-Command", list], { stdio: "inherit" });
    killTree(app.pid);
    throw new Error(`${error.message}; the app's exit code: ${app.exitCode}`, { cause: error });
  }
  const capabilities = {
    browserName: "webview2",
    "ms:edgeOptions": { debuggerAddress: `127.0.0.1:${debugPort}` },
  };
  return { driver, port, capabilities };
}

/** Windows: a process and what it started (the webview's own processes). */
const killTree = (pid) => {
  try {
    execFileSync("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore" });
  } catch {
    // Already gone.
  }
};

/** `dataDir: null` lets the app use its platform data folder (under the test's XDG dirs). */
export async function launch({
  dataDir = freshDataDir(),
  env = {},
  binary = BINARY,
  args = [],
} = {}) {
  const appEnv = {
    ...process.env,
    ...(dataDir === null ? {} : { BOLLINGEN_DATA_DIR: dataDir }),
    ...startingAt(now()),
    ...env,
  };
  const {
    driver,
    port,
    capabilities = { "tauri:options": { application: binary, args } },
  } = WINDOWS ? await startAttached(appEnv, binary, args) : await startDriver(appEnv);
  const base = `http://127.0.0.1:${port}`;

  async function call(method, path, body) {
    const response = await fetch(base + path, {
      method,
      headers: { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
    const { value } = await response.json();
    if (!response.ok) throw new Error(`${value?.error}: ${value?.message}`);
    return value;
  }

  /** End the driver, and the app if that didn't: the next launch must meet neither. */
  const stop = async () => {
    driver.kill();
    await waitFor(() => driver.exitCode !== null || driver.signalCode !== null, "driver gone");
    // The driver only attached to it there, so ending the session leaves it open.
    if (WINDOWS) killTree(appPid(dataDir, binary));
    await waitFor(() => !appPid(dataDir, binary), "the app gone", 5_000).catch(() => {
      const pid = appPid(dataDir, binary);
      if (pid) process.kill(pid, "SIGKILL");
    });
  };
  const { sessionId } = await call("POST", "/session", {
    capabilities: { alwaysMatch: capabilities },
  }).catch(async (error) => {
    await stop(); // Left running, it would keep the whole run from ending.
    throw error;
  });
  const s = `/session/${sessionId}`;
  const execute = (script, ...args) => call("POST", `${s}/execute/sync`, { script, args });

  const find = (css) =>
    waitFor(
      async () =>
        (await call("POST", `${s}/element`, { using: "css selector", value: css }))[ELEMENT],
      css,
    );

  const app = {
    dataDir,
    execute,
    /** Call a backend command from the current window. */
    invoke: (command, args = {}) =>
      call("POST", `${s}/execute/async`, {
        script: `const done = arguments[arguments.length - 1];
          window.__TAURI_INTERNALS__.invoke(arguments[0], arguments[1]).then(done, (e) => done({ error: e }));`,
        args: [command, args],
      }),
    /** What `axe` finds wrong on the page: serious and critical WCAG A and AA violations. */
    axe: async () => {
      if (!(await execute("return Boolean(window.axe)"))) await execute(AXE());
      const found = await call("POST", `${s}/execute/async`, {
        script: `const done = arguments[arguments.length - 1];
          // Judge the colours it settles on, not a fade on its way there.
          ${SETTLED}
          settled().then(() =>
            axe.run({ runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] })).then(
            (r) => done({ ran: r.passes.length, violations: r.violations }),
            (e) => done({ error: String(e) }));`,
        args: [],
      });
      if (found.error || !found.ran) throw new Error(`axe didn't run: ${found.error}`);
      return found.violations
        .filter((v) => ["serious", "critical"].includes(v.impact))
        .flatMap((v) =>
          v.nodes.map((n) => `${v.id}: ${n.target.join(" ")} (${n.any[0]?.message ?? v.help})`),
        );
    },
    /** Switch WebDriver to the window whose Tauri label is `label`. */
    switchTo: async (label) => {
      const handles = await call("GET", `${s}/window/handles`);
      const seen = [];
      for (const handle of handles) {
        await call("POST", `${s}/window`, { handle });
        // A page that isn't the app's, or not yet, has no label: the next one may be it.
        const [is, url] = await execute(
          "return [window.__TAURI_INTERNALS__?.metadata.currentWindow.label ?? null, location.href]",
        );
        if (is === label) return;
        seen.push(`${is} at ${url}`);
      }
      throw new Error(`no window labelled ${label} among: ${seen.join(", ")}`);
    },
    find,
    /** What an element shows. Trimmed: older WebKits end it with a line break. */
    text: (css = "body") =>
      execute("return document.querySelector(arguments[0])?.innerText.trim()", css),
    waitForText: (text, css = "body") =>
      waitFor(async () => (await app.text(css))?.includes(text), `text "${text}" in ${css}`).catch(
        async (error) => {
          const shown = await app.text(css).catch(() => "a page that no longer answers");
          throw new Error(`${error.message}; it shows:\n${shown?.slice(0, 1500)}`, {
            cause: error,
          });
        },
      ),
    click: async (css) => call("POST", `${s}/element/${await find(css)}/click`, {}),
    /** Click the first button whose visible text contains `label`. */
    clickButton: (label) =>
      waitFor(
        () =>
          execute(
            `const all = [...document.querySelectorAll("button")].filter((b) => !b.disabled);
             const b = all.find((b) => b.innerText.trim().startsWith(arguments[0]))
               ?? all.find((b) => b.innerText.includes(arguments[0]));
             b?.click(); return Boolean(b);`,
            label,
          ),
        `button "${label}"`,
      ),
    type: async (css, value) => {
      const id = await find(css);
      // WebDriver's own clearing doesn't tell the page, which could then put the old text back.
      await execute(
        `const [e] = arguments;
         e.focus();
         Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), "value").set.call(e, "");
         e.dispatchEvent(new Event("input", { bubbles: true }));`,
        { [ELEMENT]: id },
      );
      await call("POST", `${s}/element/${id}/value`, { text: value });
    },
    /** Choose a file in an <input type=file> (no clearing, it may be visually hidden). */
    upload: async (css, path) => {
      const id = await find(css);
      await call("POST", `${s}/element/${id}/value`, { text: path });
    },
    value: async (css) => {
      await find(css);
      return execute("return document.querySelector(arguments[0]).value", css);
    },
    select: async (css, value) => {
      await find(css);
      await execute(
        `const el = document.querySelector(arguments[0]);
         Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(el, arguments[1]);
         el.dispatchEvent(new Event("change", { bubbles: true }));`,
        css,
        value,
      );
    },
    press: async (...names) => {
      // A page is drawn a moment before it listens for keys (React runs effects after painting):
      // quicker than anyone can press, not quicker than a test on a busy machine.
      await call("POST", `${s}/execute/async`, {
        script: "const done = arguments[0]; setTimeout(() => setTimeout(done, 20), 0);",
        args: [],
      });
      const keys = names.map((k) => KEYS[k] ?? k);
      const actions = [
        ...keys.map((value) => ({ type: "keyDown", value })),
        ...keys.toReversed().map((value) => ({ type: "keyUp", value })),
      ];
      await call("POST", `${s}/actions`, { actions: [{ type: "key", id: "kb", actions }] });
    },
    hover: async (css) => {
      const id = await find(css);
      await execute(
        "document.querySelector(arguments[0]).scrollIntoView({ block: 'center' })",
        css,
      );
      await call("POST", `${s}/actions`, {
        actions: [
          {
            type: "pointer",
            id: "mouse",
            parameters: { pointerType: "mouse" },
            actions: [{ type: "pointerMove", duration: 0, origin: { [ELEMENT]: id }, x: 0, y: 0 }],
          },
        ],
      });
    },
    /** Mouse drag between two viewport points. */
    drag: async (from, to) => {
      const move = (p) => ({
        type: "pointerMove",
        duration: 0,
        origin: "viewport",
        x: Math.round(p.x),
        y: Math.round(p.y),
      });
      await call("POST", `${s}/actions`, {
        actions: [
          {
            type: "pointer",
            id: "mouse",
            parameters: { pointerType: "mouse" },
            actions: [
              move(from),
              { type: "pointerDown", button: 0 },
              { ...move({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }), duration: 100 },
              { ...move(to), duration: 100 },
              { type: "pointerUp", button: 0 },
            ],
          },
        ],
      });
    },
    /** Press Alt + the digit shown next to a view (works even while a field has focus). */
    goTo: async (view) => {
      const key = await execute(
        `return document.querySelector("[data-view='${view}'] kbd").textContent`,
      );
      await app.press("Alt", key);
      await waitFor(
        () =>
          execute(
            `return document.querySelector("[data-view='${view}']").getAttribute("aria-current") === "page"`,
          ),
        `view ${view}`,
      );
      // A new page slides in: a point measured on its way is off by a few minutes of a plan.
      const failed = await call("POST", `${s}/execute/async`, {
        script: `const done = arguments[arguments.length - 1]; ${SETTLED}
          settled().then(() => done(null), (e) => done(String(e)));`,
        args: [],
      });
      if (failed) throw new Error(failed);
    },
    resize: (width, height) => call("POST", `${s}/window/rect`, { width, height }),
    screenshot: async (name) => {
      mkdirSync(SHOTS, { recursive: true });
      await sleep(900); // Let the 700 ms depth transition finish.
      const png = await call("GET", `${s}/screenshot`);
      writeFileSync(join(SHOTS, `${name}.png`), Buffer.from(png, "base64"));
    },
    /** Close the main window as its close button would (WebDriver's close destroys it). */
    closeMain: (title = "Bollingen (dev)") => xclose(appPid(dataDir), title),
    quit: async () => {
      await call("DELETE", s).catch(() => {});
      await stop();
    },
  };

  await waitFor(async () => {
    // The driver may have picked the mini window.
    if (WINDOWS) await app.switchTo("main");
    return execute("return document.querySelector('#root > *') !== null");
  }, "app shell").catch(async (error) => {
    await stop();
    throw error;
  });
  return app;
}
