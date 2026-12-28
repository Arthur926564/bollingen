import { describe, expect, it } from "vitest";
import { SHORTCUTS, heldTooLong, shortcutFor, shortcutRows, type Scope } from "./shortcuts";

const press = (key: string, held: Partial<KeyboardEvent> = {}) => ({
  key,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...held,
});
const scopes = Object.keys(SHORTCUTS) as Scope[];

describe("the shortcut table", () => {
  it("shows every shortcut, or the row it shares", () => {
    for (const scope of scopes) {
      const shown = new Set(shortcutRows(scope).map((r) => r.label));
      for (const [id, s] of Object.entries(SHORTCUTS[scope])) {
        const row = "sameRowAs" in s ? SHORTCUTS[scope][s.sameRowAs as never] : s;
        expect(shown, `${scope}.${id}`).toContain((row as { label: string }).label);
      }
    }
  });

  it("gives no key to two shortcuts of a scope", () => {
    for (const scope of scopes) {
      const keys = Object.values(SHORTCUTS[scope]).flatMap((s: { keys: readonly object[] }) =>
        s.keys.map((k) => JSON.stringify(k)),
      );
      expect(new Set(keys).size, scope).toBe(keys.length);
    }
  });
});

describe("a key held down", () => {
  const held = { repeat: true };
  it("counts once: no string of urges, pauses, re-plans or deleted blocks", () => {
    expect(heldTooLong("session", "urge", { repeat: false })).toBe(false);
    expect(heldTooLong("session", "urge", held)).toBe(true);
    expect(heldTooLong("session", "toggle", held)).toBe(true);
    expect(heldTooLong("plan", "replan", held)).toBe(true);
    expect(heldTooLong("plan", "remove", held)).toBe(true);
  });

  it("goes on moving what it moves", () => {
    for (const id of ["moveLater", "shorter", "next", "nextDay"] as const) {
      expect(heldTooLong("plan", id, held), id).toBe(false);
    }
  });
});

describe("shortcutFor", () => {
  it("ignores case, so Caps Lock changes nothing", () => {
    expect(shortcutFor("plan", press("N"))).toBe("add");
    expect(shortcutFor("session", press("D", { shiftKey: true }))).toBe("urge");
  });

  it("tells moving, resizing and choosing apart by the key held", () => {
    expect(shortcutFor("plan", press("ArrowDown"))).toBe("next");
    expect(shortcutFor("plan", press("ArrowDown", { shiftKey: true }))).toBe("moveLater");
    expect(shortcutFor("plan", press("ArrowUp", { altKey: true }))).toBe("shorter");
  });

  it("leaves Ctrl, ⌘ and Alt with a letter to the system", () => {
    expect(shortcutFor("plan", press("r", { ctrlKey: true }))).toBeUndefined();
    expect(shortcutFor("plan", press("s", { metaKey: true }))).toBeUndefined();
    expect(shortcutFor("session", press("d", { altKey: true }))).toBeUndefined();
  });

  it("takes a symbol however the layout types it", () => {
    // Option+5 on a French Mac; Shift+ß on a German keyboard.
    expect(shortcutFor("plan", press("[", { altKey: true }))).toBe("previousDay");
    expect(shortcutFor("everywhere", press("?", { shiftKey: true }))).toBe("help");
  });

  it("takes Ctrl or ⌘ where a shortcut asks for it, and only then", () => {
    expect(shortcutFor("undo", press("z", { metaKey: true }))).toBe("undo");
    expect(shortcutFor("undo", press("z"))).toBeUndefined();
    expect(shortcutFor("form", press("Enter", { ctrlKey: true }))).toBe("submit");
    expect(shortcutFor("form", press("Enter"))).toBeUndefined();
  });
});
