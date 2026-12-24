# Progress

What is true today. Why things are the way they are: [DECISIONS.md](DECISIONS.md). What changed
in each version: [CHANGELOG.md](CHANGELOG.md).

## Where things stand (2026-12-24)

| Part               | State                                                                                                                                                                                             |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Linux app          | v0.1.0 is public (as Cloister). `main` is well ahead of it, as Bollingen, not yet released                                                                                                        |
| macOS and Windows  | Built, installed and opened on GitHub's machines, and tested end to end on Windows (D53). Smart App Control refused the unsigned installer on a real PC: the Store is next (D54); no download yet |
| Quality plan       | Phases 1 to 7 of [the A+ plan](docs/review/a-plus-plan.md) done (D40 to D47), then a second grading (D48) and the evidence shown in the app (D49); 8 not chosen                                   |
| Research           | The first five ideas from [the evidence review](docs/research/README.md) built (D36 to D39)                                                                                                       |
| Your installed app | `bollingen 0.1.0.r308` (5a5e562), since 2026-12-24                                                                                                                                                |

## You need to do

1. **On GitHub, Settings → Advanced Security:** turn on Dependabot alerts and security updates.
   Without them a security fix waits up to a week, like any other update.
2. Optional, Settings → General → Releases: turn on immutable releases, so that re-running a
   tag's workflow can't replace files people have downloaded.

## Next

- **The next release.** Its provenance (D45) is the one part of the release job that no trial run
  could prove. `CLAUDE.md` has the steps.
- **The landing page** (`site/`, D51) is built, not online. After the next release: Settings → Pages →
  Source: GitHub Actions, then Actions → Site → Run workflow. `make site` shows it on this computer.
- **The data folder's old name** (`local.deepwork.app`): designed in
  [docs/identifier-migration.md](docs/identifier-migration.md), not built (Q19).
- **Windows through the Microsoft Store (D54):** the package builds, updates and keeps its data on GitHub's machine.
  The account and the name exist. Next: a message where WebView2 is missing, the Store page, a new version number (0.1.0 is already
  public, as Cloister), then the submission of a package built from `main`.
- **macOS:** waits for Apple's paid membership (D53, [docs/cross-platform-plan.md](docs/cross-platform-plan.md)).
- Ideas, not planned: a browser extension for a friendlier "blocked" page
  (`docs/blocking-research.md`, option 4); an import that merges, the first step towards sync.

Open questions are at the end of DECISIONS.md. The ones most worth a look: Q2 (interrupted
sessions pause rather than end), Q5 (do abandoned sessions count), Q7 (`S` starts a block's
session immediately), Q11 (blocking stays on while paused).

## Known limitations

- Global shortcuts don't fire on Wayland (Tauri uses X11 grabs): Settings shows how to bind
  the CLI actions on your desktop.
- The mini window's "show when the main window isn't in front" relies on focus events; it
  was tested headless (X11), not yet on a Hyprland session.
- Waybar shows the tray icon and tooltip but may not show the tray _label_. The remaining
  time is in the tooltip and as the first menu row in every case.
- Site blocking acts on new connections: an already-open tab can keep working for up to a
  minute (browser DNS cache, keep-alive connections).
- Reminders remember what they sent in memory: restarting after your shutdown time can
  repeat the shutdown reminder once.
- Tauri is held at 2.12: 2.13 needs a newer Rust than the one pinned in `rust-toolchain.toml` (D9).
- CI needs a Mac runner, and GitHub sometimes has none free: "Re-run failed jobs" (D46).
- Not tried: GNOME, KDE and Sway, and the NVIDIA workaround on such a card (D30).
