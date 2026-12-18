# Phase 3 plan: architecture and contracts

Working plan for phase 3 of `a-plus-plan.md` (items 3.1–3.10), written against `main` at
`396078e` (phases 1 and 2 merged). Branch: `quality/3-architecture`. The decision record at the
end is D42.

Where this plan differs from the table in `a-plus-plan.md`, it says why. The main difference
is 3.1: the owner chose option C for Q2 (generate the contract from the Rust command
signatures), while the table still described a hand-written `macro_rules!` table.

**Reviewed 2026-12-18** by a reviewer agent, verdict "ready with changes". This version folds
in its ten findings:

- 3.1 generates argument structs for ts-rs; `dependencies()` doesn't import the type itself.
- 3.2 enforces writes with types instead of scanning the source.
- 3.3 keeps the "what to prepare" logic in core.
- 3.9 fills in `AppState::open` and in import, not in `Db::open`.
- 3.4 uses a tagged enum.
- 3.5 skips tests.
- 3.6 keeps the backup name format.
- 3.7 adds `blocker/procs.rs`.
- 3.8 and 3.10 have corrected references and counts.

## Order

Each step leaves `make check` green and is committed by layer (core, shell, UI, tests, docs).

| Step | Item | Why here                                                                              |
| ---- | ---- | ------------------------------------------------------------------------------------- |
| 1    | 3.7  | Pure move of `commands.rs` into modules: every later diff touches small files.        |
| 2    | 3.2  | Typed writes and topics: 3.1 exports `Topic`; 3.3 and 3.9 write through the new path. |
| 3    | 3.1  | The generated contract, parsed from the command modules step 1 made.                  |
| 4    | 3.3  | Reads are reads: `prepare` in core, called by three commands.                         |
| 5    | 3.9  | Settings defaults stored: core, `AppState::open` and import.                          |
| 6    | 3.4  | Rules into core: changes bindings (`ReviewData`, `FocusContext`, `ReviewInput`).      |
| 7    | 3.5  | Soft-delete scanner: after 3.3 and 3.4 add or move queries.                           |
| 8    | 3.6  | Platform I/O out of core: moves the `/proc` reading; `Db::open` takes the time.       |
| 9    | 3.8  | Pedantic clippy on core: last, so it covers all the code the steps above add.         |
| 10   | 3.10 | Environment variables listed once: last shell change.                                 |

Then: D42, CHANGELOG, PROGRESS, `make check`, full `make e2e`, a grader agent, a PR.

## 3.7 Split `commands.rs` (817 non-test lines)

**Today.** One file holds 55 commands, `CommandError`, `touched`, the export helpers
(`stamp`, `export_dirs`, `first_permitted`, `private`, `io_err`), `Enabling` with its static,
the autostart helpers and `open_releases`. `use` lines sit mid-file (lines 167, 227, 274,
363, 476, 586).

**Change.**

- `src-tauri/src/commands/mod.rs`: `CommandError`, `CommandResult`, and `pub use` of each
  module.
- Six modules, 55 commands (16/14/7/6/3/9), by name prefix:
  - `session`: `session_*`, `distraction_record`, `focus_context`, `scoreboard_load`,
    `goal_*` and `target_set`.
  - `plan`: `plan_*`, `calendar_*` and `recurring_*`.
  - `review`: `review_*` and `shutdown_*`.
  - `blocking`: `blocking_status`, `helper_enable` and `blocklist_*`.
  - `data`: export and import.
  - `system`: `app_info`, the settings commands, `mini_*`, `show_main`, `autostart_*` and
    `open_releases`.
- The export file helpers move to `src-tauri/src/export.rs`, and `open_releases`' program
  lookup to `src-tauri/src/releases.rs`.
- **Shell statics into `AppState`:** `ENABLING`, `SENT` (ticker) and `mini::STATE` become
  fields.
  - Window events can fire before `app.manage(state)` (the config's windows exist before
    setup: `WindowEvent::Focused` → `mini::set_main_focused`), so those paths use
    `app.try_state` and do nothing until the state exists.
  - Two stay global, each with a comment saying why:
    - `log::FILE`: the panic hook uses it, possibly before `AppState` exists.
    - `state::OFFSET`: the fake clock behind `now_ms()`, which runs in contexts without
      `AppState`.
- Every `use` at the top of its file.

**Proof.** A shell test fails when a file in `src-tauri/src` has more than 400 lines before
its `#[cfg(test)]`. 3.6 puts the `/proc` reading in a new linux-only `blocker/procs.rs`,
because `blocker/linux.rs` (343 lines) would pass 400.

## 3.2 Writes and topics, enforced by types

**Today.**

- Commands write with `&mut state.db()`, then call `touched(&app, "topic")` (a string)
  when they remember to. Some write without that pattern:
  - `data_import_json`: `let mut db = state.db()` (`commands.rs:698`);
  - `actions.rs:54,66`;
  - the ticker (`ticker.rs:71`);
  - `state.rs:48`.
- `settings_update` and `review_save` emit directly.
- `tray.rs` and `actions.rs` emit the requests `"focus-end"` and `"focus-start"` on the same
  `changed` event as data topics.
- `mini_toggle` emits `"mini"`, which no page listens to.
- Import lists every topic by hand.

**Change: the only `&mut Db` in the shell comes with topics.**

- `AppState::db()` returns a guard that derefs to `&Db` only.
- `AppState::write(&app, &[Topic], |db: &mut Db| -> Result<T>) -> Result<T>` locks, runs
  the closure, and on success emits the topics once, then refreshes the tray and the mini
  window once. Every write in commands, `actions.rs` and import goes through it. Import
  uses `Topic::ALL`.
- `AppState::upkeep(|db: &mut Db| …)`: the ticker's quiet path. The heartbeat emits only
  what the tick decides (`Sessions` on interruption or target reached), and keeps
  `tray::refresh_with`, so D41's reads per tick don't grow. `state.rs`' first-run setup uses
  the same path, before any window listens.
- Data topics, in the shell (`events.rs`, ts-rs):
  - `enum Topic { Sessions, Settings, Scoreboard, Plan, Shutdown, Review, Blocking }`,
    camelCase, with `Topic::ALL`;
  - `events::changed(&app, &[Topic])` is the one emitter.
- UI requests: `enum Request { FocusStart, FocusEnd }`, on their own event, `request`.
  `"mini"` is removed.
- **UI:**
  - `api.onChanged((t: Topic) => …)` and `api.onRequest(...)`.
  - `useChanged(Topic[])`.
  - `App.tsx` listens for requests with `onRequest`.
  - `ChangeTopic` is deleted.

**Proof.**

- The compiler: no `&mut Db` outside `write` and `upkeep`.
- A shell test checks `Topic::ALL` matches the enum's variants.
- Missing a topic is still possible (a write with the wrong topics). The e2e refresh checks
  in m2–m7 cover the screens. The table of declared topics is reviewable in one grep of
  `state.write(`.

## 3.1 Typed IPC contract, generated from the Rust signatures (Q2, option C)

**Today.**

- `api.ts` calls `invoke<T>("name", { args })` 55 times. Names, argument names and result
  types are all hand-written: a renamed Rust argument fails only at run time.
- `AppInfo`, `Autostart` and `SavedSettings` are hand-written in `api.ts`. `Imported` and
  `CommandError` have no TS type.
- Error kinds are strings spread across `core::Error::kind()` and `helper_enable`. Disk
  failures are reported as `invalid` (`io_err`).
- The shell has no `ts-rs` dependency.

**Design: the `#[tauri::command]` functions are the only source.**

- `src-tauri/build.rs` parses `src/commands/*.rs` with `syn`, using the `full` and `visit`
  features. `syn` 2.0.119, `quote` and `heck` are already built for the host through
  Tauri's macros: no new compile cost.
- **Which functions.** It takes each `pub fn` or `pub async fn` with `#[tauri::command]` or
  `#[tauri::command(async)]`. It refuses, with a build error naming the function:
  - generic or cfg-gated commands;
  - commands that aren't `pub`;
  - a `rename_all` it doesn't know.
- **Per module, `$OUT_DIR/contract_<module>.rs`**, `include!`d at the end of that module so
  the module's own `use` lines resolve the copied type tokens. For each command:

  ```rust
  #[cfg(test)]
  #[derive(TS)]
  #[ts(rename_all = "camelCase")]
  struct PlanLoadArgs {
      #[ts(optional = nullable)]
      date: Option<String>,
      #[ts(optional = nullable)]
      revision: Option<i64>,
  }

  #[cfg(test)]
  #[derive(TS)]
  struct PlanLoad {
      args: PlanLoadArgs,
      result: DayPlan,
  }
  ```

  - `State`, `AppHandle` and `Window` arguments are skipped.
  - `CommandResult<T>` and `Result<T, _>` unwrap to `T`.
  - No return type, or `()`, becomes `()`, which ts-rs renders as `null`.
  - ts-rs then writes the imports, applies `TS_RS_LARGE_INT=number` (the tests run with
    `.cargo/config.toml`'s env), and marks `Option` arguments optional.
  - Everything is `#[cfg(test)]`: only the binding export uses it, so `-D warnings` sees
    no dead code.

- **One `$OUT_DIR/handlers.rs`:** `macro_rules! handlers` expanding to
  `tauri::generate_handler![crate::commands::session::session_current, ...]`, brought in
  with `pub(crate) use handlers;`. `lib.rs` calls `handlers!()` in place of the hand-written
  list. Tauri's `generate_handler!` takes any path (tauri-macros 2.7.6, `handler.rs:46-57`).
- **A `#[cfg(test)] #[derive(TS)] #[ts(export)] struct Commands`** with one field per
  command (`plan_load: PlanLoad`), exported to `src/bindings/Commands.ts` by `cargo test`,
  like the other bindings. `make check` fails when it differs from the committed file.
- **`src/lib/ipc.ts`:**
  `call<K extends keyof Commands>(cmd: K, args: Commands[K]["args"]): Promise<Commands[K]["result"]>`,
  the only `invoke` in the app. `api.ts` keeps its methods (the views don't change), each
  now one `call(...)`.
- **New ts-rs derives in the shell** (`ts-rs` added to `src-tauri`):
  - `AppInfo`, `Autostart`, `SavedSettings`, `Imported`, `CommandError`.
  - `desktop::{Desktop, Session, Name}`. `desktop::Session` is renamed
    `#[ts(rename = "DesktopSession")]` so it doesn't overwrite core's `Session.ts`.
- **`SettingsPatch`:** a newtype over `serde_json::Map`, with a hand-written `impl TS`.
  - Its name is `Partial<Settings>`.
  - Its `visit_dependencies` visits `Settings`, so the import is written.
  - (`#[ts(type = …)]` is for fields only, and adds no import.)
- **`ErrorKind`** (ts-rs) replaces the strings: `Storage, Invalid, Conflict, NotFound, Io,
Auth, Failed, Start, Busy, Internal`.
  - `core::Error` gains `Io`.
  - The shell's disk failures map to it.
  - `errorKind()` returns `ErrorKind | undefined`.

**Proof.**

- `tsc`:
  - a command missing from `Commands`, or a wrong argument name or type in `api.ts`, fails
    the check;
  - a fixture under `src/lib/__type-tests__/` calls a command with an old argument name
    under `// @ts-expect-error`, so `tsc` fails if that line stops being an error.
- `grep -c invoke src/lib/api.ts` is 0.
- The handler list and the contract come from one parse. A test comparing them would be
  tautological, so there is none. The guards are the build script's refusals and `tsc`.

**Risks.**

- **Argument casing.** Tauri camelCases by default (confirmed in tauri 2.12.7). A missing
  `Option` key arrives as `None` (`ipc/command.rs:146-157`), which matches
  `optional = nullable`.
- **Build script scope.** `rerun-if-changed=src/commands`. The script reads, never writes,
  outside `$OUT_DIR`.

## 3.3 Reads are reads

**Today.**

- `planner::load(&Db)` creates a day from your weekly rules when it is first opened
  (`recurring::fill`, `planner/mod.rs:225-229`, a savepoint inside a read).
- `review::load` loads next week's seven days through it (`review.rs:249`).
- `shutdown::state` loads tomorrow through it, and seeds the default checklist the first
  time (`shutdown.rs:78-93`).
- Inside core, `add_block` and `remove_block` (`planner/mod.rs:379,412`) also load first.
- Nobody reports that something was written, so no `plan` topic is emitted.

**Change: what to prepare stays in core.**

- Core:
  - `planner::fill_day(conn: &Connection, day, c: &Clock, now) -> Result<bool>`: the fill,
    with no transaction of its own, so it can run inside any.
  - `planner::prepare(db: &mut Db, date: Option<&str>, now, tz) -> Result<bool>`: one
    transaction; the day `load` would show.
  - `review::prepare(db, now, tz)`: next week's 7 days.
  - `shutdown::prepare(db, now, tz)`: tomorrow, and the default checklist once (the
    "ever" count moves here).
  - Each returns whether it wrote. "Today", next week and tomorrow are worked out in core
    from the settings, as `load` does now.
- `planner::load(&Db)`, `review::load(&Db)` and `shutdown::state(&Db)` never write.
  - The two that took `&mut Db` now take `&Db`.
  - `shutdown::state` loses its read transaction. That is harmless: the database is behind
    one mutex.
- `add_block` and `remove_block` call `fill_day` inside their own transaction before
  loading.
- **Commands.** Each prepares and reads with the same `now`. `prepare` runs through
  `state.write(&app, &[Topic::Plan], ...)`, emitting only when it returns true; then the
  command reads.
  - The second read writes nothing, so a page refetching on `plan` costs one more read.
- **Core tests that relied on `load` filling** call `prepare` first:
  - the `plan()` helpers in `recurring/tests.rs:57` and `calendar/tests.rs:52`;
  - `transfer.rs:262,276`;
  - `load_tests.rs:179`.

**Proof.** A core test opens the connection with `PRAGMA query_only=ON` (writes fail with
`SQLITE_READONLY`) and runs `planner::load` (today, a future day with rules, a past day),
`review::load` and `shutdown::state` on a database none of them has prepared. Each must
succeed.

**Behaviour to keep.**

- A future day with rules shows its blocks when opened (e2e m4, m10).
- Opening the review plans next week (m5).

## 3.9 Settings defaults stored

**Today.**

- Settings store only rows that differ: `write_changes` compares with `load()`, the
  effective settings (`settings.rs:302`).
- So values equal to the defaults are never stored, and a default changed in code would
  change every existing install. D30 worked around this once, for `mini_window`
  (`state.rs:41-48`).
- A row `load` leaves out (2.4) is never replaced when you save the default value, and is
  logged at every start.

**Change.**

- `settings::fill_missing(conn, defaults: &Settings, now) -> Result<usize>`: inserts a row
  for each known key with no stored row. It runs on every start, so a key added by a later
  version gets that version's default once, then stays.
- **Called in `AppState::open`**, in one transaction, not in `Db::open`. That keeps `db.rs`
  free of settings and needs no `now` there yet.
  - A fresh database gets `Settings { mini_window: <desktop default>, ..default }`. This
    replaces D30's special case and its follow-up save; m12 covers it.
  - An existing database gets `Settings::default()`. Keys it has are untouched, so nothing
    visible changes.
- **Called in `transfer::import_json`**, inside the import transaction (an older export
  lacks newer keys). The two round-trip tests' fixture calls `fill_missing` too, so
  export → import → export stays identical:
  - `export_wipe_import_export_is_identical`, `transfer.rs:358`;
  - `backup_is_a_complete_database`, `transfer.rs:531`.
- **`write_changes` compares with the stored rows**, not the effective settings. Saving a
  value replaces a row `load` left out, and the startup log stops repeating it.
- `Db::open_in_memory` is unchanged, so the core tests that count settings rows keep their
  counts.

**Proof.**

- Fill a database with defaults A, then start with defaults B: the values are still A.
- An existing database gets every key, each equal to what it showed before.
- A left-out row is replaced by saving the default value.

## 3.4 Rules in one place

**Today, in TypeScript:**

- `plannedVsLogged` (`src/lib/review.ts:38`): the planned-against-logged totals, and which
  days count.
- `contextLines` (`src/lib/focus.ts:19`): which lines show above the start form, in what
  order, capped at 3. It depends on `planSentence` returning null for parts that are only
  whitespace.
- `changeFields` (`src/lib/review.ts:91`) and `ReviewView.tsx:47-49`: the review keeps
  either free text or an if-then plan, never both, and the view works out which one a
  stored review is.

**Change.**

- `ReviewData` gains `planned: PlannedVsLogged` (rows, totals, `ahead`, `anyPlan`), computed
  in `review::load`.
- `FocusContext` gains `lines: Vec<ContextKey>` (`PickUp, Plan, Lengths, WelcomeBack`),
  ordered and capped at 3 in core. Core applies the same trim rule as `planSentence`: a
  plan whose parts are both blank isn't a line. TS keeps only the wording.
- **The review's change becomes a tagged enum**, so "never both" is a type:
  `change: { kind: "freeText", text } | { kind: "plan", planIf, planThen }`.
  - `ReviewInput` takes it; `review::save` stores the right columns.
  - `ReviewData` returns the stored review's mode, worked out in core.
  - `changeFields` and the view's guess go.
  - No migration: the columns stay as they are.
- **The rules both languages need at run time stay in both:**
  - `timer_minutes`/`timerMinutes`, `same_work`/`sameWork`, and the clock format
    (`tray.rs` `clock`, `formatClock`).
  - The tray's `clock` moves to core (`sessions::clock::format`).
  - `testdata/vectors.json` holds cases for all three, read by a core test and by a Vitest
    test.

**Proof.**

- The vectors file, with both tests.
- A one-off search for other duplicated rules (functions in `src/lib` that decide rather
  than format), recorded in the commit message.

## 3.5 Soft delete checked

**Today.** `repo::find` adds `deleted_at IS NULL` itself. Raw SQL in production code adds it
by hand, and today only `shutdown.rs:79` reads without it, on purpose: it counts every
checklist item ever made.

**Change.** A core test parses the core sources with `syn` (dev dependency) and visits
every string literal containing `SELECT`, `UPDATE` or `DELETE`.

- **Skipped:**
  - `#[cfg(test)]` items, and the files `tests.rs` and `load_tests.rs`;
  - `format!` strings, whose table names are `{}`.
- **The rule.** For each table named after `FROM`, `JOIN` or `UPDATE` that has a
  `deleted_at` column (read from a migrated in-memory database), the statement must filter
  `deleted_at IS NULL` for that table or its alias (`r.`, `b.`, `f.` in
  `planner/mod.rs:500-507`, which passes).
- `LitStr::value()` joins the `\` line continuations (`repo/mod.rs:178`).
- **An allow-list**, by file and function, each with its reason:
  - `db.rs` migrations and backfills;
  - `repo/bulk.rs`: the export takes every row;
  - `repo/mod.rs`: the filter itself;
  - `shutdown::prepare`: the "ever" count, after 3.3.

**Proof.** The test, run once against a statement with the filter removed: it fails.

## 3.6 Platform I/O out of core

**Today.**

- `blocking::procs::list` and `own_uid` read `/proc` (`procs.rs:73-130`).
- `db.rs` reads the clock for backup names (`SystemTime::now`, `db.rs:123`).
- `db.rs` lists the backup folder to prune it (`read_dir`, `db.rs:77`).

**Change.**

- `list`, `own_uid` and their non-dumpable test move to a new linux-only
  `src-tauri/src/blocker/procs.rs`, keeping `linux.rs` under 400 lines.
  - Core keeps `Proc`, `select`, `matches` and the protected lists.
  - The non-Linux empty `list` moves to the shell. `make cross` checks it.
- **`Db::open(path, now)`.** The backup name keeps today's format: seconds
  (`now / 1000`), zero-padded as now. `prune_backups` relies on names sorting by time, and
  mixing millisecond names with the existing second names in the user's `backups/` folder
  could prune the wrong files. A test makes backups under both versions' names and checks
  the order.
- **Lint.** A new `crates/core/clippy.toml` with `disallowed-methods` (picked up for that
  member only):
  - `std::time::SystemTime::now`, `std::time::Instant::now`;
  - `chrono::Utc::now`, `chrono::Local::now`;
  - `std::fs::read_dir`, `std::env::var`.
  - The chrono paths are checked with a deliberate violation once.
- **Exceptions**, under `#[expect(clippy::disallowed_methods, reason = …)]`:
  - `prune_backups`: the database's own backup files;
  - the two test helpers that list backups (`db.rs:179,387`), since `make check` lints
    `--all-targets`.
- The lint covers the clock, the environment and directory listing. Core still writes files
  (export, backups), on purpose: they are its data.

**Proof.** `cargo clippy -p bollingen-core --all-targets -D warnings` is clean.

## 3.8 Idiom

**Today.**

- `PlanBlock` → `Draft` is copied field by field at `planner/mod.rs:383` and `:417`, and in
  the test helpers `planner/tests.rs:29` and `calendar/tests.rs:78`.
  - `recurring/tests.rs:43` sets `event_id: None` on purpose, so it stays as it is.
- `clippy::pedantic` on core (run 2026-12-18): about 170 warnings.
  - 92 missing `# Errors` sections;
  - 46 missing `#[must_use]`;
  - the rest small: `if let` for single-arm `match`, `clone_from`, passing by reference, two
    `i64` to `f64` casts.
- The plan's `-(-remaining)` no-op is already gone.

**Change.**

- `impl From<&PlanBlock> for Draft`, used at the four copies.
- `[lints.clippy] pedantic = { level = "warn", priority = -1 }` in core's `Cargo.toml`.
- Each lint is fixed, or allowed in the list with a reason:
  - `too_many_lines` for the 187-line function, if splitting it reads worse;
  - `cast_precision_loss` where minutes stay far below 2^52.
- `# Errors` sections say which kinds each function returns: no boilerplate.

**Proof.** `make check` runs clippy with `-D warnings`: zero.

## 3.10 Environment variables listed once

**Today.**

- The shell reads 9 `BOLLINGEN_*` variables in 5 files: `state.rs`, `lib.rs`, `commands.rs`,
  `blocker/mod.rs` and `blocker/linux.rs`.
- `BOLLINGEN_BINARY` is read only by the e2e harness.
- `__BOLLINGEN_PLATFORM__` is a window global, not an environment variable.
- They are documented in `CLAUDE.md` only.

**Change.**

- `src-tauri/src/env.rs`: `pub const VARS: &[Var]` (`{ name, purpose, read_by }`), with one
  accessor per variable the shell reads. `BOLLINGEN_BINARY` is listed with
  `read_by: "e2e"` and no accessor.
- A test writes the table into `docs/development.md` between marker comments, like the
  bindings: `make check` fails when the committed doc differs.
- `CLAUDE.md` points to the doc instead of repeating the list.

**Proof.** The test. `grep -rn 'env::var' src-tauri/src` shows only `env.rs`, plus
non-`BOLLINGEN` reads such as `SystemRoot` and `STATE_DIRECTORY`, each named in the commit.

## Verification for the phase

- Each step: `make check`. Steps 1–4 also run the e2e files they touch (m2, m4, m5, m6, m7,
  m10, m12).
- End: full `make e2e` (33 tests), D42, CHANGELOG and PROGRESS, then a grader agent on the
  whole phase.
- The PR waits for the owner's OK.

## User data

Nothing here touches the identifier or the database file name. Two steps touch your data at
start:

- **3.9** adds missing settings rows, equal to what you see today.
- **3.6** keeps the backup name format.

Both are tested against a copy made the way the installed app makes them, never against
the real data folder.

## Choices made here

Both can be reversed in review:

- **3.1:** a build script with `syn` and generated ts-rs structs, not a hand-written table,
  per the Q2 answer.
- **3.7:** the log file and the fake clock stay global statics, for the reasons in 3.7.
