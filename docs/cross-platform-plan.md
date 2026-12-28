# Bollingen on macOS and Windows — implementation plan (agreed, 2026-12-13)

Written by a planning agent, attacked twice by a reviewing agent against the code and current
sources; the reviewer approved v2. Round-2 notes are folded in below ("Final adjustments").
Progress is in PROGRESS.md and DECISIONS.md (D32 onward). Since 2026-12-24 the Previews workflow builds, installs
and opens both packages, and runs ten end-to-end tests on Windows (D53): stage 3 without the release, and the build half of stage 6. Identifier chosen:
`io.github.arthur926564.bollingen`.

## Final adjustments (review round 2)

- **Windows preview not advertised** to the non-technical audience until signed or in the Store
  (same rule as macOS). README names both hurdles: the browser's "isn't commonly downloaded →
  Keep", then SmartScreen's "More info → Run anyway"; and says the preview won't run where Smart
  App Control is on (never tell users to turn it off).
- **Stage 2 split** into 2a shell (tray fix, platform configs + identifier, LocalAppData, Dock
  reopen, tray icon/click, log file, export fallback) and 2b UI (platform injected into each window, D35, not `AppInfo.platform`;
  `platform.ts`, Settings/Blocking copy, Releases link, tray-overflow line). Only 2a waits for the
  identifier.
- **Log file content rule:** errors and event names only, never intentions, notes, block titles
  or calendar contents (users will attach it to bug reports). Rotation: at 1 MB rename to `.1`.
  One small `log` helper replaces `eprintln!`.
- **`open_releases`:** spawn `open` / `explorer.exe` directly with the fixed URL, never via
  `cmd /c start`.
- **MSIX spike questions:** does a Store build see an earlier NSIS install's data, and does a
  Store update keep it? If not, signed NSIS beats the Store for an app whose value is its history.
  **Answered 2026-12-24 (D54):** an update keeps it, uninstalling deletes it. Nobody has an earlier install to carry over.
- **Alt+Shift (Q3) risks to test in the VM:** left Alt+Shift is Windows' default input-language
  switch; Word uses Alt+Shift+D. A Windows-made database carries its shortcuts to Linux via export.
- `.gitattributes` `* text=auto eol=lf` is safe today (no CRLF files in the index).

---

## Changes from v1

- Windows first; macOS public only once notarized (ad-hoc macOS = tester artifacts).
- Tray menu rebuild-on-shape-change fix is mandatory, all OSes, stage 2.
- CI rewritten: web bundle first, format/lint on Ubuntu only, cargo/npm called directly, `tauri.bundle.conf.json` not passed to new release jobs, Linux job's publish steps move to an aggregator.
- Linux-only Settings copy listed line by line and platform-gated.
- macOS mini-window focus stealing stated as a known limitation + manual check.
- Windows signing: Store/MSIX spike + Azure Artifact Signing via a Swiss sole proprietorship replace Certum; Scoop and Homebrew tap dropped.
- Small additions: log file (macOS/Windows only), export fallback, minimum macOS 13.3, "Releases page" link, Windows tray-overflow hint, no-Mac CSR recipe, macOS modifier rules; identifier conditional on the domain.

## Responses to review 1

1. Tray clicks lost on Windows — accepted, verified: tray-icon-0.25.1 windows/mod.rs:208-215 (`set_menu` detaches old subclass, attaches new); muda-0.20.0 windows/mod.rs:41 `static COUNTER: Counter = Counter::new_with_start(1000);`; :1051-1057 WM_COMMAND → `menu.find_by_id(id)` on attached menu; `show_tray_menu` calls TrackPopupMenu without TPM_RETURNCMD (:555). Fix in stage 2: rebuild only on shape change (none/running/paused × mini shown/hidden), otherwise `set_text` on kept handles. Applies on Linux too (own commit; identical output; e2e m2 tray_watcher checks label and menu). Alternative: `cfg(not(target_os = "linux"))`.
2. ci.yml red everywhere — accepted, all four verified (`.gitignore` has `dist/`; tauri-codegen context.rs:187-189; no `.gitattributes`, Prettier LF; with-devroot.sh:11-13; release.yml `--config src-tauri/tauri.bundle.conf.json` merged after platform file). CI runs `npm ci && npm run build:web` first + Ubuntu apt list; prettier/eslint/tsc/rustfmt/bindings diff Ubuntu-only; clippy + cargo test on all three; add `.gitattributes` `* text=auto eol=lf`; `make check` stays the Linux gate; macOS/Windows jobs don't pass the bundle config; Linux job build steps byte-identical, checksum/draft steps move to the aggregator. Dead code: keep cfg-gated helpers in their own modules; optional local `--target x86_64-pc-windows-gnu` (needs `pacman -S mingw-w64-gcc`, `rustup target add`).
3. Linux-only copy — accepted, verified: SettingsView.tsx:152-153, :214-215, :224, :271 gated on `appInfo.platform` in stage 2.
4. accept_first_mouse not non-activating — accepted: tao macos/window.rs:71-78, no NSPanel. On macOS a click on the mini probably activates Bollingen; main window may take focus and `mini::sync` hides the mini (untested). Windows differs: tao adds WS_EX_NOACTIVATE for non-focusable windows (windows/window_state.rs:294). Stated in matrix + checklist; later fix: NSPanel swap (tauri-nspanel approach).

Suggestions: Windows first — adopt. MSIX/Store instead of Certum — adapt (spike in stage 7 next to the sole-proprietorship Artifact Signing route; Certum dropped). Drop Scoop/Homebrew — adopt (winget after signing). Logging — adapt (`<data>/bollingen.log`, 1 MB cap, macOS/Windows only; Linux keeps stderr). Tray overflow — adapt (Settings line + README on Windows; no extra notification, README promises three). CSR without a Mac — adopt (openssl genrsa/req; .cer → `openssl x509 -inform DER` → `openssl pkcs12 -export` = .p12; common practice, not checked against Apple's docs). Q3 macOS — adopt (never Option-only/Option+Shift, reportedly rejected on macOS 15, unverified; keep Control+Option, document VoiceOver clash). Identifier — adopt (`app.bollingen` only if bollingen.app registered before stage 2, else `io.github.arthur926564.bollingen`; permanent). Export fallback — adopt, macOS/Windows only (`PermissionDenied` → `<data>/exports`). Minimum macOS — adopt 13.3 (Safari 16.4; Monterey excluded). Check-for-updates — adapt (Settings link to Releases via a fixed-URL command, `open`/`explorer.exe`, macOS/Windows only, no plugin). Artifact Signing Switzerland — rechecked: quickstart names Switzerland for organisations, code-signing-options page lists only US/CA/EU/UK — conflict, unverified for a Swiss sole proprietorship.

## Recommendation

1. Ship the method without blocking; Windows first as unsigned NSIS preview (VM-testable); macOS public only once notarized.
2. New identifier only in `tauri.macos.conf.json` / `tauri.windows.conf.json`; Linux identity unchanged.
3. `cfg(target_os = "linux")` around Linux-only code as-is; 3-OS CI; tray-menu rebuild fixed everywhere.
4. Apple $99/yr before announcing macOS; Windows signing: spike Store MSIX (free) and Artifact Signing via sole proprietorship ($9.99/month).
5. Later: start at login, then app blocking; no hosts helpers; browser extension for cross-platform site blocking.

## Platform matrix (first release)

| Feature               | Linux              | macOS                                                                                | Windows                                             |
| --------------------- | ------------------ | ------------------------------------------------------------------------------------ | --------------------------------------------------- |
| Method screens        | yes                | yes                                                                                  | yes                                                 |
| Tray                  | label/tooltip/menu | menu-bar title, template icon                                                        | tooltip+menu, left-click opens; may sit in overflow |
| Mini window           | as today           | on top, all Spaces, not over full-screen; **a click activates the app** (limitation) | on top, WS_EX_NOACTIVATE                            |
| Global shortcuts      | X11                | Carbon, no prompt                                                                    | RegisterHotKey                                      |
| CLI / single instance | D-Bus              | Unix socket                                                                          | mutex + WM_COPYDATA                                 |
| Notifications         | yes                | release gate (R1)                                                                    | yes from NSIS install (AUMID)                       |
| Start at login        | XDG                | stage 5                                                                              | stage 5                                             |
| .ics/JSON import      | yes                | yes (wry open panel)                                                                 | yes                                                 |
| Export                | Downloads          | Downloads → data-folder fallback                                                     | same                                                |
| Site / app blocking   | yes / yes          | "Linux only" / stage 8                                                               | "Linux only" / stage 8                              |

## Blocking decision

First release: none, Blocking page "Linux only for now", list stays editable. Stage 8: app blocking (macOS SIGTERM via `proc_listallpids`; Windows `TerminateProcess` (Q6) since WM_CLOSE sends tray apps to the tray; core normalises `.exe` and `\`). Hosts helpers not planned (macOS SMAppService daemon + notarized + Login Items approval, unverified; Windows service + admin installer).

## Code changes

Compile status by reading (no cross-compile): Windows fails today in `crates/blockd` (`std::os::unix`), `blocker.rs` (UnixStream, `libc::kill`/`getuid`), `commands.rs:511`. macOS compiles but shows helper text, claims "Apps are blocked either way", writes an XDG autostart file into `~/Library/Application Support`.

- `crates/blockd`: `#![cfg(target_os = "linux")]` lib + tests; stub main elsewhere.
- `src-tauri/Cargo.toml`: `zbus` Linux-only, `libc` `cfg(unix)`; `windows-registry` in stage 5.
- `blocker.rs`: move-only into `blocker/linux.rs`; off Linux the Engine uses `Unsupported` sites + no-op stopper; dev keeps `DryRun`.
- Core: `Helper::Unsupported`; bindings.
- `commands.rs`: `helper_enable` refuses off Linux; export fallback (macOS/Windows); `open_releases` fixed URL (macOS/Windows).
- `desktop.rs`: SNI and NVIDIA checks Linux-only; `tray_visible` true elsewhere.
- `lib.rs`: `RunEvent::Reopen` → `show_window` (macOS); default macOS menu (app.rs:2409) gives Edit/Cmd+Q/Cmd+W; log file (macOS/Windows).
- `tray.rs`: rebuild on shape change only + `set_text` (all OSes); macOS template icon; Windows `show_menu_on_left_click(false)` + click opens.
- `mini.rs`: `accept_first_mouse(true)`; later NSPanel.
- `state.rs`: Windows `app_local_data_dir()`.
- `autostart.rs` (stage 5): macOS `~/Library/LaunchAgents/<id>.plist` with `--background`, refuse `/AppTranslocation/` or `/Volumes/` paths (pure, testable on Linux); Windows HKCU Run.
- Frontend: `src/lib/platform.ts` (Vitest) ⌘/⌥ vs Ctrl/Alt for KeyboardHelp, StartForm, ShutdownView, ReviewView, App.tsx, BlockingView; `helperSentence("unsupported")`; hide InstallHelp/TurnOnHelper off Linux; SettingsView gate 152-153, 214-215, 224, 271; Windows tray line and Releases link; API only via `api.ts`.
- Config: `tauri.macos.conf.json` identifier, `targets ["app","dmg"]`, `minimumSystemVersion "13.3"`; `tauri.windows.conf.json` identifier, `targets ["nsis"]` (per-user NSIS default). New Windows databases get shortcuts written at creation as in D30 (Q3).

## Identity and data

`local.deepwork.app` stays on Linux (on macOS the CLI warns `.app` "conflicts with the application bundle extension"); platform files merge only for their target. New id: `app.bollingen` if the domain is owned, else `io.github.arthur926564.bollingen`; decide before stage 2 (data folder, AUMID, TCC). Data: macOS `~/Library/Application Support/<id>/deepwork.db`, Windows `%LOCALAPPDATA%\<id>\deepwork.db`; under MSIX (stage 7) AppData is redirected per package and deleted on uninstall — README must say export first. Dev identity: platform file merged first, then `--config` (reviewer verified tauri-cli helpers/config.rs); CI `plutil` check. Cross-platform JSON export works (caveats: app names per OS, shortcuts as written, GNOME DB keeps `miniWindow: false`).

## Build, sign, distribute

- `ci.yml`: Ubuntu apt libs, npm ci, build:web, prettier, eslint, tsc, rustfmt, clippy, tests, bindings diff; macOS/Windows npm ci, build:web, clippy, cargo test, npm test. Free runners for public repos.
- Release: Linux build steps unchanged; Windows job (`windows-latest`, NSIS); macOS job (`macos-latest`, `--target universal-apple-darwin`); aggregator writes SHA256SUMS and the single draft.
- macOS: $99/yr, individuals OK, legal name as seller (verified). Secrets APPLE_CERTIFICATE, _PASSWORD, APPLE_SIGNING_IDENTITY, APPLE_ID, APPLE_PASSWORD, APPLE_TEAM_ID. Ad-hoc: since macOS 15 System Settings → Privacy & Security → Open Anyway per downloaded update → tester-only.
- Windows: unsigned = More info → Run anyway; Smart App Control blocks unsigned; EV no SmartScreen bypass (verified). Artifact Signing $9.99/month Basic; individuals US/CA only; organisations: quickstart names Switzerland, other page doesn't. Store + MSIX: free registration, free Microsoft re-signing, no SmartScreen; Tauri 2.12 has no MSIX target → `makeappx`; start at login → `windows.startupTask`. SignPath free but needs reputation, publisher "SignPath Foundation".
- Channels: winget after signing (unsigned acceptance unverified); Scoop/Homebrew dropped.
- Updates: no updater ("no network requests"); Releases link.

## Testing

CI as above; release smoke launch (BOLLINGEN_DATA_DIR, alive after 15 s, `deepwork.db` exists, macOS `screencapture`) + `plutil` identity check. WebDriver: Windows and Linux, not macOS; on Windows ten tests run through Edge's own driver (D53). By hand: Windows 11 VM on Arch; macOS friend's Mac or Scaleway (M1 ~€0.11/h, ≈€3/day approximate). Checklist: install from draft (SmartScreen/Gatekeeper), tray clicks with menu open >2 s, mini clicks (activation? mini hides?), Spaces/full screen, three notifications, Cmd+Q/Cmd+W/Dock reopen, copy/paste, .ics import, export + fallback, shortcuts on Swiss and Polish layouts, tray overflow, start at login (stage 5), and on a Mac the icon in the Dock (missing from the picture GitHub's machine took, though macOS counts the app as an ordinary one).

## Stages (each a PR of small commits, each passing `make check`)

1. Portable workspace + CI (M): `.gitattributes`; blockd cfg; target deps; move-only `blocker/linux.rs`; `Helper::Unsupported` + Engine fallback; helper/autostart gating; `ci.yml`. Linux code paths unchanged.
2. Platform shell (M): tray rebuild fix (own commit); platform confs; `window.__BOLLINGEN_PLATFORM__` (D35); `platform.ts` + labels; Settings/Blocking copy; Dock reopen; tray icon/click; LocalAppData; log file; export fallback; Releases link.
3. Windows release (M): Windows job + aggregator; ships **v0.2.0 with an unsigned Windows preview** after the VM checklist.
4. Docs (S): README per-OS install with SmartScreen steps + tray overflow; repo description "A notebook for deep work: time blocks, honest session logs, scoreboard, shutdown ritual. Windows, macOS, Linux."; topics `windows`, `macos`; one Windows screenshot.
5. Start at login on macOS/Windows (S–M).
6. macOS release (M): macOS job; ad-hoc tester artifact; notarization steps conditional on secrets; public macOS after Apple enrolment + cloud-Mac checklist.
7. Windows signing spike (M): Store MSIX or Artifact Signing via sole proprietorship (Q2); then winget.
8. App blocking macOS/Windows (M–L), real-process tests per OS.
9. Later: Windows WebDriver e2e (M); NSPanel mini (S–M); mini over full-screen (S); browser-extension site blocking (L).

## Owner actions and costs

| Action                                                                 | When                  | Cost                              |
| ---------------------------------------------------------------------- | --------------------- | --------------------------------- |
| Decide identifier (register a domain or io.github)                     | before stage 2        | domain fee if bought (unverified) |
| Review, merge, tag, check drafts, publish                              | every stage           | none                              |
| Windows 11 VM; cloud/borrowed Mac                                      | stages 3 and 6        | free; ≈€3/day                     |
| Apple enrolment, Developer ID cert via openssl CSR, 6 secrets          | before stage 6 public | US$99/yr                          |
| Q2: Store account (free) and/or sole proprietorship + Artifact Signing | stage 7               | free / $9.99/month                |
| Optional: mingw-w64-gcc + rustup target for local Windows clippy       | any                   | free                              |
| Repo description and topics                                            | stage 4               | free                              |

## Risks and open questions

- Q1 Apple membership before announcing macOS.
- Q2 Windows signing: Store spike first (free, no SmartScreen; costs: data deleted on uninstall, Store review); sole-proprietorship Artifact Signing only if the Store fails.
- Q3 Shortcuts: Windows AltGr = Ctrl+Alt (Polish ś): Alt+Shift+S/D/O for new Windows DBs (D63; still to try on a real computer); macOS keep Control+Option, never Option-only.
- Q4 Windows LocalAppData — recommended.
- Q5 Updater — no; Releases link.
- Q6 Windows app blocking — hard kill, with unsaved-work wording.
- Q7 Tray fix on Linux too — recommended (identical output, e2e checks); alternative cfg(not(linux)).
- R1 macOS notifications unverified (notify-rust / mac-notification-sys) — gates public macOS.
- R2 macOS mini activates Bollingen and may hide itself — accepted for first release; NSPanel later.
- R3 WebView2 look (scrollbars, time inputs) — visual pass.
- R4 Tauri stays 2.12.

## Sources

As v1, plus: tray-icon-0.25.1 windows/mod.rs:208-227,551-566; muda-0.20.0 windows/mod.rs:41,1051-1069; tao-0.37.3 macos/window.rs:71-78, windows/window_state.rs:294; tauri-codegen-2.7.6 context.rs:187-189; SettingsView.tsx:152,214,224,271; .gitignore; .prettierrc.json; scripts/with-devroot.sh:11-13.
