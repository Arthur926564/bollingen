import { describe, expect, it } from "vitest";
import { COMMANDS, desktopHelp } from "./desktop";

describe("desktopHelp", () => {
  it("leaves X11 and unknown sessions to the shortcut fields", () => {
    expect(desktopHelp({ session: "x11", name: "gnome" })).toBeUndefined();
    expect(desktopHelp({ session: "unknown", name: "other" })).toBeUndefined();
    expect(desktopHelp(undefined)).toBeUndefined();
  });

  it("gives the detected Wayland desktop's own steps", () => {
    expect(desktopHelp({ session: "wayland", name: "gnome" })?.shortcuts).toContain(
      "Custom Shortcuts",
    );
    expect(desktopHelp({ session: "wayland", name: "kde" })?.mini).toContain("Bollingen mini");
    expect(desktopHelp({ session: "wayland", name: "sway" })?.shortcuts).toContain("bindsym");
    expect(desktopHelp({ session: "wayland", name: "other" })?.label).toBe("your compositor");
    expect(desktopHelp({ session: "wayland", name: "hyprland" })?.login).toContain("exec-once");
    expect(desktopHelp({ session: "wayland", name: "gnome" })?.login).toBeUndefined();
  });

  it("lists every command-line action", () => {
    expect(COMMANDS.map(([, cmd]) => cmd.split(" ")[1])).toEqual([
      "--toggle",
      "--distraction",
      "--mini",
      "--show",
    ]);
  });
});
