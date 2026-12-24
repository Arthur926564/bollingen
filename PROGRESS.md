# Progress

**Status (2026-12-13):** v0.1.0 is public (as Cloister); the app is now Bollingen (D33), and
the macOS and Windows port is through stage 2 (D32, D34, D35), not yet released there.
`make check` is green (Rust and Vitest tests, clippy, eslint, tsc, prettier, rustfmt), and
30 end-to-end tests drive the real app headlessly. You run the installed `cloister 0.1.0-1`
Arch package daily, with the site-blocking helper enabled, until you switch to Bollingen
(steps under "Renamed to Bollingen" below).

## Done

- **M1 Scaffold**: Tauri 2 + React + TS + Tailwind, SQLite with versioned migrations, one
  repository layer with sync-ready columns (enforced by a test), `make check/build/e2e`.
- **M2 Deep sessions**: start/pause/resume/end/abandon, end-of-session log, tray timer and
  menu, global shortcuts plus CLI actions for Wayland, crash/sleep recovery (D10 to D12).
- **M3 Scoreboard**: one goal, weekly target per week, week chart, streak of weeks on
  target, 12-week heatmap (D14).
- **M4 Planner**: timeline with mouse and keyboard editing, re-plan from now with full
  revision history, sessions started from deep blocks (D15, D16).
- **M5 Rituals**: shutdown checklist, calm state until morning, shutdown and review
  reminders, six-step weekly review (D17).
- **M6 Blocking**: lease-based `/etc/hosts` helper (`deepwork-blockd`), app stopping,
  scheduled internet blocks, dry-run interfaces. Proven crash-safe against a temp hosts
  file (D18, `docs/blocking-research.md`).
- **M7**: JSON/CSV export, JSON import with backup, keyboard help, Arch package, README
  with screenshots (D19).

## Since then

- **Dev builds are a separate app** (D20): repo builds use their own data folder and instance,
  with dry-run blocking. Your installed app and its data are never touched by development.
- **Automatic backup before migrations** (D20), in `backups/` next to your database.
- **Design pass** (D21): serif for your own words, transitions, a dimmed sidebar plus a
  remaining-time chip during sessions, a progress hairline under the timer.
- **Mini window** (D22): a small floating timer (intention, minutes left, Pause, Urge, open)
  shown during sessions whenever the main window isn't in front. `M`, tray, `deepwork --mini`.
- **Settings page fixed**: it rendered below an empty full-height view, so it looked blank.
  The e2e test now checks the heading is on screen, not just in the page.
- **Light, dark or system theme** (D23) under Settings → Appearance; applies instantly.
- **Mini window restyle** (D24): big minutes, intention in serif, the window fills with water
  as the session goes.
- **Mini window half as tall** (D24): one 320 × 48 line, controls on hover. Update the
  `size` in your Hyprland rule to `"320 48"` (and `move` to `"monitor_w-340 50"`).
- **Repeating blocks and commitments** (D25): "Repeat weekly…" on any block (e.g. TA CS-200,
  Tuesdays 14:15–16:00, 14 weeks). Days fill in when you open them; editing a copy and
  choosing "Apply to this and following" updates the rest; the past never changes. A new
  hatched "Commitment" kind for lectures and TA hours, also shown in the weekly review.

- **Renamed to Cloister, licensed GPL-3.0-or-later** (D26). Your data stays where it is
  (`~/.local/share/local.deepwork.app`). To switch your installed app over:
  1. `sudo systemctl disable --now deepwork-blockd@$(id -u).service` (before upgrading).
  2. `make package && sudo pacman -U packaging/arch/cloister-0.1.0-1-x86_64.pkg.tar.zst`
     (it replaces the `deepwork` package).
  3. `sudo systemctl enable --now cloister-blockd@$(id -u).service`
  4. In `hyprland.lua`: `deepwork` → `cloister` in the binds and exec, and the window rule
     title `^Deep Work mini$` → `^Cloister mini$`.

- **Renamed to Bollingen** (D33). Your data stays where it is. To switch your installed app:
  1. `sudo systemctl disable --now cloister-blockd@$(id -u).service` (before upgrading: the
     Arch package has no removal script that would do it).
  2. `make package && sudo pacman -U packaging/arch/bollingen-0.1.0-1-x86_64.pkg.tar.zst`
     (it replaces the `cloister` package).
  3. `sudo systemctl enable --now bollingen-blockd@$(id -u).service`
  4. In `hyprland.lua`: `cloister` → `bollingen` in the binds and exec, and the window rule
     title `^Cloister mini$` → `^Bollingen mini$`.
  5. Rename the GitHub repository to `bollingen` (Settings → General); GitHub redirects the
     old address.

- **Release job** (D27): pushing a `v*` tag builds .deb, .rpm and AppImage (the first two
  with the site-blocking helper) into a draft GitHub Release. `make bundle` builds the same
  files locally. The .deb installs cleanly on Ubuntu 24.04 and the .rpm on Fedora (both in
  Podman); the workflow ran by hand (9 min 42 s) and then on the `v0.1.0` tag.
- **Timetable import** (D29): Settings → Timetable imports, updates and removes an .ics
  timetable; commitments may overlap other blocks, drawn side by side. e2e: m11.
- **Release housekeeping**: the workflow's actions are on their Node 24 versions, and
  `scripts/release-notes.sh` joins the CHANGELOG's wrapped lines, so release notes no longer
  need unwrapping by hand before publishing.
- **Turn on site blocking** (D28): when the helper is installed but off, the Blocking page
  offers a button that runs `systemctl enable --now` for your user; the system asks for the
  password. Falls back to the command when there is no password dialog. Tested with unit
  and e2e tests; the real click needs one manual check after `make package`.

- **Wayland desktops** (D30): on Wayland, Settings shows how the detected desktop (GNOME,
  KDE, Sway, Hyprland) binds the shortcut commands instead of shortcut fields that do
  nothing. New databases on Wayland outside Hyprland start with the mini window off.
  NVIDIA under Wayland gets WebKit's rendering workaround automatically. With no tray to
  come back from, closing minimises during a session and quits otherwise. e2e: m12.
- **Start at login** (D31): Settings → Start at login writes an XDG autostart entry; the app
  then starts in the tray (or minimised with no tray) with `--background`. Off by default.
  e2e: m13.
- **macOS and Windows, stage 1** (D32): the code builds for both (`make cross` checks it from
  Linux); Linux-only parts are gated, and blocking reports "Linux only" there. CI checks every
  pull request on all three systems. Nothing user-visible yet.
- **macOS and Windows, stage 2a** (D34): the identifier `io.github.arthur926564.bollingen`,
  bundles, data folders, Dock reopen, tray icon and clicks, a log file, the export fallback.
  The tray menu now updates in place on every system instead of being rebuilt each second.
- **macOS and Windows, stage 2b** (D35): ⌘ ⌥ ⇧ ⌫ on a Mac; Settings and Blocking show no
  Linux-only parts there; "Check for new versions" and a Windows tray note. Linux unchanged.
- **Evidence review** (`docs/research/`): five literature reviews on deep-work habits, a
  synthesis ranking ideas by evidence, and a reviewed plan for the first five.
- **A forgiving Scoreboard** (D36): weeks on target in the last 12 instead of a streak that
  resets, the current and longest runs below, welcome back after a week away, and neutral
  words for sessions ended early. e2e: m3.
- **Planned vs actual, timer vs counted** (D37): the start form's median planned and timer
  lengths, the review's first-plan table, "counted · timer" wherever minutes were changed,
  and the rating as "felt n/5". e2e: m2, m5.
- **The review's if-then plan** (D38, migration 0009): written in Reflect, shown above the start
  form and on the paused screen the next week, and asked about at the next review. e2e: m5.
- **Where you stopped** (D39, migration 0010): a pause note (`N`), the log's next step, "Last
  time … Continue this" on the start form, "Left open today" at shutdown, the note in the mini
  window while paused. e2e: m2, m5, m9.
- **Safety pass** (D40, phase 1 of `docs/review/a-plus-plan.md`): crash-safe hosts writes with
  a journal, rename-over detection, peer checks and a hardened unit (exposure 1.1); protected
  programs; validated imports; a 500-site cap; private data folder and backup pruning; a
  panic-proof ticker. A CI job drives the installed helper on a throwaway VM. e2e: m6.
- **Runtime pass** (D41, phase 2 of the plan): no slow command or helper wait on the main
  thread, 27 → 8 statements per tick with indexes and a year-of-data test, settings saved
  by patch, keys and focus fixed, error boundaries and every failure shown, number fields
  that keep your text. e2e: m2, m6.
- **Architecture pass** (D42, phase 3 of the plan): the IPC contract generated from the Rust
  commands and checked by `tsc`, writes that emit their topics by type, loads that never
  write, settings defaults stored, shared rules in core with cases both sides run, soft
  delete and core's platform I/O checked by tests and lints, `commands.rs` split, pedantic
  clippy on core, environment variables listed once.
- **Frontend pass** (D43, phase 4 of the plan): drafts kept across screens, an 8 s undo for
  deleted blocks, every shortcut in one table and the help a real modal, contrast and `axe`
  checks in every palette, one dark palette, queries that follow their arguments, a component
  test for each view. e2e: m2, m4, m7, m15.
- **Tests and tooling** (D44, phase 5): e2e, coverage and a fresh clone in CI, a fixed clock and
  core-written test data for e2e, one pinned Rust, `make coverage`, and no more crash when a second
  launch hands over.
- **CI, releases and supply chain** (D45, phase 6): releases wait for CI and carry signed
  provenance, actions pinned by commit, Dependabot, `make audit`, Arch packages that name their
  commit. Provenance is first proven by the next release.

## You need to do

1. On GitHub, Settings → Advanced Security: turn on Dependabot alerts and security updates.
   Without them a security fix waits a week like any other update.
2. Optional, Settings → General → Releases: turn on immutable releases, so that re-running a
   tag's workflow can't replace files people have downloaded.

## Open questions

Q2 to Q18 under "Open questions for me" in DECISIONS.md (Q1, Q13 and Q14 are settled). The
ones most worth a look: Q2 (interrupted sessions pause rather than end), Q5 (do abandoned
sessions count), Q7 (`S` starts a block's session immediately), Q11 (blocking stays on
while paused).

## Known limitations

- Global shortcuts don't fire on Wayland (Tauri uses X11 grabs): Settings shows how to bind
  the CLI actions on your desktop.
- The mini window's "show when the main window isn't in front" relies on focus events; it
  was tested headless (X11), not yet on your Hyprland session.
- Waybar shows the tray icon and tooltip but may not show the tray _label_. The remaining
  time is in the tooltip and as the first menu row in every case.
- Site blocking acts on new connections: an already-open tab can keep working for up to a
  minute (browser DNS cache, keep-alive connections).
- Reminders remember what they sent in memory: restarting after your shutdown time can
  repeat the shutdown reminder once.
- Tauri is held at 2.12 because rustc is 1.91.1 (`rustup update` would allow 2.13; D9).
- Not verified: the real tray in Waybar, and any desktop other than Hyprland (GNOME and KDE
  are planned checks in a VM).

## Next ideas (not started)

- Companion browser extension for a friendlier "blocked" page (research doc, option 4).
- Merge import (last-writer-wins) as the first step towards sync.
