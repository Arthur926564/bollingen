import type { Enforcement } from "../bindings/Enforcement";
import { clockLabel } from "./timeline";
import type { ErrorKind } from "../bindings/ErrorKind";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Sites should be blocked now, and the helper says they aren't. */
const sitesOpen = (e: Enforcement) =>
  e.plan.decision.active && e.plan.siteEntries > 0 && !e.sitesBlocked;

/** What is blocked now and until when: what is enforced, not only what is planned. */
export function statusSentence(e: Enforcement): string {
  if (e.helper === "unsupported") return "Nothing is blocked on this computer.";
  const { decision, appEntries } = e.plan;
  const siteEntries = sitesOpen(e) ? 0 : e.plan.siteEntries;
  const what = [
    siteEntries > 0 ? plural(siteEntries, "site") : "",
    appEntries > 0 ? plural(appEntries, "app") : "",
  ]
    .filter(Boolean)
    .join(" and ");
  if (decision.active) {
    const but = sitesOpen(e)
      ? "Your sites are not blocked."
      : siteEntries === 0 && e.sitesBlocked
        ? "Your sites are still blocked."
        : siteEntries === 0 && e.error
          ? "Your sites may still be blocked."
          : "";
    if (!what) return but || "Blocking is on, but your blocklist is empty.";
    const until =
      decision.reason === "deepSession"
        ? "during your deep session"
        : `until ${clockLabel(decision.changesAt ?? 0)}, your next internet window`;
    return `Blocking ${what} ${until}. ${but}`.trim();
  }
  if (e.sitesBlocked) return "Your sites are still blocked.";
  // With nothing to block, the only thing that can fail is lifting a block.
  if (e.error) return "Your sites may still be blocked.";
  if (decision.inWindow) {
    return `Internet window open until ${clockLabel(decision.changesAt ?? 0)}.`;
  }
  if (decision.changesAt !== null) {
    return `Nothing is blocked. Scheduled blocking starts at ${clockLabel(decision.changesAt)}.`;
  }
  return "Nothing is blocked. Blocking starts with your next deep session.";
}

const helperProblem = (e: Enforcement) =>
  `The site blocking helper reported a problem${e.error ? `: ${e.error}` : "."}`;

export function helperSentence(e: Enforcement): string {
  switch (e.helper) {
    case "connected":
      if (sitesOpen(e))
        return `The site blocking helper couldn't block your sites${e.error ? `: ${e.error}` : "."}`;
      return e.error ? helperProblem(e) : "Site blocking helper connected.";
    case "dryRun":
      return "Dry run: blocking actions are logged, nothing is changed.";
    case "notInstalled":
      return "Sites can't be blocked until the helper is installed (once, needs sudo). Apps are blocked either way.";
    case "off":
      return "Site blocking is installed but off. Apps are blocked either way.";
    case "otherUser":
      return "Site blocking is in use by another account on this computer. Apps are blocked either way.";
    case "error":
      return helperProblem(e);
    case "unsupported":
      return "Blocking works on Linux only for now. Your lists and schedule are kept for when it comes here.";
  }
}

export const ENABLE_COMMAND = "sudo systemctl enable --now bollingen-blockd@$(id -u).service";
export const LOG_COMMAND = "journalctl -u bollingen-blockd@$(id -u).service";

/** After "Turn on site blocking" failed: what to try next, by the error's kind. */
export function turnOnNext(kind: ErrorKind | undefined): { hint: string; command: string } | null {
  switch (kind) {
    case "start":
      return { hint: "The helper didn't start. Its log says why:", command: LOG_COMMAND };
    case "conflict":
    case "busy":
      return null;
    default:
      return { hint: "You can turn it on from a terminal instead:", command: ENABLE_COMMAND };
  }
}
