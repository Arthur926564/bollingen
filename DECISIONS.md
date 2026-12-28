# Architecture decision log

Oldest first. An entry is not rewritten when a later one changes it: the index says what replaced
or extended it. Names and variables in old entries are those of their day (D26, D33).

## Index

- **D1** Domain logic lives in Rust (`crates/core`), React is a view
- **D2** SQLite via `rusqlite` (bundled) + `rusqlite_migration`
- **D3** Sync-ready schema
- **D4** Time model
- **D5** TypeScript 6.0, not 7.0
- **D6** IPC types generated from Rust with `ts-rs`
- **D7** WebKitGTK 4.1 from a project-local dev root → _moot where webkit2gtk-4.1 is installed_
- **D8** GUI verification under Xvfb + WebDriver → _the variable is now `BOLLINGEN_DATA_DIR`_
- **D9** Cargo MSRV-aware resolver; Tauri held at 2.12 → _the Rust version is now pinned, D44_
- **D10** Global shortcuts: X11 grabs plus a CLI for Wayland → _Wayland instructions in Settings: D30; other keys on Windows: D63_
- **D11** Session timing: pauses as rows, heartbeat, honest recovery → _a session without a timer since D62_
- **D12** Closing the window hides it to the tray → _without a tray: D30_
- **D13** Real tray and shortcut checks in e2e
- **D14** Scoreboard rules → _the streak replaced by D36_
- **D15** Planner: revisions, in-place edits, locking
- **D16** Optimistic edits with a serialised save queue → _undo added by D43_
- **D17** Shutdown and weekly review → _the workday can't be reopened since D61; the target: D65_
- **D18** Distraction control: hosts helper with a lease, SIGTERM for apps → _turned on from the app since D28; hardened by D40_
- **D19** Export/import and packaging → _imports checked since D40 and D46; package versions: D45_
- **D20** Dev builds are a separate app; migrations back up first → _5 backups kept since D40_
- **D21** Design pass: calmer, smoother
- **D22** Mini window → _look replaced by D24_
- **D23** Light, dark or system theme → _one dark palette since D43_
- **D24** Mini window restyle
- **D25** Weekly repeating blocks and commitments → _commitments may overlap since D29_
- **D26** Renamed to Cloister; GPL-3.0-or-later → _the name replaced by D33; licence and kept identifier stand_
- **D27** Release packages from GitHub Actions → _CI gate and provenance added by D45_
- **D28** Turning the site-blocking helper on from the app
- **D29** Importing a timetable from an .ics file
- **D30** Wayland desktops: instructions, mini window, rendering, closing → _settings defaults stored since D42_
- **D31** Start at login
- **D32** macOS and Windows: one codebase, Linux-only parts gated → _continued by D34 and D35_
- **D33** Renamed to Bollingen
- **D34** macOS and Windows, stage 2a: the shell
- **D35** macOS and Windows, stage 2b: what the screens say
- **D36** Scoreboard: weeks on target in the last 12, and welcome back → _the "Abandon" button is "End early" since D60_
- **D37** Timer and counted minutes; planned and actual
- **D38** The weekly review's if-then plan
- **D39** Where you stopped
- **D40** Safety pass: the helper, protected programs, imports, private data
- **D41** Runtime pass: a window that never waits, fewer reads, no silent failures
- **D42** Architecture pass: one contract, writes that announce themselves, rules in one place
- **D43** Frontend pass: drafts, undo, one table of keys, text you can read → _the schedule editor joined by D46_
- **D44** Tests and tooling: every pull request runs the app
- **D45** CI, releases and supply chain
- **D46** What a review of phases 1 to 6 found
- **D47** Docs that say what is true now
- **D48** What a second grading found
- **D49** Show the evidence with its limits; no "science-based" slogan
- **D50** The first five minutes: begin with less, judge nothing, no tour
- **D51** A landing page that shows the problem first, published by hand
- **D52** Plan suggests the one move that makes room for a long block
- **D53** Windows and macOS packages, tried on GitHub's machines before anyone else's
- **D54** Windows through the Microsoft Store
- **D55** Read the notebook back: your own words find past work
- **D56** A saved log can be corrected → _and a session deleted since D60_
- **D57** A copy each day, opened if the database is damaged → _or gone, since D64_
- **D58** The mini window on Windows: moved by the app, remembered
- **D59** The landing page opens with the author's own day
- **D60** A session can be taken back
- **D61** A shutdown is final
- **D62** A forgotten session can be added by hand, and says so
- **D63** On Windows, shortcuts use Alt+Shift
- **D64** An app that can't open its data says so, and never starts empty next to a copy
- **D65** A weekly target holds until the next one you set
- **D66** On Linux, lists and menus follow the theme chosen in Settings
- **D67** The week in Plan is for looking; you edit in the day
- **D68** A week can be copied into another calendar, once, as a file

## D1 — Domain logic lives in Rust (`crates/core`), React is a view (2026-12-05)

The tray, CLI actions, schedulers and blocking must work with the window hidden, so the
session state machine and policies cannot live in the webview. One implementation, in Rust.
`crates/core` has no Tauri dependency, so domain tests need neither WebKitGTK nor a display.
Vitest covers frontend-only logic (formatting, timeline geometry) and components.

## D2 — SQLite via `rusqlite` (bundled) + `rusqlite_migration` (2026-12-05)

Single-user, synchronous, embedded: an async ORM buys nothing. Migrations are plain SQL files,
append-only, tracked with `PRAGMA user_version`.

## D3 — Sync-ready schema (2026-12-05)

Every table: `id TEXT` (UUIDv7), `created_at`, `updated_at`, `deleted_at` (UTC epoch ms).
All writes go through the generic repository in `crates/core/src/repo`; deletes are soft.
A test walks `sqlite_master` and fails if a table lacks these columns. Nothing syncs.

## D4 — Time model (2026-12-05)

Instants are UTC epoch milliseconds. Anything the user thinks of as "a day" is stored as a
local calendar date (`YYYY-MM-DD`) fixed at write time, so travelling does not rewrite
history. A day begins at a configurable hour (default 04:00).

## D5 — TypeScript 6.0, not 7.0 (2026-12-05)

`typescript-eslint` does not support TS 7 yet (peer range `<6.1.0`).

## D6 — IPC types generated from Rust with `ts-rs` (2026-12-05)

`cargo test` writes `src/bindings/`. The files are committed; `make check` fails on drift.

## D7 — WebKitGTK 4.1 from a project-local dev root (2026-12-05)

`webkit2gtk-4.1` (required by Tauri 2) was not installed and installing needs sudo.
`scripts/devroot-setup.sh` downloads the official Arch packages (plus Xvfb), verifies their
signatures, extracts them to `.devroot/` (gitignored); `scripts/with-devroot.sh` overlays them
on `/usr` inside an unprivileged bubblewrap namespace. The system is not modified.
If the package is installed system-wide the wrapper becomes a no-op.

## D8 — GUI verification under Xvfb + WebDriver (2026-12-05)

Runs never appear on your Hyprland session and use a throwaway data directory
(`DEEPWORK_DATA_DIR`).

## D9 — Cargo MSRV-aware resolver; Tauri held at 2.12 (2026-12-05)

Tauri 2.13 needs rustc 1.92; you have 1.91.1. `resolver = "3"` picks compatible releases
instead of changing your toolchain. The npm `@tauri-apps/*` packages are pinned to match.

## D10 — Global shortcuts: X11 grabs plus a CLI for Wayland (2026-12-05)

`tauri-plugin-global-shortcut` grabs keys through X11. Under Hyprland that only fires while an
XWayland window has focus, so it cannot be relied on. Every shortcut action is also a flag
(`deepwork --toggle | --distraction | --show`). A second launch forwards its flags to the
running app over D-Bus (single-instance plugin) and exits in ~50 ms: bind those in
`hyprland.conf`. The in-app shortcuts stay for X11 desktops, other OSes and XWayland focus.
Defaults: Ctrl+Alt+S / D / O, editable in Settings.

## D11 — Session timing: pauses as rows, heartbeat, honest recovery (2026-12-05)

Focus time = wall time − pauses, computed from stored timestamps, never from a running counter.
The ticker records `last_seen_at` every 15 s. If a running session has not been seen for
over 2 min (crash, quit, suspend), it is paused at the last moment it was seen and flagged
`interrupted`. You decide whether to resume or end. The end-of-session log may claim up
to the full wall span (rounded up), because time spent working away from the computer is
real. The scoreboard counts **only** `logged_minutes`; abandoned sessions can be logged with
their real minutes but are flagged. One open session at a time is enforced by a unique index.

## D12 — Closing the window hides it to the tray (2026-12-05)

The session must keep timing. Quit from the tray menu. If no tray host is running, the close
button quits as normal.

## D13 — Real tray and shortcut checks in e2e (2026-12-05)

`e2e/tray_watcher.py` is a minimal StatusNotifierWatcher on the private test bus: it reads the
tray label and menu the way Waybar does. `e2e/xkey.py` sends real X key events through XTEST
(via ctypes, no new dependency) to exercise the global shortcuts.

## D14 — Scoreboard rules (2026-12-05)

- **What counts:** the sum of `logged_minutes`, attributed to the day the session started.
  Unlogged sessions count zero. Abandoned sessions count whatever you logged for them,
  because the log is your honest claim (Q5).
- **Streak = consecutive weeks on target** (superseded by D36: weeks on target in the last 12;
  this rule remains as the current run), not days: the weekly target is the lead measure,
  and a daily streak would punish rest days (Newport's shutdown is part of the method). The
  current week extends the streak once met and never breaks it before it is over.
- **Targets are per week, carried forward.** Changing it writes a row for the current week
  only. The first time a target is set, earlier weeks with logged data are pinned to the
  default (10 h) so a new target cannot rewrite history.
- **Heatmap levels** are relative to an even share of the weekly target over 5 days
  (<25 %, <50 %, <100 %, ≥100 %). Single-hue sequential ramp, table view for accessibility.
- **Goal history:** a new goal ends the previous one (kept, with `ended_on`).

## D15 — Planner: revisions, in-place edits, locking (2026-12-05)

- A day's plan is revisions 1..n (`plan_revisions`) with their blocks (`plan_blocks`). Only
  the latest revision is edited, in place. Moving blocks around in the morning is planning,
  not re-planning.
- **Re-plan from now** creates revision n+1 with `replan_from = now`. Blocks that ended are
  copied and locked; the block in progress is split at now; later blocks are copied to be
  redrawn. Nothing in the new revision may start before `replan_from`. Earlier revisions
  stay browsable, read-only. Re-plan count = revisions − 1, shown per day and per week.
- Blocks carry a stable `key` across revisions; sessions link to it (`plan_block_key`), so
  "in session · 40 min logged" follows a block through re-plans. Both halves of a split
  block share the key.
- Times are minutes from local midnight, from `day_start_hour` to +24 h (e.g. 04:00–28:00).
- Past days are read-only; future days can be planned (needed for shutdown and weekly review).
- Snap: 5 min for the mouse, 15 min for the keyboard.
- **Starting a deep block starts the session at once**, intention = block title, planned
  length = what remains of the block (Q7).

## D16 — Optimistic edits with a serialised save queue (2026-12-05)

The planner updates on screen first and saves in the background. Saves run one at a time,
always sending the latest state, and reloads that arrive mid-save are ignored. The backend
also matches an id-less block by its unique key, so a fast second edit cannot duplicate a
block the first save just created.

## D17 — Shutdown and weekly review (2026-12-05)

- The checklist is editable (add, remove, reorder). Ticks are stored per day, so each
  day starts with a fresh checklist. Default items follow Newport's ritual.
- "Shutdown complete" records the time and is refused while a session is open. Unticked
  steps are allowed: it's your ritual, not a gate.
- The calm screen replaces the whole app until the next day begins (`day_start_hour`,
  04:00 by default). "Reopen the workday" asks once more, then marks the shutdown as
  reopened; the record is kept.
- Reminders: shutdown time (default 17:30) and weekly review (default Friday 15:00), each at
  most once a day and never after it's done. "Sent today" lives in memory, so a restart
  can repeat one at most once. These and the session end are the only notifications.
- The review covers the current week from the review day on, and the previous week before
  it. Completing it snapshots hours and target and sets next week's target (only that
  week onward). Planning blocks for next week writes into the planner.
- Best session: highest quality, then most minutes. Worst ("hardest"): the reverse.

## D18 — Distraction control: hosts helper with a lease, SIGTERM for apps (2026-12-05)

Full research and trade-offs: `docs/blocking-research.md`. Summary:

- **Sites:** `/etc/hosts`, written only by `deepwork-blockd`, a small std-only root daemon
  (crates/blockd). It listens on a `0600` socket owned by your UID, accepts only validated
  host names mapped to `0.0.0.0`/`::`, edits only its own marked section, and **drops the
  block when the lease (90 s) is not renewed**. It also clears at start (boot) and on stop.
  The app renews every 30 s, clears on startup and on exit.
- **Apps:** SIGTERM to processes of your UID whose `comm`/exe name matches, every 2 s while
  blocking. Never PID 1, never itself.
- **When:** during an open session (running, or paused by you; not when "interrupted"), and
  when scheduled internet blocks are on, inside their hours, outside the allowed windows,
  before shutdown.
- **Interfaces:** `SiteBlocker` and `AppStopper` in `src-tauri/src/blocker/`, each with a
  dry-run implementation that logs JSON lines. `e2e/run.sh` forces dry-run, so tests never
  touch `/etc/hosts` or real processes. The real daemon is tested unprivileged against a
  temporary hosts file, including SIGKILL of the app: the lease clears the block by itself.
- The distraction tally (hotkey, CLI, in-session `D`) was built in M2.
- Installation is a manual sudo step (`packaging/README-blockd.md`). Until then the app
  says "helper not installed" and blocks apps only. Since D28 the installed app can turn an
  installed helper on itself (the system asks for the password).

## D19 — Export/import and packaging (2026-12-05)

- **JSON export** is generic over `sqlite_master`: every table, every row (soft-deleted ones
  too), with the schema version. New tables are included automatically.
- **Import replaces everything** in one transaction, after a `VACUUM INTO` backup to
  `<data dir>/backups/`. Exports from older schema versions load (missing columns take
  their defaults); newer ones are refused. Merging (last-writer-wins on `updated_at`) is
  what sync will need, but isn't needed yet.
- **CSV:** one file per table, RFC 4180 quoting. Exports go to Downloads, with no file dialog
  (one less plugin). Import uses the webview's file input.
- **Packaging:** a `PKGBUILD` built from the working tree (`make package`), shipping the app,
  the helper, a templated unit `deepwork-blockd@<uid>.service`, a desktop file and icons.
  `makepkg -d` skips the dependency check only because WebKitGTK may come from the dev
  root; the package itself depends on `webkit2gtk-4.1`. Build paths are remapped out of
  the binaries. Other OSes: `npx tauri build` with the default bundles is still possible,
  but blocking is Linux-only for now (no helper elsewhere, `/proc` scanning compiles to a
  no-op).

## D20 — Dev builds are a separate app; migrations back up first (2026-12-05)

So you can use the installed app while it is being developed:

- Everything built from the repo (`make build`, `make dev`, e2e) uses
  `src-tauri/tauri.dev.conf.json`: identifier `local.deepwork.app.dev`, name "Deep Work (dev)".
  That gives it its own data folder (`~/.local/share/local.deepwork.app.dev/`) and its own
  single-instance lock, so it runs next to the installed app instead of handing over to it.
  It shows "dev build" under the wordmark.
- Dev builds default to **dry-run blocking** (logged to `blocker-dry-run.jsonl` in their data
  folder). Otherwise a dev build starting up would clear the real helper's block, which
  belongs to the installed app.
- Only `make package` builds the real identity (`local.deepwork.app`). `make screenshots`
  builds one into `target/prod/` to photograph, isolated like every e2e test.
- **Before migrating an existing database**, `Db::open` writes a `VACUUM INTO` copy to
  `backups/before-migration-<time>-v<from>-to-v<to>.db` next to it (last 10 kept). A database
  from a newer version is refused untouched, with a message pointing at the backups.

## D21 — Design pass: calmer, smoother (2026-12-05)

- Your own words (intention, goal, the calm closing line) are set in IBM Plex Serif light.
  The interface stays in Plex Sans.
- Motion only answers actions: a 160 ms fade on view change; colour and border transitions on
  buttons, fields, nav and plan blocks; a 1 px press. The deep-water transition stays the one
  big moment. Everything is disabled under `prefers-reduced-motion`.
- During a session the sidebar dims to 45 % until hovered. A chip with the remaining time
  appears in it when you are on another screen. A hairline under the timer shows progress.
- Fields get a soft focus ring. Thin scrollbars, the logo mark beside the wordmark.

## D22 — Mini window (2026-12-05)

- A second Tauri window (`mini`, title "Deep Work mini"), created hidden at startup:
  borderless, no taskbar entry, not focusable (clicking its buttons never takes keyboard
  focus), asks for always-on-top and all workspaces. X11, macOS and Windows honour that;
  Wayland compositors need a rule (README has the Hyprland Lua rule, validated with
  `Hyprland --verify-config` on 0.57).
- **When it shows** (`mini::should_show`, unit-tested): during a session, when the main
  window isn't in front (hidden, minimised or unfocused). A manual toggle (`M`, tray,
  `deepwork --mini`, closing it) wins until the session ends. Setting `miniWindow` turns the
  automatic part off.
- **Content:** intention, **minutes left only** (no seconds; refreshed every 15 s), Pause,
  Urge, open. Dim (55 %) until hovered, on a solid deep-water background. (Restyled in D24.)

## D23 — Light, dark or system theme (2026-12-05)

- New setting `theme` (`system` | `light` | `dark`, default `system`), stored like every
  other key, so no migration. It sits at the top of Settings and **applies and saves as
  soon as you pick it**; the main settings form keeps whatever theme is stored when saved.
- `src/lib/theme.ts` sets `data-theme` on `<html>`; index.css has the dark palette under
  `[data-theme="dark"]` and under `prefers-color-scheme: dark` unless `data-theme="light"`
  (the two blocks must stay identical). A `localStorage` copy applies the theme before the
  first paint, so a dark theme never flashes light; the database stays the source of truth.
- **Sessions stay deep water in both themes**, and so does the mini window: that is the
  app's one bold moment (D21). Deep mode now also sets `color-scheme: dark` and a readable
  alert colour.
- Native `<select>`s ignore the palette in WebKitGTK (flat grey in dark), so `.field`
  selects draw their own chevron.

## D24 — Mini window restyle (2026-12-05)

- Minutes are the anchor: a large light figure on the left with "min left" (or "time's up",
  "min over") under it; your intention to its right in the serif, two lines at most.
- The window **fills with water from the bottom** as focus time accrues (`sessionProgress`):
  a surface line you feel rather than read, about a pixel a minute, full at the planned end.
  When paused the water goes stiller and "Paused" shows beside the controls.
- Icon buttons (pause/resume, open) and an "Urge n" tally, round hover targets. Only the
  controls are muted now; the old version dimmed everything to 55 % and looked washed out.
- **Half the height** (2026-12-06, on request): one line, 320 × 48 instead of 280 × 96.
  Minutes, then the intention on one line (full text on hover). The controls appear only
  on hover, taking room from the intention, so at rest the intention gets the full width.
  "Paused" shows at rest. The water keeps rising from the bottom but without a surface
  line, which struck through the text at this height. Your `hyprland.lua` rule must say
  `size = "320 48"` (README updated).
- **Why it stayed 200 px tall on Hyprland:** `.resizable(false)` makes GTK pin a window's
  min and max size to its content's natural size, and WebKit's natural height is 200 px,
  so the window sent `min = max = 320 × 200` and no size, asked by us or by a window rule,
  could shrink it. The window is resizable now (it has no frame to drag anyway). Xvfb has
  no window manager to enforce those limits, so e2e could not see it; checked on Hyprland
  with `WAYLAND_DEBUG=1`.

## D25 — Weekly repeating blocks and commitments (2026-12-06)

- **Commitment**, a fifth block kind, for fixed time (lectures, TA hours, meetings), as in
  Newport's planner where appointments go in first. Drawn hatched. Never deep, never starts
  a session, counted apart in the day's totals, shown in the weekly review's "next week"
  step so deep blocks are placed around it.
- **A rule copies its block into days; it is not a calendar layer.** `recurring_blocks`
  holds the rule (kind, title, times, ISO weekdays, first and last day). Opening a day from
  today on that has no plan yet fills it from the rules (`recurring::fill`, called by
  `planner::load`); from then on the copies are ordinary blocks with
  `plan_blocks.recurring_id`. Re-plans, locking and session links needed no change.
  Rejected: computing occurrences on the fly (needs an exceptions table and special cases
  for re-plans and sessions).
- **Never rewrite the past:** past days are never filled or changed, and a day that was
  never opened stays empty once it is past.
- **Changing a rule** ("Apply to this and following", from a copy): from that day on,
  copies nobody edited follow. Edits on the rule's first day or today change it in place;
  edits on a later day split it (the old rule ends the day before, a new one starts there),
  as calendars do for "this and following". A copy deleted for one day stays deleted. A
  copy already under way today is left alone.
- **Stopping:** "Delete this and later" ends the rule the day before, removing that day's
  copy even if edited (unless it is locked or already over). "Stop" in the day summary
  stops it after today.
- **Collisions:** a rule's block is never squeezed in. On already-planned days it is skipped
  and the days are reported ("Not added on Tue 15 Dec"). When two rules collide on a new
  day, commitments win, then the older rule. (Since D29 commitments may overlap anything,
  so only rules of the other kinds can collide.)
- Migration 0007 rebuilds `plan_blocks` (SQLite can't change a `CHECK`) to allow the new
  kind; a test proves existing blocks, soft-deleted ones included, come through.

## D26 — Renamed to Cloister; GPL-3.0-or-later (2026-12-09)

- **Why rename:** "Deep Work" is the book's title and the repo carried Cal Newport's name,
  which is risky for a public project and impossible to own. Cloister (a quiet enclosed place
  for focused work) was checked on GitHub (no productivity tool of that name), the AUR (free)
  and the web (cloister.com is a hotel; cloister.app is the planned domain). The app is
  described as "a planner and focus app inspired by the book _Deep Work_". Rejected: Carrel
  (several young "calm, local-first" desktop apps already use it).
- **Renamed everywhere** while the author is the only user, so no one else's setup breaks
  later: product and window names, the `cloister` command, `cloister-blockd` with its unit,
  socket and hosts markers, crates, the Arch package (`conflicts`/`replaces` `deepwork`),
  `CLOISTER_*` test variables, export file names and the export format.
- **Kept on purpose:** the identifier `local.deepwork.app` (it is the data folder and the
  single-instance lock) and `deepwork.db`. Changing them needs a migration that copies the
  data folder, planned as a separate step.
- **Compatibility:** imports accept `deepwork-export` files; the helper also strips a hosts
  section between the old `deepwork-blockd` markers, so a block left by the old helper is
  cleared when the new one starts.
- **License:** GPL-3.0-or-later. Anyone may use and change it; distributed changes stay open.

## D27 — Release packages from GitHub Actions (2026-12-09)

- **On a `v*` tag**, `.github/workflows/release.yml` builds on Ubuntu 22.04 (old glibc, so the
  files run on newer distributions): tests, then .deb, .rpm and AppImage through Tauri, plus
  `cloister-blockd_<v>_x86_64.tar.gz` and `SHA256SUMS`. The Release is a **draft**: nothing is
  public until the author presses Publish. The tag must match the version in `Cargo.toml`,
  `package.json` and a `CHANGELOG.md` section, whose text becomes the release notes.
- **The .deb and .rpm include the helper** and its unit (`src-tauri/tauri.bundle.conf.json`,
  kept apart so `make build` is unchanged). Install never enables it; upgrade restarts a
  running helper; removal disables and stops it, which clears its hosts section
  (`packaging/linux/*.sh`). The AppImage can't install a system service: AppImage users get
  the helper as a tarball with instructions.
- **Not yet:** AppImage auto-update (needs signing keys), the AUR package, Flatpak (its
  sandbox can't run the helper or stop other apps).
- **Release notes (2026-12-10):** GitHub shows every line break, so
  `scripts/release-notes.sh` prints the version's section with wrapped lines joined (lists,
  headings, tables and code blocks kept). The actions moved to their Node 24 majors
  (checkout v7, setup-node v7, upload-artifact v7, action-gh-release v3).

## D28 — Turning the site-blocking helper on from the app (2026-12-10)

- **States:** the helper not answering is `Off` when its unit file is installed (in any of
  systemd's unit folders) and `NotInstalled` otherwise. `PermissionDenied` on the socket is
  `OtherUser`: the helper serves one account per machine (one socket, one hosts section), and
  a second account turning it on would take it from the first, so the button is hidden then.
  So is a silent helper enabled for another uid (a `cloister-blockd@<uid>` link in a `*.wants`
  folder of `/etc` or `/run`): it may only be restarting. The folders are read only when the
  helper is silent (the page polls every 1.5 s). On click, the command checks the state
  again and asks `systemctl list-units --all 'cloister-blockd@*'` (no password) for an
  instance of another uid, started without being enabled; either refuses.
- **The button** runs `systemctl --no-reload enable --now cloister-blockd@<uid>.service`
  (argument list, uid from `getuid`, stdin closed so a terminal never becomes the prompt, no
  `--no-ask-password`). polkit asks through the desktop's dialog, once per action (enable,
  start), so one or two prompts; `--no-reload` spares a third (the packages already
  reloaded). One run at a time, across page visits. Not pkexec: its prompt reads "run
  systemctl as the super user". Not a shipped polkit rule: it would widen what any process
  running as the user can do.
- **Failures** carry a kind that picks the hint. `auth`: no password (cancelled, or no
  polkit agent on bare Hyprland or Sway, where it fails at once); the page shows the
  command with a Copy button, and says the helper starts at boot if only the start's
  prompt was cancelled. `start`: the helper didn't start; the page shows its log command.
  `conflict` and `busy`: the reason only, since the command would do what was refused.
- **Only the installed app may:** refused in dev builds and whenever `BOLLINGEN_BLOCKER` or
  `BOLLINGEN_BLOCKD_SOCKET` is set, and `Off` is only reported there (or with the test-only
  `BOLLINGEN_BLOCKD_UNIT_DIR`), so tests never show a working button. The real click is
  checked by hand after `make package`.
- **No Turn off button:** the helper does nothing unless the app renews a lease, turning it
  off needs the password again, and removing the package turns it off.

## D29 — Importing a timetable from an .ics file (2026-12-10)

- **Overlap:** commitments may overlap anything; deep, shallow, admin and break blocks still
  can't overlap each other. Overlapping blocks share the width; commitment time is counted
  once. A block stops only at blocks it can't overlap when moved or resized.
- **Storage:** one `calendar_events` row per occurrence, local wall time "YYYY-MM-DDTHH:MM";
  the plan day is computed when a day is filled, with the day-start hour of that moment.
  Copies carry `plan_blocks.event_id`; a re-plan keeps it; they can't become weekly rules.
- **Reading:** `icalendar` parses, `rrule` expands RRULE only; EXDATE, RDATE, overrides,
  cancellations and UNTIL (inclusive) are applied by us. Unknown zones (Windows names) are
  read as local time with a warning. A year ahead at most; 5,000 occurrences at most.
- **Updates** match occurrences one to one: (UID, occurrence), then (UID, plan day), then
  (title, plan day); ambiguous matches don't pair. Planned days change from today on, like
  weekly rules: never the past, started blocks, re-planned time, or copies you changed or
  deleted. Preview and import use the same diff. No network: you import a file.

## D30 — Wayland desktops: instructions, mini window, rendering, closing (2026-12-13)

- **Detection** reads the session, not the toolkit: `XDG_SESSION_TYPE`, then
  `WAYLAND_DISPLAY` or `DISPLAY`; the desktop from `XDG_CURRENT_DESKTOP` (a colon list),
  `HYPRLAND_INSTANCE_SIGNATURE` and `SWAYSOCK`. Forcing `GDK_BACKEND=x11` inside Wayland
  still counts as Wayland: XWayland grabs and "keep above" fail the same way.
- **Settings on Wayland** shows "Shortcuts on <desktop>": where that desktop adds a command
  shortcut, and the four commands. The shortcut fields are hidden (they do nothing there);
  their stored values stay and still save. X11 keeps the fields. The mini-window option
  gets a line on how that desktop keeps it on top, or that GNOME can't.
- **Mini window off on Wayland outside Hyprland, new databases only.** Settings store only
  what differs from the defaults, so changing the default would flip every existing
  install. Instead, a database created on such a session gets `miniWindow: false` written
  at creation. Existing databases and Hyprland are unchanged.
- **NVIDIA:** `WEBKIT_DISABLE_DMABUF_RENDERER=1` is set at startup when the session is
  Wayland and NVIDIA's kernel module is loaded (`/sys/module/nvidia`), unless the variable
  is already set (the user's value wins). Unverified on real NVIDIA hardware.
- **Closing the main window** hides it to the tray when a tray can be seen: always on X11
  (XEmbed or StatusNotifier), on Wayland only when `org.kde.StatusNotifierWatcher` has an
  owner on the session bus (Waybar, KDE, GNOME's AppIndicator extension). With no tray: a
  running session minimises the window, so it stays in the taskbar; otherwise the app
  quits like any other, so GNOME's "Quit" works. Reminders and scheduled internet blocks
  then stop until it is opened again.
- **Tested** with e2e m12: the app runs on the test X server while reading a GNOME or
  Hyprland Wayland session; `e2e/xclose.py` sends WM_DELETE_WINDOW, since WebDriver's close
  destroys the window without a close request.

## D31 — Start at login (2026-12-13)

- **The autostart entry is the setting**: `$XDG_CONFIG_HOME/autostart/cloister.desktop`
  (`cloister-dev.desktop` for dev builds), written or removed as soon as the box changes;
  nothing in the database. It counts as off when missing, `Hidden=true` or
  `X-GNOME-Autostart-enabled=false`. GNOME Tweaks copies the app's `cloister.desktop` under
  the same name, so a choice made there shows in Settings, and Off removes it.
- **Exec** is the running binary (`$APPIMAGE` for an AppImage, not its mount point), quoted
  as the Desktop Entry spec asks, plus `--background`.
- **`--background`** keeps the main window hidden when a tray can be seen (D30) and starts it
  minimised otherwise. The window is now hidden in `tauri.conf.json` and shown in setup, so
  a login start never flashes. A second `--background` launch leaves the running app as it
  is (an autostart entry next to a compositor's exec).
- **Off by default**, so no install changes. Hyprland, Sway and other compositors that don't
  read autostart entries get a line saying to start `cloister --background` from their
  config; your Hyprland exec is untouched.
- **Tested** with e2e m13: the entry is written and removed under the test's
  `XDG_CONFIG_HOME`; a `--background` start stays hidden with a tray, and not hidden without.

## D32 — macOS and Windows: one codebase, Linux-only parts gated (2026-12-13)

- **Plan:** `docs/cross-platform-plan.md` (agreed after two review rounds). The method ships on
  macOS and Windows first; blocking stays Linux only for now; Windows before macOS.
- **Gating:** Linux-only code sits behind `cfg(target_os = "linux")` unchanged: the helper crate
  (`crates/blockd` is empty elsewhere, its binary says "runs on Linux only"), the helper and
  SIGTERM code (`src-tauri/src/blocker/linux.rs`), `libc` and `zbus` (Linux-only
  dependencies), the StatusNotifier and NVIDIA checks; the XDG autostart entry is refused at
  run time off Linux (`autostart::SUPPORTED`).
- **Elsewhere** the blocking engine gets `Unsupported`: sites are left alone, the helper state
  reads `unsupported` ("Blocking works on Linux only for now"). Dry runs still log sites there
  (tests, dev builds); app stops never happen, since no processes are listed off Linux. Start
  at login refuses until stage 5.
- **Checks:** `make cross` runs clippy for Windows and macOS from Linux with stub C tools
  (nothing is linked, so no cross toolchain or SDK). CI (`.github/workflows/ci.yml`) runs the
  full checks on Linux and clippy plus tests on macOS and Windows. `.gitattributes` keeps LF
  checkouts on Windows. On Windows CI skips the shell's own tests until Tauri 2.13 (tauri-build
  2.7 leaves the test binary without its Common Controls manifest, tauri#13419).

## D33 — Renamed to Bollingen (2026-12-13)

- **Why:** two commercial Mac apps already use "Cloister": a menu-bar focus timer
  (dochigarden.com/cloister) and a site and app blocker (getcloister.app, listed since
  2026-10). Both sit in this app's category on the platforms it is about to reach (D32), so
  search and store names would collide. Renaming before the first macOS or Windows release,
  before the AUR package and while the identifier for those systems is still open, costs least.
- **Bollingen:** the tower Carl Jung built on Lake Zurich to think without interruption, the
  image _Deep Work_ opens with; a Swiss place, like the author. Checked on 2026-12-13: no
  repository on GitHub, no app on the App Store (iOS or Mac), Microsoft Store, Flathub or AUR,
  `bollingen.app` unregistered, and no Swiss trademark for the word (Swissreg's four hits are
  other marks whose owners live in Bollingen). Other candidates and why they lost:
  Fastness (reads as "speed"), Sandwalk (a GitHub tool has the name), and some 70 words already
  used by focus, notes or planner apps. EU and US registers were not searched.
- **Renamed everywhere, as in D26:** product and window names, the `bollingen` command,
  `bollingen-blockd` with its unit, socket and hosts markers, crates, packages (they replace
  `cloister`), the `BOLLINGEN_*` variables, export files and format. Kept: `local.deepwork.app`
  and `deepwork.db` (D26).
- **Compatibility:** `cloister-export` files import; the helper strips a section between the
  `cloister-blockd` markers too. The deb and rpm replace the `cloister` package, whose own
  removal script turns its helper off.
- **Identifier for macOS and Windows (stage 2a, D32):** `io.github.arthur926564.bollingen`.

## D34 — macOS and Windows, stage 2a: the shell (2026-12-13)

- **Tray, all systems:** the menu is rebuilt only when a session opens or closes; otherwise
  only the rows whose text changed are set (time, Pause/Resume, mini toggle, distraction
  count). Rebuilding every second closed or emptied the menu under the pointer on Windows.
  Linux gets the same path (the owner's choice), checked by the tray e2e test. Refreshes run
  on the main thread: menu calls from other threads wait for it, so a lock held elsewhere
  could deadlock with a tray click.
- **Identity:** `tauri.macos.conf.json` and `tauri.windows.conf.json` set
  `io.github.arthur926564.bollingen` and the bundles (app + dmg for macOS 13.3 or later;
  per-user NSIS). Linux keeps `local.deepwork.app`; dev builds keep `.dev` everywhere.
- **Data:** macOS `~/Library/Application Support/<id>/`, Windows Local AppData (not roaming:
  a SQLite file shouldn't follow the user between machines).
- **macOS:** a Dock click shows the main window; the menu bar icon is a template image
  (`assets/tray-template.svg`), tinted by the system.
- **Windows:** a left click on the tray icon opens the app; the menu is a right click.
- **Log file:** off Linux, errors also go to `bollingen.log` in the data folder (renamed to
  `.1` past 1 MB). Errors only, never what the user wrote: it will be attached to bug reports.
- **Exports:** off Linux, a refused Downloads folder (macOS asks first) falls back to
  `<data>/exports`.
- **Deferred from the plan's stage 2:** `accept_first_mouse` for the mini window on macOS
  (with the NSPanel work), and shortcuts written into new Windows databases (waits for Q3,
  the default Windows shortcuts).
- **Panics** go to the log file too, so a start that fails (the database won't open) leaves a
  trace where stderr is invisible.
- **Not yet run on either system:** all of this compiles for both (`make cross`, CI). The
  VM and cloud-Mac checklists in the plan come before the first release (stages 3 and 6).

## D35 — macOS and Windows, stage 2b: what the screens say (2026-12-13)

- **How the page knows:** the shell injects `window.__BOLLINGEN_PLATFORM__` into every
  window before its page loads (a plugin init script). `src/lib/platform.ts` reads it;
  anything unknown is Linux. Not `app_info` (asynchronous: a Mac would flash "Ctrl" first)
  and not the user agent (a guess about the system, which the shell knows; WebKitGTK's does
  say Linux, but sends a Mac's to some sites).
- **Keys:** on a Mac, Ctrl → ⌘ (the Ctrl shortcuts also answer to ⌘), Alt → ⌥, Shift → ⇧,
  Del → ⌫ (Backspace deletes too). Global shortcuts keep their stored form (Q3).
- **Off Linux:** Settings hides Start at login (stage 5), the `bollingen` commands and the
  Wayland note. Blocking says "Nothing is blocked on this computer." and that it works on
  Linux only for now; the lists are kept. "Check for new versions" opens the Releases page
  (a fixed URL through `open` or `explorer.exe`; the app makes no requests). Windows also says
  where a hidden tray icon goes.
- **Linux unchanged:** the e2e suite passes as before, and regenerated screenshots match
  except for a live timer one second apart.
- **Tests:** `BOLLINGEN_FAKE_PLATFORM` tells the page it runs on macOS or Windows (the shell
  still acts as Linux), so e2e `m14` checks those screens on Linux.

## D36 — Scoreboard: weeks on target in the last 12, and welcome back (2026-12-17)

The first item of the evidence review (`docs/research/README.md`, plan in
`docs/research/implementation-plan.md`). Showing people a broken streak lowers what they do next,
most when they blame themselves (Silverman & Barasch 2023); one missed week doesn't slow a habit
(Lally 2010); coming back after a miss is the moment that matters (Milkman 2021).

- **Headline:** weeks on target in the last 12 ("3 of 11"). Counted: finished weeks from the
  week of the first logged day on, plus the current week once met. An unfinished week never
  counts against you (as in D14). A new user whose first week is met sees "1 of 1".
- **Runs:** a quiet line under the stats: "Current run 3 weeks · longest 9", or "Longest run
  9 weeks" when the current run is 0, nothing before the first week on target. The current run
  is the old streak rule; the longest run is all-time. Supersedes D14's streak bullet.
- **No repair, no reserve weeks** (plan O1, O2): the headline is already forgiving and the
  heatmap stays exact. Easy to add if the run line still stings.
- **Welcome back:** after 7 or more days without any session (any status, logged or not), the
  start form says "Welcome back. Your earlier weeks stay in your record." The Scoreboard says it
  too, and keeps saying it through the week you come back. No count of days missed.
- **Words for lapses:** "Abandoned session" → "Session ended early", whose log asks "What got in
  the way? (optional)" (stored as distraction notes, so the review lists it). "Ended early"
  means abandoned everywhere (Recent sessions, the review). "short of the target" → "under the
  target"; "never logged (they count for nothing)" → "not logged, so not counted". The button
  stays "Abandon" with key `A`.
- **Start form context lines:** a read-only `focus_context` command gives the start form quiet
  lines from your record, at most three. Welcome back is the first; later items add theirs.

## D37 — Timer and counted minutes; planned and actual (2026-12-17)

Items 2 and 3 of the evidence review. People recall their own time poorly (self-reports correlate
r ≈ .38 with logs, Parry 2021), and the one fix for over-optimistic planning with evidence is
seeing your own past durations (Roy et al. 2008).

- **Timer vs counted:** "timer minutes" are the measured focus rounded down, the log form's own
  default. A session is _adjusted_ when its counted minutes differ. Derived, so it applies to
  sessions logged before this change too; nothing stored changes. The log form says "Timer: 62
  min. You're counting 75." once you change the number; Recent sessions and the review show
  "75 min counted · timer 62"; the review counts sessions "with minutes adjusted from the timer".
  D11's ceiling (the full wall span) stays.
- **The rating is a feeling:** "How focused did it feel?", shown as "felt 4/5". No averages of it
  are shown anywhere.
- **Start form:** after 5 sessions planned there, "Your last 10 sessions started here: planned …,
  timer … (medians)." Sessions started from a block are left out (their planned length is what
  was left of the block, Q7), as are sessions under a minute on the timer; sessions ended early
  count (plan O6, O8).
- **Review, Hours step:** deep minutes in each day's _first_ plan next to logged minutes, with
  totals (plan O7: a re-plan copies what already happened into the next revision, which would
  hide the gap). Read without filling days from weekly rules, so days never opened in the
  planner show "–" even if a rule would have planned them. Shown only when some day was planned.
  No colours for over or under.

## D38 — The weekly review's if-then plan (2026-12-17)

Item 4 of the evidence review. If-then plans ("implementation intentions") are among the
best-supported techniques in behaviour change (d ≈ 0.65 over 94 tests), including for shielding
work from distractions; a debrief works when it ends in a change that is checked.

- **Reflect step:** "What will you change next week?" becomes "Your plan for next week": _If_
  ___ _then I'll_ ___, each part optional, trimmed, at most 280 characters. The cue's
  placeholder comes from the week's busiest urge hour ("it's around 14:00 and I want to check
  something"); it is never filled in for you. "Write it freely instead" brings back the old
  text box (`to_change`); old reviews that used it keep showing it.
- **Storage (plan O10):** migration 0009 adds `plan_if`, `plan_then` and
  `previous_plan_outcome` to `weekly_reviews`. No parsing of old free text.
- **During the week:** a completed review's plan shows above the start form, and on the paused
  screen (sessions started from a block skip the form, Q7), for the 7 days after its week, the
  week it was written for. Drafts never show.
- **The next review** asks "Did it happen?" (yes, partly, no, plan O11), at the top of Reflect
  (O12), when the previous completed review within 13 days had a plan. The answer is stored on
  the new review, so completed reviews are never edited after the fact. Skipping is fine.
- **Start form lines:** at most three, in this order: this week's plan, planned vs timer, welcome
  back. (The next-step line of D39 goes first.) They refresh every minute, so they move on
  overnight.
- **Free text or plan:** the review saves only the mode on screen; switching drops the other.
- **Planned vs logged (D37) in a review before the week ends:** the totals cover the days so
  far; the days ahead show their plan apart.

## D39 — Where you stopped (2026-12-17)

Item 5 of the evidence review. Attention residue from unfinished work fades when you write a
ready-to-resume plan (Leroy & Glomb 2018; one lab paper, so graded B−), and Newport's shutdown
rests on the same idea: nothing left open without a next step.

- **Pause note** (`session_pauses.next_step`, migration 0010): while paused, an optional field,
  never focused for you; `N` focuses it. Saved after a short pause in typing, on Enter, on blur
  and when the pause ends. A save can land after a resume or an end from the tray or a
  shortcut: it goes to the pause just resumed, or to the pause open at the end until the session
  is logged (`note_where_stopped`, by session id). Trimmed, at most 280 characters. While running again: "You stopped
  at …" (the latest non-empty note). The mini window shows it in place of the intention while
  paused (plan O16).
- **Next step in the log** (`sessions.next_step`): the field opens when the session was ended
  early, its timer stayed under the plan or a pause note is waiting (core decides:
  `asks_next_step`), otherwise "Add a next step". It is prefilled only from the note of the
  pause open when the session ended (an earlier pause's note is stale), and follows that note
  if it arrives late, until you type.
- **Start form:** "Last time (date), intention: next step" with "Continue this", which fills the
  intention. Only the latest ended session counts (a later session without a next step means
  you moved on), for 7 days. It is the first of the at most three context lines (D38).
- **Shutdown:** "Left open today" lists today's work left with a next step, in order. Only the
  latest ended session of each piece of work counts (same intention, trimmed, ignoring case),
  so work continued and finished later in the day drops off, and continued work shows its newest
  step once. Nothing to tick: it is there so the day closes with each loop written down.
- Not done: carrying next steps into tomorrow's plan blocks (too much machinery for now).

## D40 — Safety pass: the helper, protected programs, imports, private data (2026-12-18)

Phase 1 of `docs/review/a-plus-plan.md`, with the owner's answers Q1, Q10, Q11 and Q12.

- **Hosts writes survive a crash.** The helper journals `{old, new}` in its state directory
  (synced, renamed into place), then truncates `/etc/hosts` to the part the two versions
  share and appends the rest, then syncs and drops the journal. At start (and `--clear`) a
  journal is replayed only when the file is still the old text or a prefix of the new one,
  so a later edit by you is never undone; a journal left by a failed write is settled before
  the next one. Without a journal (it can't be written on a full disk, and the write goes
  ahead: clearing must never wait for space), `strip_section` still removes a section cut
  anywhere (no END line, a partial last line, NUL bytes) and keeps every line of yours above
  the section: tested at every byte offset. Lines you added below it come back only through
  the journal. A clear that fails is retried every half second. Not a rename:
  `ReadWritePaths` bind-mounts the file.
- **The file stays yours:** it is read and written as bytes (a file that isn't UTF-8 works,
  and keeps every byte), and one with nothing of ours in it is never rewritten (line endings,
  trailing blank lines stay). A crash just after the blank line before BEGIN leaves that one
  blank line: it can't be told from yours, and blocks nothing.
- **A replaced hosts file** (an editor's rename) is noticed by its inode: the helper refuses
  writes and exits 75, and systemd starts it on the new file.
- **Who may connect** is checked per connection (`SO_PEERCRED`: root or the served uid), on
  top of the socket's 0600; a client gets 1 s to send its line.
- **Unit hardening:** system-call filter `@system-service` (keeps `@chown` for the socket),
  only `CAP_CHOWN` (root owns `/etc/hosts`; no DAC override), no devices, no IP, protected
  kernel, clock, hostname, `/proc` limited to its own process, `UMask=0077`.
  `systemd-analyze security`: 4.4 before, 1.1 after; CI fails above 2.0.
- **Protected programs (Q1).** The app refuses to put a desktop-session program (systemd,
  dbus, display servers, compositors, shells, audio, portals, itself) or a runtime that runs
  many programs (python, node, electron, java, flatpak, wine…) on the blocklist, with the
  reason; switching one back on is refused the same way. At stop time such an entry is
  ignored and a session process is never signalled, whatever matched it. Apps that run inside
  electron under their own name (Slack) still stop.
- **Imports keep the app's rules:** after loading, in the same transaction, blocklist entries
  must be in the form the app writes, settings pass `validate`, sessions, pauses and reviews
  stay in the bounds the app writes; anything else rolls the import back and names the row.
  A protected program, or a site past the cap, is imported switched off and the import says
  so (your own older export may name `java`): the file isn't refused for it.
- **At most 500 sites switched on** (`MAX_SITES`, the helper's 2000 names over 4 per site),
  on add and when switching one on; past it the helper would refuse the whole request.
- **Private data:** the data folder is 0700, backups and exports 0600 (Unix). Backups of each
  kind keep the newest 5 (Q11), never the one just made. No purge of deleted rows (Q10).
- **Robustness:** each stage of the ticker (session upkeep, reminders, blocking, display)
  catches its own panic, so one failing never stops the others; exports stay private where
  the drive allows it (not on FAT/NTFS, where they are still written); time arithmetic on
  stored numbers saturates; a clock set back records a heartbeat at once; cast lints are on.
- **Q12:** a CI job installs the helper on GitHub's throwaway VM and checks lease expiry,
  Clear, stop, SIGKILL and rename-over, each leaving `/etc/hosts` byte-for-byte unchanged.
- The Arch package now turns the helper off before removal, like the .deb and .rpm.

## D41 — Runtime pass: a window that never waits, fewer reads, no silent failures (2026-12-18)

Phase 2 of `docs/review/a-plus-plan.md`.

- **Nothing slow on the main thread.** Tauri runs synchronous commands on the main thread, so
  the window can't draw while one runs. Export, import, calendar preview and import, and the
  autostart commands are now `async` (Tauri runs them on its pool). The Blocking page's status
  no longer reads the engine: the ticker asks the helper how it is (at most every 1.5 s, on
  its own thread) and publishes a snapshot the command returns. Before, a helper that took
  its 3 s timeout froze the window, and the engine's lock made later polls queue behind it;
  an e2e test now holds a socket that never answers and times a quick command from the page.
  The fast commands stay synchronous, so two quick key presses still apply in order. Off
  the main thread isn't enough when a command holds the database while it works: a
  timetable file is parsed, and CSV files written, without it, so the window's other
  commands never queue behind them. Startup asks the helper once, not twice.
- **Fewer reads per second.** One tick read the open session, the settings and today's
  shutdown several times over (27 statements); the ticker now reads each once and hands
  them to reminders, blocking, the tray and the mini window, and reads whether this week's
  review is done only when its reminder would go: 6 reads, plus the upkeep's BEGIN and
  COMMIT. Migration 0011 adds indexes for distractions by session, sessions by start and
  sessions by plan block; the welcome-back check reads only the days it needs. A test seeds a
  year of data and fails if a tick, the planner or the start form scans a table, or if a tick
  runs more than 8 statements. The tray now also refreshes while it shows a session the tick
  no longer finds: a refresh from End could be overtaken by the ticker's older one.
- **Settings are always valid when read.** The rows are parsed once a tick; a row that
  doesn't parse, or a value `validate` refuses (an older version's, a hand edit), is left
  out and logged once at startup. Before, such a value made every later change refuse,
  the theme included. An import refuses a file with rows the app would leave out, or two
  that clash (the same shortcut twice); unknown keys from an older version still import.
- **The `/proc` scan** skips another account's processes on a `stat` alone. An entry owned
  by root is still read: a setuid-root program you started is root's there (the effective
  uid), and yours by its real uid. (A non-dumpable process keeps its folder yours; only the
  files in it are root's.)
- **Screens save only what they change** (`settings_update(patch)`): the Blocking schedule
  and the Settings form no longer send every setting, so two screens (or the theme switch)
  never undo each other's last change. "Schedule saved" stays after the reload it causes.
- **Keys go where you expect.** A mouse press on a button clicks it without taking the
  keyboard focus, so Space still pauses after you click "Urge resisted". Enter or Space on a
  control you reached with Tab belongs to that control, not the page's shortcuts. A field you
  were typing in is left first, so a block's title or time still saves. Fixed on
  the way: after "Keep going", the focus moved on to "Mini window", then back to "Keep going"
  when E reopened the choices, so Enter never ended the session (React reused the buttons;
  the two rows now have their own keys). The running session binds its key listener once.
- **No silent failures.** Each page sits in an error boundary (the error, and Try again;
  the sidebar stays), and each window in one more (Reload, since closing only hides it).
  Every failed read is shown where it was missing: Focus (which went blank without its
  settings), Blocking's status, the plan's repeat rules, the timetable list, the shutdown
  state, a file that can't be read for import, Reopen workday, Remove in the review. The mini
  window shows a failed button in place of the intention for 6 s, and a crash there reloads
  it on a click.
- **Number fields keep what you type.** They ran `Number()` on each keystroke, so clearing
  one to retype made it 0. They now keep the text, pass up only a valid number, mark an
  invalid one when you leave it, and give the browser the same message, so a form never
  submits a value other than the one on screen: Ctrl+Enter in the start form goes through
  the form's checks too, and the review, whose target sits outside a form, won't move on
  while it is invalid. A refused time in the block panel is marked with the reason instead of
  looking applied.
- **Reviewed** by a grader agent before merging: its six bugs (text lost on a click, a
  stale number submitted, a tray showing an ended session, work held under the database
  lock, the helper asked twice at startup, setuid programs skipped by the scan) are fixed
  above, with tests.

## D42 — Architecture pass: one contract, writes that announce themselves, rules in one place (2026-12-18)

Phase 3 of `docs/review/a-plus-plan.md`; the working plan, reviewed before starting, is
`docs/review/phase-3-plan.md`.

- **The IPC contract is generated** from the commands' Rust signatures (Q2, option C).
  `src-tauri/contract.rs`, run by `build.rs`, parses `src/commands/*.rs` with `syn` and writes
  the `generate_handler!` list and a ts-rs `Commands` type: each command's arguments and
  result. `src/lib/ipc.ts`'s `call` takes a command name and checks its arguments and result
  against that type, so renaming an argument in Rust fails `tsc`; a type test pins it. The
  generator refuses what it can't describe (a private, generic or cfg-gated command,
  `rename_all`, or a command outside the top level of a module file). Errors carry an `ErrorKind` (ten kinds, exported), so the page tells "refused"
  from "the database failed" without reading the message.
- **A write says what it changed.** The shell's database handle is a `Reader`: it gives no
  `&mut Db`, so no transaction, and every core function that writes takes one. (Raw SQL on
  its `&Connection` could still write; none does.) Writing goes through
  `AppState::write(app, &[Topic], f)`, which then emits those topics and refreshes the tray
  and the mini window. Topics are an exported type, so `tsc` refuses a page that subscribes to
  a topic that doesn't exist. Requests to a window (`WindowRequest`) have their own event.
- **Reads are reads.** Loading the plan, the shutdown checklist or the review no longer fills
  in today's copies of repeating blocks or the default checklist: each has a `prepare` the
  command calls first, through the same write path. A test opens the database with
  `query_only` and runs every load.
- **Settings keep their defaults.** Every key is stored once (`fill_missing` at each start and
  in import), so a default changed in a later version no longer changes an existing install,
  and D30's special case for the mini window is gone. Saving the value shown replaces a row
  the app had set aside (2.4) instead of leaving it there.
- **Rules both sides need live in core.** The focus context's lines, the review's planned vs
  logged table and its change (`ReviewChange`: free text or an if-then plan) come from core.
  The three rules both sides still run (the timer's minutes, "same work", the remaining time
  the tray and the page show) are checked against one file of cases,
  `testdata/shared-rules.json`, by Rust and by Vitest.
- **Soft delete checked.** A test parses core's sources with `syn` and fails on a statement
  that reads a table without `deleted_at IS NULL` for it (qualified by its alias when the
  statement names more than one table); the repository's own and the export's are allowed
  by name.
- **Core reads no clock, environment or process list.** Listing processes moved to the shell
  (`blocker/running.rs`); `Db::open` takes `now` (backup names keep their seconds format, so
  pruning still sorts them). `crates/core/clippy.toml` forbids the clock, the environment
  and listing folders; pruning backups says why it may. Core still writes its own files:
  the database, its backups and exports.
- **Smaller files.** `commands.rs` (817 lines) is a folder of six modules; the export helpers
  and the releases opener have their own files; the mini window's and the enabling flag's
  statics live in `AppState` (the log file and the fake clock stay global, each with a
  comment). A test fails when a shell file passes 400 lines before its tests.
- **Idiom.** Core passes `clippy::pedantic`: every public function returning `Result` says
  which error kinds it gives and when; four lints are declined in `Cargo.toml`, each with
  why. A plan block becomes a draft through one `From`.
- **Environment variables listed once**, in `src-tauri/src/env.rs`, the only file that reads
  them; a test writes the list into `docs/development.md`, and `make check` diffs it.

## D43 — Frontend pass: drafts, undo, one table of keys, text you can read (2026-12-24)

Phase 4 of `docs/review/a-plus-plan.md`; the working plan, reviewed before most of it was
built, is `docs/review/phase-4-plan.md`. Owner answers: keep drafts (Q7), an 8 s undo (Q8),
"urge" (Q9), phases 4 to 7 (Q13).

- **Drafts live in memory** (`src/lib/drafts.ts`), per form and per thing it is about: the start
  form, a session's log, a week's review, the goal, the checklist. Saving forgets one only if
  it is still what was saved. They aren't in the database: a draft is half a thought, and
  would need syncing, exporting and clearing. The review is the exception, since it already
  saved between steps: leaving its page saves too, unless its target isn't a number. Not the
  Settings and Blocking forms: a changed switch that isn't in force would look as if it were.
- **Undo brings the row back**, rather than adding a copy, so its sessions, weekly rule and
  timetable event stay attached: `planner::restore_block`, through a new `repo::restore`. It
  refuses a past day, a block of an earlier revision and a place taken since, and drops a link
  to a rule or event that no longer gives the day a copy. In the planner it goes through the
  save queue: each save sends the whole day, so one that waited would delete the block again.
  "Delete this and later" has no undo: it is a labelled choice, and it changes the rule.
- **Shortcuts are data** (`src/lib/shortcuts.ts`). Pages handle them by id through
  `useShortcuts`, so `tsc` refuses a key without a row or a row without a handler, and the help
  and the planner's panel draw the same rows. eslint refuses a `keydown` listener elsewhere;
  Enter and Esc inside one field stay with the field. The help is a `<dialog>` opened with
  `showModal`; every other shortcut waits while a dialog is open.
- **One dark palette.** `theme.ts` turns "system" into light or dark and follows the system, so
  each palette is one CSS rule that also works on part of a page (the swatches in Settings).
  CSS `light-dark()` would do it without script, but macOS 13.3, our minimum, lacks it.
- **No text fades by opacity.** What steps back changes colour instead. A unit test computes
  each pair of tokens used for text at 4.5:1 in the three palettes, and an e2e test runs `axe`
  (dev dependency only) on every screen: no serious or critical violation.
- **Queries.** `useQuery` passes arguments on and reads again when they change; reloads asked
  for during a read become one more read, so a write that names several topics costs a page
  two reads at most. The planner drops an answer about a day you already left.
- **Shared pieces** replace copies: calendar days and names (`dates.ts`), `useRun`,
  `StatusNote`, `LinkButton`.
- **Fonts** are the Latin and Latin Extended woff2 files, 10 instead of 68 (196 kB instead of
  908). Words in other alphabets are drawn with a system font.
- **Component tests** drive a flow in each view against one fake backend (`src/test/`).

## D44 — Tests and tooling: every pull request runs the app (2026-12-24)

Phase 5 of `docs/review/a-plus-plan.md`. The owner asked to work on alone, so Q4 follows the
plan's recommendation.

- **e2e on every pull request** (Q4), on Ubuntu, not nightly: a broken flow shows before the
  merge. Locally and in CI the suite runs as groups side by side (`e2e/all.sh`), each `run.sh`
  with its own X server, D-Bus session and folders.
- **One fixed clock.** Tests and app live on Wednesday 2 December 2026 from 10:00, Paris time,
  and it advances. Before, a run at 23:50, on a Friday or in another zone could differ. The
  price: a bug tied to today's date shows in the core's tests, which cover weeks, months and
  time changes, or not at all.
- **Test rows go through `repo::insert`** (`crates/core/examples/bollingen-seed.rs`), so a
  renamed column or a value the app would never write fails there.
- **Rust is pinned** (`rust-toolchain.toml`), and is the minimum version too: we only ever test
  one. A new Rust arrives in its own commit instead of breaking CI on some morning.
- **Coverage has a floor**, `coverage.json`, checked by CI: 95.5% of the core and helper, 72.5%
  of `src/`, whose remaining screens the e2e tests drive uncounted. A floor, not a target.
- **A second launch hands over first** (`src-tauri/src/handover.rs`). `bollingen --toggle` used to
  start GTK and an X11 thread before finding the running app, then crashed while exiting in 3 of
  3,908 launches; the action had already been handed over. Now it asks over D-Bus before starting
  anything: 0 of 5,928. It speaks the single-instance plugin's own protocol; if a later version
  changes that, nobody answers and the plugin takes over as before.
- **Checkboxes go by the click** (`src/components/Checkbox.tsx`; eslint refuses a plain one). Running
  the suite on Ubuntu lost a tick now and then: when the backend's answer to one tick arrived while
  the next was being handled, React redrew the box in between, saw no change and never called
  `onChange`. In 5 of 7 stress runs a tick vanished, unsaved; since, none in 5,700 pairs.

## D45 — CI, releases and supply chain (2026-12-24)

Phase 6 of `docs/review/a-plus-plan.md`. Q3 follows the plan's recommendation.

- **A release waits for all of CI** on the tagged commit: `release.yml` calls `ci.yml`, and only
  its last job, which builds nothing, may write to the repo. It gathers packages from any number
  of systems; the Windows build joins it after its checklist (stage 3 of the cross-platform plan).
  Release builds use no cache.
- **Provenance** (Q3): GitHub attestations for every file. They prove which commit and workflow
  made a file, not that the code is good. They are public and can't be taken back, so only a
  tagged release makes them.
- **Actions are pinned by commit.** Dependabot moves the pins, weekly, a week after a release.
- **`cargo deny` and `npm audit` on every pull request.** The first run found three flaws in
  `serde_json`, which reads imported files (fixed by updating). A new advisory can fail an
  unrelated pull request: update, or add an exception with its reason.
- **chrono and chrono-tz are kept** though now unmaintained. They have no known flaw, and `rrule`
  (calendar import) needs them. The suggested successor, `jiff`, would mean rewriting every date
  calculation: to decide on its own, not in a maintenance phase.
- **`make package` names its commit** (`0.1.0.r310.g1a2b3c4`) and refuses uncommitted changes.
  `makepkg -d` stays: it would otherwise insist on a pacman-installed Rust.

## D46 — What a review of phases 1 to 6 found (2026-12-24)

An agent judged the result as a whole instead of one phase's changes, and ran the app.

- **A press on the timeline leaves the panel's field first.** Titles and times save when their
  field is left, but selecting another block removed the field before that. A drag now changes
  only a block's times, on the block as it is, not as it was when the drag began.
- **The Blocking page says what is enforced, not what is planned.** It claimed to block sites
  when the helper had refused, and nothing blocked when it couldn't lift the block.
- **Start and Re-plan stop once when the edit before them was refused**, and say so: they work
  from what is saved. Asked again, they go on without it.
- **An import checks the plans, repeats, timetable and every date** too: one unreadable repeat
  stopped Plan, Shutdown and Review from opening. An event longer than a year is left out.
- **An import applies its shortcuts** at once.
- **A block the helper confirmed too late is lifted** when the session ends, not 90 s later. The
  engine asks at every tick until the block is gone. It stops if the helper isn't running, or if
  it doesn't answer and the lease of a block it never confirmed has ended.
- **The schedule editor keeps unsaved edits** like the other forms: Q7 named it, and phase 4 had
  left it out.
- **Left as they are:** CI needs a Mac runner even when GitHub has none free (the port needs the
  check; "Re-run failed jobs"). A block earlier than a day start you moved later must be moved or
  deleted before that day changes; the message says which. The helper gives a hosts file with
  Windows line endings Unix ones while it blocks.

## D47 — Docs that say what is true now (2026-12-24)

- **`PROGRESS.md` holds the current state only:** what to do, what is next, known limits. What was
  done is in the changelog and in this log. No test counts in prose: they were wrong within days.
- **This log opens with an index** instead of being split into one file per decision (Q6 of the A+
  plan). `make check` fails if a decision is missing from it.
- **`docs/README.md`** separates what is kept true from what was true when written.
- **The data folder's old name** has a design (`docs/identifier-migration.md`): copy, never move;
  old and new versions exclude each other. Nothing is built.

## D48 — What a second grading found (2026-12-24)

A fresh agent graded the whole app after phase 7; another reviewed the plan for these fixes.

- **Pages that show the time or "today" refresh every minute.** The planner read the clock only when
  something changed: its red line stood still, and left open overnight it stayed on yesterday.
- **A new day waits until you stop typing or dragging** (`useWhenFree`), five minutes at most for a
  field or a press left untouched. An edit to a day that has ended can't be saved, by the planner's rules: the
  page says it is lost.
- **Ctrl Enter belongs to the page, not to a form inside it.** From a form it submits that form; it
  never completes the shutdown while the checklist is being edited, nor a review: that stays a
  click. Held down, it counts once.
- **A question in the page takes the focus itself**, not its main button, and gives it back.
- **A reminder before the day's start is late that night.** Friday 00:30 is the night after Friday,
  as everywhere else in the app a day runs until its next start.
- **Calendar exceptions are read the way their series writes its times**, since some exporters leave
  the zone out. Stored keys stay the same, except for extra dates (RDATE) without a zone, which an
  update matches by what they look like.
- **The CI failure of the typed-title test was the test's:** it measured the page while it slid in.
- **Left as they are:** the planner's save queue (subtle, but tested); chrono (D45).

## D49 — Show the evidence with its limits; no "science-based" slogan (2026-12-24)

The idea was to set Bollingen apart by resting on current research. A second literature search
([06](docs/research/06-update-2026-12-24.md)) says how to do that honestly.

- **No slogan.** Scientific wording raises people's trust in an app whether or not it is earned, and no study
  has tested Bollingen. The app says so wherever it shows evidence; a test refuses "proven" and the like.
- **"Why?" on every screen but Settings** opens the practices of that screen: what was found, how strong it is, what it
  doesn't show, the papers. Only when asked, and not on Focus while a session runs or waits for its log. It includes what we have no
  evidence for, such as the 90-minute default.
- **One list, `src/lib/evidence.ts`;** a test writes `docs/evidence.md` from it, so the two can't
  differ. A claim changes in `docs/research/` first.
- **The number behind D38 was too good.** It leaned on d ≈ 0.65 for if-then plans; the effect is probably real but smaller. The plan stays: it
  costs one sentence a week.
- **Not built:** background noise (it slightly hurts people without ADHD), and advice on sleep,
  caffeine or exercise (not a planner's job).

## D50 — The first five minutes: begin with less, judge nothing, no tour (2026-12-24)

What makes the app worth keeping for someone who opens it for the first time? Six invented people (two
students, a developer, a tax consultant, a freelancer, a teacher), played by an AI, looked at the empty screens. That is a way to notice problems,
not evidence of what real people want: nobody real was asked.

- **Weeks before you started are not compared with a target.** The first review said "10 h under
  the target" for a week before the app was installed. A week counts from the first logged
  session, or from the first target you set. In "Earlier reviews" any week with nothing logged shows no target.
- **Start now** next to "Continue this": resuming is one press, at the length on the form.
- **Free before your last block:** Plan lists the free stretches from now on. The app lists and you choose; it never schedules. Gaps
  under 20 minutes and the time after the last block are left out. **Use** adds at most 90 minutes.
- **A 10-minute length** for short gaps. It is a length like the others, not a Pomodoro.
- **No tour or picture on first opening.** A drawing of what interruptions do to a day was tried as a web page; the
  invented people liked it once and did not want it in the way. It fits a landing page better.
- **Not built:** a summary to send to others (five of the six would never use it), and
  showing a "busy" status elsewhere (it needs the network).

## D51 — A landing page that shows the problem first, published by hand (2026-12-24)

- **It opens with a short film anyone can follow:** work fits in a day, four short interruptions push all of it out, and the
  same four together cost one piece. Then you move the meetings of a sample day yourself. Plain arithmetic, tested, and
  the page says so; it names no study and promises no result (D49).
- **First tried and dropped:** the day as a graph of depth, told while scrolling. The owner found it neither smooth nor clear to someone new. The graph stays
  only under the meetings, where moving one shows what it means.
- **Motion is kept for those two pictures.** The film can be skipped, and with "reduce motion" on nothing slides.

- **It says what puts people off before they download:** Linux only, young, nobody has tested it.
- **It loads only its own files** (its content policy enforces it): no fonts, scripts or counters from elsewhere, as
  the app makes no requests. We can't count visitors, and accept that.
- **`site/` is plain HTML, CSS and JavaScript,** no framework. `scripts/site.sh` adds the screenshots, icon and
  fonts the repo already has, so nothing is kept twice. The arithmetic is in `site/day.js`, tested with the rest.
- **The Site workflow runs only when someone presses it.** The page sends people to the latest release, and today
  that is still Cloister 0.1.0: publish after the next release.

## D52 — Plan suggests the one move that makes room for a long block (2026-12-24)

The owner liked "So move the meetings, not the work" on the landing page (D51) and asked for it in the app.

- **One suggestion, in the day panel, only when it helps:** moving that block makes room for one more
  90-minute block (what **Use** adds) before the end of the day's plan. Of the moves that make most room, the shortest.
- **The app never moves anything by itself.** **Move it** does it, with Undo; **Leave it there** ends the suggestion for
  that block until you quit the app. Remembering it for good would need a new column: later, if it is missed.
- **Only blocks that are yours to move:** shallow, admin and one-off commitments. Never the deep work, a break, an imported
  event (moving it here moves nothing in real life), a weekly commitment (a lecture, most often), or a block
  that has begun or has a session.
- **It promises room, not results** (D49): where the time goes is arithmetic; what you do with it is yours.

## D53 — Windows and macOS packages, tried on GitHub's machines before anyone else's (2026-12-24)

We own neither a Windows computer nor a Mac. Stage 3 of `docs/cross-platform-plan.md` starts anyway.

- **The Previews workflow** builds the Windows installer and a macOS disk image for both kinds of chip, then does what a user
  would: installs, opens, opens a second time, and on Windows uninstalls. Files stay with the run for 14 days.
- **On Windows the end-to-end tests run too,** the ten that need nothing from Linux. The harness starts the app itself and attaches Edge's
  driver to its webview, through a debugging port that only that build has. Through tauri-driver no session is known to start on
  those machines. All ten passed on the first run that got as far as the app.
- **What the pictures showed that no test had:** two scrollbars on Settings. The window could scroll behind the page, on Linux too, where
  scrollbars hide. A test now checks every screen for it.
- **Nobody is offered these files yet.** Windows waits until a person has tried it on a real computer: tray, notifications,
  sleep and keyboard layouts can't be judged from here. macOS also waits for notarization (Apple's paid membership).
- **macOS is signed ad hoc:** no known author, but a whole seal. Without it Apple chips call a downloaded app damaged.
- **CI's Mac is an Intel one.** The Apple-chip ones often had no machine free and the job was cancelled. So the
  Apple-chip half is built and never run, and the tests no longer run on an Apple chip.
- **The smoke tests set `BOLLINGEN_DATA_DIR`** like all others. That uninstalling keeps your data is checked with a stand-in file
  where the real folder would be.

## D54 — Windows through the Microsoft Store (2026-12-24)

The first real computer to get the Windows installer refused it: Smart App Control blocks files with
no known author, and has no exception for a single app. So an unsigned
installer isn't good enough, not even as a preview.

- **The Store signs the app itself,** and an account for one person is free. Paid signing (Microsoft's Artifact Signing)
  is open to individuals in the US and Canada only. That Smart App Control lets a Store app through is expected, not yet seen.
- **What had to be true first: an update keeps the data.** Windows gives a Store app a private place in AppData.
  `scripts/smoke-msix.ps1` installs the package, opens it, updates it and opens it again: the database is still
  there, unchanged by the update.
- **Uninstalling deletes the data,** unlike the installer. Settings says so in the Store's copy, and to export first. The
  Store page must say it too. Keeping the data outside needs a restricted permission, and
  Microsoft's pages don't say when the Store allows it.
- **Versions:** the Store refuses one that starts with 0, so the package's first number is always one more than the app's
  (0.2.0 is 1.2.0.0).
- **The Store's copy knows it is one** from the folder it runs in. It has no "Check for new versions", since the Store
  brings them, and it sends notifications under the id Windows gave it.
- **The Store's name and publisher** are in `packaging/windows/identity.json`. They aren't secret: they are in every
  package, and publishing takes the account.
- **Without WebView2,** which a few Windows 10 computers lack, the app can't show a window. The installer fetches it and the
  Store's copy can't, so the app says what is missing and offers Microsoft's download page.
- **Not done:** the Store page, and a person trying it.

## D55 — Read the notebook back: your own words find past work (2026-12-25)

After each session the app asks what got done. It then showed the answer only for a week's best and hardest
session: a notebook you could write in and not read. Questions such as "what have I done on the thesis since
October?" needed the CSV export.

- **One field above Recent sessions,** not a new screen. It lists each session that mentions every word, with what
  got done and the next step, and adds up the sessions and their counted minutes.
- **No projects or tags.** They ask for tidying before the work and go stale. The words you already
  write do the same: pressing a session searches for the words of its intention.
- **It looks in the intention, what got done and the next step.** Not in the urges: "checked the news" isn't work on the
  news, and would add its hours to it. Case, accents and the punctuation around a word don't matter. A word is found by its beginning, not its
  middle: "start" isn't work on "art".
- **The sum says what it is:** counted minutes of the sessions that mention the words. A session about two
  things counts whole for both.
- **Every ended session is read for each search,** in Rust, without an index: under a tenth of a second for ten years of three a day.
  At most 200 are listed; the sums cover all.
- **The field isn't there until there is a session to find** (D50).
- **Not built:** a Copy or share button (the text can be selected), charts per project, dates in the search.

## D56 — A saved log can be corrected (2026-12-25)

A saved log was final: the core could correct one, but no screen did. Now that past sessions can be read (D55), their
mistakes show.

- **Correct opens the log form in the list,** where the session is, with what you wrote. Same form, same rules: no more
  minutes than the session lasted.
- **It stays an honest record.** What the timer measured can't be edited, and shows beside your minutes when they differ. The
  day of the first log is kept. The scoreboard follows the correction; a weekly
  review already saved keeps the total it was written with.
- **While a correction is open, Ctrl Enter saves it.** With the start form above it, the key could
  otherwise have started a session.
- **Not built:** changing what you set out to do (a session is tied to its block's title), and deleting a session: counting 0
  minutes takes it out of the sums.

## D57 — A copy each day, opened if the database is damaged (2026-12-25)

The database was copied only before a migration or an import, so the newest copy could be months old. And a damaged
file stopped the app at startup: no window, no word.

- **One copy a day** (`backups/daily-YYYY-MM-DD.db`), made within a minute of the day's first run by the ticker, the newest five kept.
  None while there is no session or plan: an empty notebook must not push out the copies of a full one.
- **At startup** SQLite's `quick_check` reads the file. If its pages are broken, it isn't a database or it was cut to nothing, the
  newest daily copy that passes the same check takes its place, and a notice says which day it is from. The damaged file is kept as
  `damaged-<time>.db`, never deleted.
- **Not damage:** a file that can't be read for another reason (permission, a newer version), or values a constraint wouldn't
  allow. The app must not go back a day for those.
- **The notice stays until dismissed**, over restarts (`recovered.json`): the app may start at login and quit unread.
- **A copy dated in the future** (the clock was wrong) ranks last, or it would pass for the newest for years.
- **No setting, and no question at startup.** The copies are on the same disk, which the README says.

## D58 — The mini window on Windows: moved by the app, remembered (2026-12-25)

It opened wherever Windows cascades new windows, and couldn't be moved. Other systems leave both to the window manager and its rules.

- **First at the bottom right**, 16 px from the taskbar, on Bollingen's screen: near the clock, away from what you read.
- **You drag it by anything but a button.** On Windows the app moves it (`mini/win.rs`): the system's own dragging is reported not to
  redraw a window that never takes the keyboard. Elsewhere the system's dragging is used.
  A finger can't drag it: the app follows the mouse pointer, which a finger leaves behind.
- **Its place is the nearest corner of a named screen and the distance from it** at 100 % zoom (`mini/place.rs`), so another resolution,
  zoom or taskbar doesn't push it off. With that screen unplugged it stands on another, and goes back when the screen does:
  only your own dragging changes what is remembered.
- **`mini-window.json`, not Settings:** it means nothing on another computer, so exports leave it out. No setting either.
- **It is shown through Win32** (`SW_SHOWNOACTIVATE`), as the window library's own way takes the keyboard, and kept out of Alt+Tab.
- **Whether Bollingen is in front is asked of Windows**, not learned from focus events: opened behind another app, its page
  claims the focus and the mini window never came.
- **Tested with a real mouse and a second app** (`e2e/m17-mini-windows.e2e.mjs`): WebDriver's mouse can't take the keyboard from anyone.

## D59 — The landing page opens with the author's own day (2026-12-25)

People took the app for a Pomodoro timer and didn't see what they would gain. The page now begins with a day they may recognise.

- **A true story, signed:** they thought they worked 8 or 9 hours a day; Bollingen showed 5 or 6, sometimes 7. In the author's words, and theirs to change. Never
  rounded up or presented as what others will get (D49).
- **The film stays** (D51): its four interruptions are other people and the phone, so it shows where those hours went.
- **The weekly review replaces the shutdown picture:** the page promises to say where the week went, so it shows it.

## D60 — A session can be taken back (2026-12-26)

Someone started a session, logged it without meaning to, and couldn't undo it. A session ended by mistake was worse: its log form
stood in place of the start form until it was filled in. D56 had left deletion out, since counting 0 minutes takes a session out of the sums;
but it stays in the list, with a rating nobody gave.

- **Delete this session, on the log form,** so a mis-start is never logged. **Delete, beside Correct,** on past sessions. A line above the
  recent ones says that pressing one opens it: Correct was hard to find too.
- **Undo for 30 seconds, no question first.** The planner's 8 seconds (D43) suit a block, a title to type again. A session holds
  notes nobody can write again, and no screen brings it back later. So a look at another page doesn't lose it either; starting another
  session does.
- **Its urges go and come back with it.** The weekly review counts urges by day, so left behind they would still count. A review
  already saved keeps its total (D56).
- **While Undo shows, the start form doesn't take the focus:** in a field, Ctrl Z is the field's own.
- **A second press within half a second is ignored:** the next session's Delete may have moved under the pointer.
- **Only an ended session.** Tray, mini window and blocking follow the open one. No Discard beside "End early" either: a hard session shouldn't
  be erasable at the moment you give up on it. For the first five minutes a line under the end choices says what to do about a mis-start.
- **The right one.** A trial with 35 sessions called "Thesis" deleted the wrong one unnoticed. So pressing a recent session opens the list at that one,
  marked, with the focus on it; the undo note gives its day and minutes; and of several sessions still to log, the one that just ended comes first.
- **A session deleted before it was logged fills the start form in again,** if nothing is typed there: often only its length or a word was wrong.
  Not one from a planned block, which starts there again.
- **"Abandon" is now "End early"**, as everywhere else in the app: it sounded like throwing the session away, and it keeps it.
- **It is for what wasn't work.** The timer's minutes still can't be edited (D11). Like every delete here, it hides: the words stay in the
  data folder and in exports (`PRIVACY.md`).
- **Not built:** Delete on each recent row (eight of them, on the page opened every day), undoing just the log, a list of deleted sessions, stepping back
  through several deletes (a second one ends the first's undo).

## D61 — A shutdown is final (2026-12-26)

"Reopen the workday" stood on the calm screen all evening, two presses away (D17). But the ritual ends the day because there is no going back:
an app that reopens whenever you feel like it keeps the day open in your head. The owner's view, and the point of the method.

- **Undo for 30 seconds,** for a press by mistake. The core says how long is left and refuses after that, so restarting the app gives no more.
  Changing the computer's clock can still get round it; we don't fight that. An undone shutdown never was: the evening reminder still comes, which a reopened day didn't get.
- **Then nothing to press until the next day begins** (04:00 by default). Nor can you read your notes or change a setting until then.
  Something truly urgent can be done without the app.
- **The Shutdown page says so before you press, with the moment:** "After this, Bollingen stays closed until Thursday at 04:00." Not "tomorrow",
  which at 01:00 is wrong. The calm screen says it too.
- **Nothing calls you back:** no reminder after the shutdown, so none for the weekly review either. On its day the Shutdown page says it still waits.
- **A clock that ran ahead** when you shut down closes no day to come: that shutdown is cleared once the clock is right.
- **A day that an older version reopened stays open:** its record is read as before, but no new one is written.

## D62 — A forgotten session can be added by hand, and says so (2026-12-28)

The owner sometimes works without starting the timer. Until now those hours were lost, and a record with holes is untrue too. But hours typed in
later are easy to invent, and one invented hour makes the others doubtful. So it is possible, on terms the owner chose.

- **Today and yesterday only,** as the app counts days: a time before the day starts is the night after that day. After a shutdown
  (D61) the app is closed; the next morning "yesterday" is still there.
- **It asks for more than a log does:** what got done and why no timer ran can't be left empty, and a box, "I really did this
  work", is ticked each time. No time or length is suggested. A plain warning says what an invented hour costs. The box is the page's alone: it isn't stored, since nobody could check it.
- **Marked for good.** "Added by hand" shows wherever sessions are listed, in the correction too, and the weekly review says how much of the week no timer
  measured. The mark is the reason itself (`sessions.no_timer_reason`), so neither can be there without the other.
- **No timer minutes, rather than minutes that look like it** (`focused_ms` stays empty). So it is never "adjusted from the timer", and
  stays out of planned against timer (D37). Its hours are left out of urges per deep hour: urges are noted while a timer runs, so they would only dilute the rate.
- **The same minutes never count twice.** What counts is the time the other session measured: its pauses are free, or one left paused overnight would
  leave no room for a whole evening. So is a session that counts 0 minutes (D56); once its time is given to another, it can't count again. A timer left running all day and logged as one
  hour still holds the day: the app can't know which hour it was. Delete it and add its hour by hand too. Undoing a delete follows the same rule; adding a session ends the undo, as starting one does.
  Someone who counts a pause in a timed session's log (D11) can still add work in it: that log already shows "counted · timer".
- **Correct can lower its minutes, not raise them** (D56). To change its times, delete it and add it again.
- **It is a session like any other for what comes next:** if it is the latest, the start form no longer offers the step an earlier one left (D39). Correct can
  give it a next step.
- **Not offered before the first session** (D50): "Forgot the timer?" says nothing to someone who has never used it.
- **Not built:** older days, linking it to a planned block, a shortcut, urges and a next step in its form (Correct has them).

## D63 — On Windows, shortcuts use Alt+Shift (2026-12-28)

Windows treats AltGr as `Ctrl+Alt`, and a global shortcut takes its keys from every app. So with `Ctrl+Alt+S`, `D` and `O` (D10), a
Polish keyboard could no longer type ś and ó anywhere.

- **`Alt+Shift+S`, `D` and `O` on a new Windows install.** Windows' own apps prefer `Ctrl+Shift`, but `Ctrl+Shift+S` is "Save as" in many apps,
  and it would be taken from all of them. `Alt+Shift+D` is taken from Word, where it writes the date. Not tried yet on a real computer with two keyboard layouts, where `Alt+Shift` alone switches between them.
- **A file from Linux or a Mac brings its `Ctrl+Alt` shortcuts,** so importing it on Windows changes them the same way, your own too, and says which.
- **An installed copy keeps its shortcuts,** as with any default (plan 3.9): they may be a choice. The changelog says where to change them.
- **`Ctrl+Alt` with a function key stays:** those type nothing. A longer one you chose yourself stays too, such as `Ctrl+Alt+Shift+S`, though that types Ś.

## D64 — An app that can't open its data says so, and never starts empty next to a copy (2026-12-28)

A review found two silent ways to lose sight of a notebook. When the database couldn't be opened, the app ended without a window or a word. When
the file was gone, it started empty, ignored the daily copies (D57), and replaced them one by one once there was new work.

- **A box of the system's own** (`src-tauri/src/alert.rs`) gives the reason and the folder, then the app ends. On a full disk SQLite only says "disk I/O error", so the box adds
  that the disk may be full. Not a page: the pages can do nothing
  without the data. It uses what is there already: GTK, Win32, and `osascript` on a Mac.
- **The main window is created once the data is open.** Its page asks for it at once, and on Windows creating a window lets a second launch in: it
  found no data and ended the first one.
- **A missing database counts as a damaged one:** the newest good daily copy is opened, and the notice says the file was gone. To start over on purpose, remove the
  `backups` folder too. A link to a disk that isn't connected is not missing: the box says so, or the copy would hide the real file for good.

## D65 — A weekly target holds until the next one you set (2026-12-28)

The weekly review sets next week's target, the Scoreboard this week's "from this week on". With the review done on Friday, a target
set on Saturday turned back on Monday.

- **Setting a target removes those set earlier for later weeks.** The last one you set is the one that counts, whichever page it came from.
- **A review not completed yet stores a target only if you changed it,** or it would bring back the one it was opened with. A target set on the
  Scoreboard meanwhile clears it.
- **A completed review shows the target in force,** not the one it chose, if the Scoreboard changed it since.

## D66 — On Linux, lists and menus follow the theme chosen in Settings (2026-12-28)

The page has its own colours (D23), but GTK draws the lists and right-click menus that open over it, light or dark as the desktop asks. With
the light theme on a dark desktop, a black list opened on a pale page.

- **The app tells GTK which theme you chose,** at the start, when the setting changes, and again when the desktop changes its own, since Tauri then
  sets GTK to the desktop's.
- **"System" is dark if the desktop or GTK's own settings file asks for dark.** Tauri takes a desktop without a preference for a light one, so on
  Hyprland or Sway a dark set only in that file was lost. A desktop that does ask for light is believed over the file.
- **Not covered:** during a session the page is dark in every theme, but its lists keep the theme's colour (only three lists, all in Settings).
  Turning GTK dark for the length of a session would make "System" take the desktop for a dark one. Nor can a GTK theme that is dark by name (`Adwaita-dark`) be made light.
- **The light palette's quiet colours are a little darker:** lines, the selected page, empty days on the Scoreboard, and the grey text to go with them.
  They stood out from the page less than in the dark theme (1.24:1 against 1.52:1 for lines).

## D67 — The week in Plan is for looking; you edit in the day (2026-12-28)

Asked for: the whole week at once, not one day after the other. Chosen by the user from three: only look, move blocks too, or edit everything there.

- **Plan has two views, Day and Week** (`W`). It always opens on today's day. The week shows the plan as it stands, the deep hours of each day, and
  their sum next to your weekly target if you set one. Logged hours stay on the Scoreboard: this page is about what you intend.
- **Pressing a day or a block opens that day,** at that block. One place to edit keeps one set of rules: what is locked, what may overlap, undo.
- **Looking stores nothing.** A day you haven't opened shows what its weekly rules and your timetable would give it, worked out each time. Were it
  stored, changing a rule or a timetable would find weeks of days planned only because you looked at them. A past day that was never opened stays empty.
- **The week takes the size of the window,** in width and in height, so a large one leaves nothing empty and most need no scrolling. It shows 08:00 to
  18:00, and more when a block needs it. Hours never get too small to read a title in: then the page scrolls. A block too short for its title still
  says it when pointed at, and to a screen reader.
- **With the keyboard, the day's heading opens it;** blocks aren't tab stops, or crossing a full week would take dozens of presses.

## D68 — A week can be copied into another calendar, once, as a file (2026-12-28)

Asked for: a way out to Google Calendar or Outlook, since there was only a way in. Compared: a file, a link Bollingen reads by itself, and signing in to each
service. Chosen by the user: the file.

- **A button in the week saves an .ics file** in Downloads, with every block that isn't over, commitments typed by hand included. What came from an
  imported calendar stays out: it is already there.
- **A copy, and it says so.** Other calendars take a file as it is that day. Changes made here don't follow, and whether a second import updates or doubles
  events is up to them, so the app promises neither.
- **Titles can be left out,** as a work calendar is often shared: a block then only says its kind. The tick stays while you look at other weeks.
- **Nothing is stored about it,** and saving a week plans none of its days (D67). The same week saved again replaces the file.
- **No sign-in, no internet.** Google allows no app keys in open-source code, and Bollingen makes no request of its own. A link it would read by itself
  waits until someone needs one.

## Open questions for me

Each works as described until you say otherwise.

- **Q2.** When a session is interrupted (crash/sleep), I pause it and let you resume or end it.
  Alternative: end it automatically at the last heartbeat. Tell me if you prefer that.
- **Q4.** Distraction log: the hotkey only tallies (no note), to stay one keystroke. Notes go
  in the end-of-session log. A note prompt would cost a context switch.
- **Q5.** Should abandoned sessions count towards the score at all? I count their logged
  minutes, which you can set to 0. Excluding them outright is a one-line change.
- **Q7.** `S` on a deep block starts the session straight away, without location or rules.
  Alternative: open the start form pre-filled. One keystroke seemed closer to the method.
- **Q8.** Editing today's first revision after the day has begun is not counted as a re-plan.
  Only "Re-plan from now" is. Locking all past time from the first revision is possible.
- **Q9.** The calm state lifts when the day starts (04:00 by default), not at a separate
  "morning" hour. Say if you want a distinct wake-up time.
- **Q11.** Blocking stays on while a session is paused (a pause is not a break from the
  rules). Say if a pause should lift it.
- **Q12.** Blocked apps are closed (SIGTERM), not hidden. Hiding via `hyprctl` is possible
  but Hyprland-only, and hidden apps still notify.
- **Q15.** Should the mini window (and sessions) follow the light theme instead of always
  going deep water? I kept deep water as the session signature (D23); it is a CSS change.
- **Q16.** Repeats are weekly on chosen weekdays, for N weeks or with no end (D25). Every
  other week, or skipping a reading week in one go, would come next if you need them;
  deleting one copy covers a single skipped week today.
- **Q17.** One "Commitment" kind for lectures and TA work alike; the title tells them apart.
  Say if you want them separated (for example in the weekly review).
- **Q19.** When should the data folder get the app's name? It is designed, not built (D47,
  `docs/identifier-migration.md`). I would do it in a release of its own, soon after the next one.

Closed: Q1 (WebKitGTK comes with the package), Q3, Q6 and Q10 (defaults: session length and
reminder times are in Settings, the weekly target on the Scoreboard), Q13 (the helper runs on your machine), Q14 (GPL-3.0-or-later,
D26), Q18 (timetable import, D29).
