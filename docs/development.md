# Developing Bollingen

Bollingen is Tauri 2 (Rust) with a React and TypeScript front end, and SQLite through
`rusqlite`. Design decisions and open questions are in [DECISIONS.md](../DECISIONS.md), the
original plan in [PLAN.md](../PLAN.md). [docs/README.md](README.md) lists the rest.

## Build and test

```sh
make devroot   # once: WebKitGTK 4.1 + Xvfb into .devroot/ without root (DECISIONS.md D7)
make check     # prettier, eslint, tsc, rustfmt, clippy, cargo test, vitest, bindings drift
make build     # release binaries (the development identity, see below)
make e2e       # drives the real app headless (Xvfb, private D-Bus, WebDriver), about 1 min
make coverage  # line coverage, with a floor
make audit     # known flaws and licences of the dependencies (needs cargo-deny)
make dev       # hot-reloading app on your desktop
make screenshots
```

From a fresh clone: `npm ci && make devroot && make check`. Then `make e2e`.

### What you need

Node 24 and [rustup](https://rustup.rs), which installs the Rust version pinned in
`rust-toolchain.toml` by itself, and from your distribution:

- **Arch:** `base-devel git nodejs npm rustup bubblewrap gtk3 libsoup3`. `make devroot`
  fetches WebKitGTK 4.1 and Xvfb into the project if you don't have them. For the e2e tests
  also `webkitgtk-6.0` (for `WebKitWebDriver`), `python-dbus` and `python-gobject`.
- **Ubuntu 22.04+, Debian 12+:** `build-essential libssl-dev libxdo-dev libwebkit2gtk-4.1-dev
libayatana-appindicator3-dev librsvg2-dev`. For the e2e tests also `webkit2gtk-driver xvfb
dbus-daemon python3-dbus python3-gi`.
- **Fedora** (not tested by CI): `gcc openssl-devel libxdo-devel webkit2gtk4.1-devel
libappindicator-gtk3-devel librsvg2-devel`. For the e2e tests also `webkitgtk6.0
xorg-x11-server-Xvfb dbus-daemon python3-dbus python3-gobject`.

`make devroot` also installs `tauri-driver` into the project, unless one is on your `PATH`
(`TAURI_DRIVER` names another).

### Tests

- `make e2e` runs four groups of tests at once (`E2E_JOBS` changes that), each with its own
  screen, D-Bus and folders. Every test lives on the same Wednesday, 10:00 in Paris
  (`e2e/clock.mjs`), and fills its database through the core (`e2e/seed.mjs`).
- `make coverage` measures the core, the helper and `src/`, and fails below `coverage.json`.
- The Previews workflow (Actions → Previews → Run workflow) builds the Windows installer and the macOS
  disk image, tries them on GitHub's machines and keeps them with the run for 14 days (D53).
- CI runs `make check`'s parts on Linux, macOS and Windows, and the e2e tests, coverage and a
  fresh clone on Linux, for every pull request.

### Dependencies

- `make audit`, and CI, refuse a dependency with a known flaw or, for the Rust ones, a
  licence we can't ship or an unknown origin. Exceptions are in `deny.toml`, each with its
  reason.
- Dependabot proposes updates weekly. Actions in `.github/workflows` are pinned by commit, with
  the tag in a comment (`make check` insists): a tag can be moved, a commit can't.

## Build from source

```sh
npm ci
npx tauri build --no-bundle                # target/release/bollingen
cargo build --release -p bollingen-blockd   # target/release/bollingen-blockd (optional)
```

On Arch, `make package` builds a package of the current commit, which its version names
(`packaging/arch/bollingen-*.pkg.tar.zst`; `ALLOW_DIRTY=1` includes uncommitted changes); `make bundle` builds the .deb, .rpm and AppImage
the release job publishes.

## Layout

- `crates/core`: all domain logic (sessions, scoring, planner re-plans, week boundaries,
  rituals, blocking policy, export) as tested Rust with no UI dependency. Every write goes
  through one repository layer.
- `crates/blockd`, `crates/blockproto`: the site-blocking helper and its protocol.
- `src-tauri`: the shell (IPC commands, tray, shortcuts, notifications, blocking engine).
- `src`: React views. They call `src/lib/api.ts` only; types are generated from Rust.
- `e2e`: end-to-end tests against the release binary. Blocking runs in dry-run mode there.
  The real helper is exercised on a temporary hosts file, including a SIGKILL of the app.

## Development builds are a separate app

Builds from the repo run as "Bollingen (dev)" with their own data folder and single-instance
lock, and blocking in dry-run mode, so you can keep using the installed app while
developing. Only `make package` and `make bundle` build the real one. An existing database
is backed up before any migration.

## Environment variables

For tests and development only. The app reads them in `src-tauri/src/env.rs`, which also
writes this list.

<!-- prettier-ignore-start -->
<!-- Written by src-tauri/src/env.rs: edit VARS there, then run cargo test. -->
- `BOLLINGEN_DATA_DIR` (app): the folder for the database, backups and logs, instead of the
  platform's data folder.
- `BOLLINGEN_FAKE_NOW` (app): epoch ms the app's clock starts at; it still advances.
- `BOLLINGEN_FAKE_PLATFORM` (app): `macos`, `windows` or `windows-store`: the pages render as on
  that system (keys, Settings, Blocking); the shell still acts as Linux.
- `BOLLINGEN_BLOCKER` (app): `dry-run:<file>`: log blocking actions to the file instead of acting
  (the e2e default).
- `BOLLINGEN_BLOCKD_SOCKET` (app): the socket of a test `bollingen-blockd`, used even in a dry run.
- `BOLLINGEN_BLOCK_LEASE_SECS` (app): the lease the app asks that helper for, in seconds (default
  90).
- `BOLLINGEN_BLOCKD_UNIT_DIR` (app): a folder where a test pretends the helper's unit is installed,
  so a silent helper looks off (the Turn on button shows; turning it on is still refused outside the
  installed app).
- `BOLLINGEN_EXPORT_DIR` (app): where exports go, instead of Downloads.
- `BOLLINGEN_BINARY` (e2e): the binary the e2e tests run (default: the release build).
<!-- prettier-ignore-end -->

## Site blocking design

The research behind the helper (hosts file vs firewall vs proxy vs browser extension) is in
[blocking-research.md](blocking-research.md); installing the helper by hand is in
[packaging/README-blockd.md](../packaging/README-blockd.md).
