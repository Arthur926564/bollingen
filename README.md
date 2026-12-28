# Bollingen

**A notebook for deep work.** Plan your day in time blocks, work for long stretches without
interruptions, write down how it went, and end the day with a shutdown ritual.

The name comes from the opening of _Deep Work_: the stone tower Carl Jung built in Bollingen,
on Lake Zurich, to think without interruption. The app was called Cloister until 0.1.0.

Bollingen brings the practices from Cal Newport's book _Deep Work_ together in one quiet Linux
app. It is not a Pomodoro timer: a session lasts as long as the work needs, and nothing tells
you to take a break. What it keeps is an honest record of how you actually work: what you set
out to produce, how long you really focused, how good that focus was, and what pulled you
away. Site and app blocking and the shutdown ritual make the habit easier to keep.

**It shows its evidence.** Most screens have a small _Why?_: what studies found about the practice, how
sure they let us be, and what they don't show. Some of it is strong, some thin, and nobody has
tested Bollingen itself. [What the research says](docs/evidence.md).

No account, no telemetry, no cloud: your notebook is one SQLite file on your computer.

**[Install](#install)** · [See the idea in a short film](https://arthurherbette.ch/bollingen/) · [How it follows the book](docs/guide.md) · [The evidence](docs/evidence.md) ·
[Desktops](#desktops) · [Site blocking](#site-blocking)

![The day's plan while a deep session runs](docs/screenshots/plan-in-session.png)

## A day with Bollingen

|                                                                                                                                                                                                                                                                                                                     |                                                                                                                                                                                                                                                                             |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Plan the day.** Lay it out in blocks on a timeline: deep, shallow, break, admin, and commitments such as lectures or meetings, which can repeat weekly or come from your timetable's .ics file. When the day goes off plan, _re-plan from now_: the past stays, the rest is redrawn, and every version is kept.   | **Work deeply.** Say what you'll produce, where, and by what rules, then start, or press one key on a deep block. Blocking turns on. The tray and a small floating window show the minutes left; when you feel the urge to check something, press `D` and count it instead. |
| ![Planner](docs/screenshots/plan.png)                                                                                                                                                                                                                                                                               | ![A deep session](docs/screenshots/session.png)                                                                                                                                                                                                                             |
| **Write down how it went.** Each session ends with a short log: the minutes that count, how focused it felt from 1 to 5, what got done, what distracted you. A crash or a sleeping laptop never adds time you didn't work. Later, a word or two finds all your sessions on something, and the hours they add up to. | **Shut down.** An end-of-day checklist you can edit, ending with _Shutdown complete_. Then a calm screen until the next morning.                                                                                                                                            |
| ![The end-of-session log](docs/screenshots/log.png)                                                                                                                                                                                                                                                                 | ![The shutdown ritual](docs/screenshots/shutdown.png)                                                                                                                                                                                                                       |
| **Review the week.** Six short steps: hours against your target, best and hardest sessions, when urges came, a reflection and an if-then plan, next week's target and its deep blocks.                                                                                                                              | **Keep score.** One goal, a weekly target of deep hours, weeks on target in the last 12, and a 12-week heatmap. Only logged minutes count.                                                                                                                                  |
| ![Weekly review](docs/screenshots/weekly-review.png)                                                                                                                                                                                                                                                                | ![Scoreboard](docs/screenshots/scoreboard.png)                                                                                                                                                                                                                              |

Notifications are limited to three: a session reaching its planned length, your shutdown
time, and your weekly review. New to the method? [The guide](docs/guide.md) maps each practice
in the book to the screen that holds it.

## Install

Download a package from the [latest release](../../releases/latest) (x86_64):

| Distribution                  | Install                                                                                 |
| ----------------------------- | --------------------------------------------------------------------------------------- |
| Ubuntu, Debian, Mint, Pop!_OS | Double-click the `.deb`, or `sudo apt install ./Bollingen_*_amd64.deb` from its folder  |
| Fedora, openSUSE              | Double-click the `.rpm`, or `sudo dnf install ./Bollingen-*.x86_64.rpm` from its folder |
| Arch Linux                    | Build the package from its PKGBUILD, below (AUR package coming)                         |
| Any other distribution        | The AppImage: `chmod +x Bollingen_*_amd64.AppImage`, then run it                        |

On Arch, the PKGBUILD builds the app and its helper from source (a few minutes):

```sh
git clone https://github.com/Arthur926564/bollingen.git
cd bollingen/packaging/arch && makepkg -si
```

The AppImage needs FUSE 2, which recent Ubuntu releases don't install by default:
`sudo apt install libfuse2t64` (Ubuntu 24.04 and later) or `libfuse2` (22.04).

Releases after 0.1.0 come with a signed statement of which commit each file was built from:
the release notes say how to check it.

Bollingen doesn't update itself and makes no network requests ([privacy](PRIVACY.md)). To hear about new versions,
use **Watch → Custom → Releases** on this page. To build it yourself, see
[docs/development.md](docs/development.md).

## Site blocking

Blocking apps needs no setup: during a session, programs on your list are closed. Blocking
websites needs a small helper, `bollingen-blockd`, because only root can change `/etc/hosts`.
The .deb, .rpm and Arch packages include it. Turn it on once: press **Turn on site blocking**
on the Blocking page and enter an administrator's password, or run

```sh
sudo systemctl enable --now bollingen-blockd@$(id -u).service
```

What the helper does, and doesn't:

- It only edits its own marked section of `/etc/hosts`, and only while Bollingen keeps asking
  it to: if Bollingen crashes or is killed, the block lifts by itself within 90 seconds.
- It clears its section when it stops, when it starts, and when the package is removed.
- It is a few hundred lines of Rust, runs under a hardened systemd unit, and talks only to your
  user through a socket only your user can open. Turn it off with
  `sudo systemctl disable --now bollingen-blockd@$(id -u).service`.

An already open tab may keep working for up to a minute (browser caches). AppImage users can
install the helper from the release's `bollingen-blockd_*.tar.gz`; see
[packaging/README-blockd.md](packaging/README-blockd.md). The design and the alternatives
considered are in [docs/blocking-research.md](docs/blocking-research.md).

## Desktops

Bollingen is developed on Arch with Hyprland. On X11 desktops (Xfce, Cinnamon, MATE, i3) the
shortcuts in Settings work as they are and the mini window stays on top. Wayland doesn't let
an app grab global shortcuts or keep a window on top, so there you bind the app's command-line
actions instead; a second launch hands them to the running app. Settings shows the steps for
the desktop you're on:

| Command                   | Does                                                             |
| ------------------------- | ---------------------------------------------------------------- |
| `bollingen --toggle`      | Pause or resume the session; with none open, show the start form |
| `bollingen --distraction` | Count an urge resisted                                           |
| `bollingen --mini`        | Show or hide the mini window                                     |
| `bollingen --show`        | Bring the main window forward                                    |

On an NVIDIA card under Wayland, Bollingen turns off WebKit's DMA-BUF renderer itself, which
otherwise leaves the window blank. If it still opens blank, start it as
`WEBKIT_DISABLE_DMABUF_RENDERER=1 bollingen`.

**Settings → Start at login** adds Bollingen to your desktop's autostart (GNOME, KDE, Xfce,
Cinnamon, and setups with uwsm or dex). It starts in the tray, or minimised when there is no
tray, so reminders and scheduled internet blocks run all day. Hyprland and Sway start only
what their config lists: run `bollingen --background` from there instead.

On Wayland outside Hyprland, the mini window starts turned off, since it can't stay on top
without a window rule; turn it on in Settings once your desktop keeps it there.

<details>
<summary><b>GNOME</b> (Ubuntu, Fedora Workstation)</summary>

- **Shortcuts:** Settings → Keyboard → View and Customize Shortcuts → Custom Shortcuts → add one
  per command above.
- **Tray:** GNOME shows tray icons only with the _AppIndicator_ extension. Ubuntu has it on;
  on Fedora install _AppIndicator and KStatusNotifierItem Support_. Without it, closing the
  window during a session minimises it, and otherwise quits Bollingen, as other apps do.
- **Mini window:** GNOME can't keep it above other windows, so it starts turned off.

Not yet tested on GNOME: please [report](../../issues) what doesn't work.

</details>

<details>
<summary><b>KDE Plasma</b></summary>

- **Shortcuts:** System Settings → Keyboard → Shortcuts → Add New → Command or Script, one per
  command above.
- **Mini window:** System Settings → Window Management → Window Rules → Add New. Match the
  window title `Bollingen mini` exactly, then add _Keep above other windows: Force Yes_,
  _Virtual Desktop: Force All Desktops_, _Accept focus: Force No_.

Not yet tested on KDE: please [report](../../issues) what doesn't work.

</details>

<details>
<summary><b>Hyprland</b></summary>

For Hyprland 0.53+ with a Lua config (`hyprland.lua`), checked with `Hyprland --verify-config`:

```lua
hl.exec_cmd("bollingen")

hl.bind(mainMod .. "+CTRL+S", hl.dsp.exec_cmd("bollingen --toggle"))      -- start / pause
hl.bind(mainMod .. "+CTRL+D", hl.dsp.exec_cmd("bollingen --distraction")) -- count an urge
hl.bind(mainMod .. "+CTRL+M", hl.dsp.exec_cmd("bollingen --mini"))        -- mini window
hl.bind(mainMod .. "+CTRL+O", hl.dsp.exec_cmd("bollingen --show"))

-- The mini window: floating, on every workspace, top right, never steals focus.
hl.window_rule({
    name  = "bollingen-mini",
    match = { title = "^Bollingen mini$" },
    float            = true,
    pin              = true,
    size             = "320 48",
    move             = "monitor_w-340 50",
    no_initial_focus = true,
    border_size      = 0,
    no_shadow        = true,
})
```

With an older `hyprland.conf`, the binds are `bind = SUPER CTRL, M, exec, bollingen --mini`
and the rule is `windowrulev2 = float, title:^(Bollingen mini)$` (plus `pin`, `size 320 48`,
`move 100%-340 50`, `noinitialfocus`).

</details>

<details>
<summary><b>Sway</b></summary>

```
bindsym $mod+Ctrl+s exec bollingen --toggle
bindsym $mod+Ctrl+d exec bollingen --distraction
bindsym $mod+Ctrl+m exec bollingen --mini
bindsym $mod+Ctrl+o exec bollingen --show

for_window [title="^Bollingen mini$"] floating enable, sticky enable, resize set 320 48
no_focus [title="^Bollingen mini$"]
```

Not yet tested on Sway: please [report](../../issues) what doesn't work.

</details>

## Keyboard

Press `?` in the app for the full list. The essentials: `1`–`7` (or `Alt+1`–`7` while
typing) switch screens. `Ctrl+Enter` starts a session. During a session, `Space` pauses
(then `N` notes where you stopped), `D` counts an urge, `M` shows the mini window and `E`
ends it. In the planner, `N` adds a block, `J`/`K` move between blocks, `Shift+↑↓` moves one,
`T` changes its kind, `Del` deletes it (`Ctrl+Z` within 8 seconds brings it back), `S` starts
it, `R` re-plans from now and `W` shows the whole week. On Focus, `Ctrl+Z` brings back a session you just deleted.

## Your data

Everything lives in one SQLite file (its path is shown in Settings). **Settings → Your data**
exports all of it to JSON (every table and row, lossless, re-importable) or to one CSV file
per table. Importing replaces everything after saving a backup of the current database.
To see a week in another calendar, **Export week…** in Plan saves it as an .ics file.
Bollingen also keeps a copy of the file for each of the last five days it ran, in the `backups` folder beside
it. If the file is ever damaged or gone, it opens the newest good copy, says so, and keeps the damaged file. The copies are
on the same disk: for a disk that fails or a lost computer, back up that folder or export now and then.
Nothing ever leaves your computer.

## How this was built

Bollingen is a personal project that I use every day. It was built with a lot of help from AI
coding tools, and it is tested in depth: unit tests in Rust and TypeScript, plus an end-to-end suite that
drives the real app, run on every change. It is still young software, so export your
data now and then (Settings → Your data), and please [report](../../issues) what breaks.
Contributions are welcome: [docs/development.md](docs/development.md) explains how to build
and test it.

Bollingen is an independent project, not affiliated with or endorsed by Cal Newport or the
publishers of _Deep Work_.

## License

[GPL-3.0-or-later](LICENSE). You may use, study, change and share it; anything you
distribute that is built from it must stay under the same license.
