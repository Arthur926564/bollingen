import { describe, expect, it } from "vitest";
import type { Enforcement } from "../bindings/Enforcement";
import {
  helperSentence,
  statusSentence,
  ENABLE_COMMAND,
  LOG_COMMAND,
  turnOnNext,
} from "./blocking";

const e = (
  decision: Partial<Enforcement["plan"]["decision"]>,
  sites = 3,
  apps = 1,
): Enforcement => ({
  plan: {
    decision: { active: false, reason: null, changesAt: null, inWindow: false, ...decision },
    sites: [],
    apps: [],
    siteEntries: sites,
    appEntries: apps,
  },
  helper: "connected",
  sitesBlocked: (decision.active ?? false) && sites > 0,
  stopped: [],
  error: null,
});

describe("blocking sentences", () => {
  it("describes each state", () => {
    expect(statusSentence(e({ active: true, reason: "deepSession" }))).toBe(
      "Blocking 3 sites and 1 app during your deep session.",
    );
    expect(
      statusSentence(e({ active: true, reason: "outsideInternetWindow", changesAt: 750 }, 1, 0)),
    ).toBe("Blocking 1 site until 12:30, your next internet window.");
    expect(statusSentence(e({ inWindow: true, changesAt: 780 }))).toBe(
      "Internet window open until 13:00.",
    );
    expect(statusSentence(e({ changesAt: 480 }))).toBe(
      "Nothing is blocked. Scheduled blocking starts at 08:00.",
    );
    expect(statusSentence(e({}))).toBe(
      "Nothing is blocked. Blocking starts with your next deep session.",
    );
    expect(statusSentence(e({ active: true, reason: "deepSession" }, 0, 0))).toContain("empty");
  });

  it("doesn't claim to block where it can't", () => {
    const off = { ...e({ active: true, reason: "deepSession" }), helper: "unsupported" as const };
    expect(statusSentence(off)).toBe("Nothing is blocked on this computer.");
    expect(helperSentence(off)).toContain("Linux only for now");
  });

  it("says when sites that should be blocked aren't", () => {
    const active = { active: true, reason: "deepSession" } as const;
    const refused = { ...e(active, 2, 1), sitesBlocked: false, error: "Read-only file system" };
    expect(statusSentence(refused)).toBe(
      "Blocking 1 app during your deep session. Your sites are not blocked.",
    );
    expect(helperSentence(refused)).toBe(
      "The site blocking helper couldn't block your sites: Read-only file system",
    );
    expect(statusSentence({ ...e(active, 2, 0), sitesBlocked: false })).toBe(
      "Your sites are not blocked.",
    );
    // No sites on the list: nothing is missing.
    expect(helperSentence({ ...e(active, 0, 1), sitesBlocked: false })).toContain("connected");
  });

  it("says when sites stay blocked that should be free", () => {
    const stuck = { ...e({}), sitesBlocked: true, error: "Could not lift the site block: refused" };
    expect(statusSentence(stuck)).toBe("Your sites are still blocked.");
    expect(helperSentence(stuck)).toContain("Could not lift the site block: refused");
    expect(statusSentence({ ...stuck, sitesBlocked: false })).toBe(
      "Your sites may still be blocked.",
    );
    const emptied = { ...e({ active: true, reason: "deepSession" }, 0, 1), sitesBlocked: true };
    expect(statusSentence(emptied)).toBe(
      "Blocking 1 app during your deep session. Your sites are still blocked.",
    );
  });

  it("explains the helper", () => {
    expect(helperSentence({ ...e({}), helper: "notInstalled" })).toContain("needs sudo");
    expect(helperSentence({ ...e({}), helper: "unsupported" })).toContain("Linux only");
    expect(helperSentence({ ...e({}), helper: "error", error: "refused" })).toContain("refused");
    expect(helperSentence({ ...e({}), helper: "off" })).toContain("installed but off");
    expect(helperSentence({ ...e({}), helper: "otherUser" })).toContain("another account");
  });

  it("suggests what to try after turning the helper on failed", () => {
    expect(turnOnNext("auth")?.command).toBe(ENABLE_COMMAND);
    expect(turnOnNext("failed")?.command).toBe(ENABLE_COMMAND);
    expect(turnOnNext(undefined)?.command).toBe(ENABLE_COMMAND);
    expect(turnOnNext("start")?.command).toBe(LOG_COMMAND);
    // Another account's helper, or already asking: no command would help.
    expect(turnOnNext("conflict")).toBeNull();
    expect(turnOnNext("busy")).toBeNull();
  });
});
