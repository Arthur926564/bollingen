// What Settings says about shortcuts and the mini window on each desktop (D30).

export type Session = "x11" | "wayland" | "unknown";
export type DesktopName = "gnome" | "kde" | "hyprland" | "sway" | "other";

export interface Desktop {
  session: Session;
  name: DesktopName;
}

export interface DesktopHelp {
  /** "GNOME", "KDE Plasma", …, or "your compositor". */
  label: string;
  /** Where to add a shortcut that runs a command. */
  shortcuts: string;
  /** How to keep the mini window above other windows, when the desktop needs telling. */
  mini?: string;
  /** When the desktop doesn't read autostart entries by itself. */
  login?: string;
}

/** The commands a compositor shortcut can run; a second launch hands them to the app. */
export const COMMANDS = [
  ["Start or pause a session", "bollingen --toggle"],
  ["Log a distraction", "bollingen --distraction"],
  ["Show or hide the mini window", "bollingen --mini"],
  ["Open Bollingen", "bollingen --show"],
] as const;

const WAYLAND: Record<DesktopName, DesktopHelp> = {
  gnome: {
    label: "GNOME",
    shortcuts:
      "Open GNOME Settings → Keyboard → View and Customize Shortcuts → Custom Shortcuts, and add one shortcut for each command below.",
    mini: "GNOME can't keep the mini window above other windows, so it may sit behind them.",
  },
  kde: {
    label: "KDE Plasma",
    shortcuts:
      "Open System Settings → Keyboard → Shortcuts → Add New → Command or Script, and add one for each command below.",
    mini: "To keep it above other windows: System Settings → Window Management → Window Rules → Add New. Match the window title “Bollingen mini” exactly, then add Keep above other windows: Force Yes, Virtual Desktop: Force All Desktops, Accept focus: Force No.",
  },
  hyprland: {
    label: "Hyprland",
    shortcuts:
      "Bind each command below in your Hyprland config, for example bind = SUPER CTRL, S, exec, bollingen --toggle.",
    mini: "Add a window rule for the title “Bollingen mini” to make it float and pin it to every workspace. The README has one ready to copy.",
    login:
      "Hyprland starts only what its config lists, unless you use uwsm or dex: add exec-once = bollingen --background there instead.",
  },
  sway: {
    label: "Sway",
    shortcuts:
      "Bind each command below in your Sway config, for example bindsym $mod+Ctrl+s exec bollingen --toggle.",
    mini: 'To keep it above other windows: for_window [title="^Bollingen mini$"] floating enable, sticky enable.',
    login:
      "Sway starts only what its config lists, unless you use uwsm or dex: add exec bollingen --background there instead.",
  },
  other: {
    label: "your compositor",
    shortcuts: "Add a shortcut for each command below in your compositor's keyboard settings.",
    mini: "Your compositor needs a window rule to keep the window titled “Bollingen mini” above others.",
    login:
      "If your compositor doesn't read autostart entries, start bollingen --background from its config instead.",
  },
};

/**
 * Instructions for a Wayland desktop, where apps can't grab global shortcuts or keep a
 * window on top. `undefined` on X11: the shortcut fields work there as they are.
 */
export function desktopHelp(desktop: Desktop | undefined): DesktopHelp | undefined {
  if (desktop?.session !== "wayland") return undefined;
  return WAYLAND[desktop.name];
}
