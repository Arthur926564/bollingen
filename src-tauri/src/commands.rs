//! IPC surface. Commands translate arguments and call into `bollingen-core`; no logic here.

use bollingen_core::calendar;
use bollingen_core::sessions::{self, EndedSession, NewSession, OpenSession, Session, SessionLog};
use bollingen_core::settings::{self, Settings};
use serde::Serialize;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager, State};

use crate::state::{now_ms, tz, AppState};
use crate::{events, hotkeys, tray};

#[derive(Debug, Serialize)]
pub struct CommandError {
    kind: &'static str,
    message: String,
}

impl From<bollingen_core::Error> for CommandError {
    fn from(e: bollingen_core::Error) -> Self {
        Self {
            kind: e.kind(),
            message: e.to_string(),
        }
    }
}

pub type CommandResult<T> = Result<T, CommandError>;

/// After a write: the tray and other views must catch up.
fn touched(app: &AppHandle, topic: &str) {
    events::changed(app, topic);
    tray::refresh(app);
    crate::mini::sync(app);
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    version: &'static str,
    data_dir: String,
    dev: bool,
    desktop: crate::desktop::Desktop,
}

#[tauri::command]
pub fn app_info(state: State<'_, AppState>) -> AppInfo {
    AppInfo {
        version: env!("CARGO_PKG_VERSION"),
        data_dir: state.data_dir.display().to_string(),
        dev: state.dev,
        desktop: state.desktop,
    }
}

#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> CommandResult<Settings> {
    Ok(settings::load(state.db().conn())?)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedSettings {
    settings: Settings,
    /// Shortcuts the system refused, e.g. because another app holds them.
    hotkey_errors: Vec<String>,
}

/// Change only the fields in `patch` (plan 2.10): screens never write back a copy of the
/// whole settings, so none undoes another's change.
#[tauri::command]
pub fn settings_update(
    app: AppHandle,
    state: State<'_, AppState>,
    patch: serde_json::Map<String, serde_json::Value>,
) -> CommandResult<SavedSettings> {
    let saved = settings::update(&mut state.db(), &patch, now_ms())?;
    let hotkey_errors = hotkeys::apply(&app, &saved);
    events::changed(&app, "settings");
    Ok(SavedSettings {
        settings: saved,
        hotkey_errors,
    })
}

#[tauri::command]
pub fn session_current(state: State<'_, AppState>) -> CommandResult<Option<OpenSession>> {
    Ok(sessions::current(&state.db(), now_ms())?)
}

#[tauri::command]
pub fn session_start(
    app: AppHandle,
    state: State<'_, AppState>,
    session: NewSession,
) -> CommandResult<OpenSession> {
    let open = sessions::start(&mut state.db(), session, now_ms(), &tz())?;
    touched(&app, "sessions");
    Ok(open)
}

#[tauri::command]
pub fn session_pause(app: AppHandle, state: State<'_, AppState>) -> CommandResult<OpenSession> {
    let open = sessions::pause(&mut state.db(), now_ms())?;
    touched(&app, "sessions");
    Ok(open)
}

#[tauri::command]
pub fn session_resume(app: AppHandle, state: State<'_, AppState>) -> CommandResult<OpenSession> {
    let open = sessions::resume(&mut state.db(), now_ms())?;
    touched(&app, "sessions");
    Ok(open)
}

#[tauri::command]
pub fn session_end(
    app: AppHandle,
    state: State<'_, AppState>,
    abandoned: bool,
) -> CommandResult<EndedSession> {
    let ended = sessions::end(&mut state.db(), abandoned, now_ms())?;
    touched(&app, "sessions");
    Ok(ended)
}

#[tauri::command]
pub fn session_log(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    entry: SessionLog,
) -> CommandResult<Session> {
    let session = sessions::log(&mut state.db(), &id, entry, now_ms())?;
    touched(&app, "sessions");
    Ok(session)
}

#[tauri::command]
pub fn session_awaiting_log(state: State<'_, AppState>) -> CommandResult<Vec<EndedSession>> {
    Ok(sessions::awaiting_log(&state.db())?)
}

#[tauri::command]
pub fn session_recent(state: State<'_, AppState>, limit: i64) -> CommandResult<Vec<Session>> {
    Ok(sessions::recent(&state.db(), limit)?)
}

#[tauri::command]
pub fn session_delete(app: AppHandle, state: State<'_, AppState>, id: String) -> CommandResult<()> {
    sessions::delete(&mut state.db(), &id, now_ms())?;
    touched(&app, "sessions");
    Ok(())
}

#[tauri::command]
pub fn distraction_record(
    app: AppHandle,
    state: State<'_, AppState>,
    note: String,
) -> CommandResult<()> {
    sessions::record_distraction(&mut state.db(), &note, now_ms(), &tz())?;
    touched(&app, "sessions");
    Ok(())
}

use bollingen_core::focus::{self, FocusContext};
use bollingen_core::scoreboard::{self, Goal, Scoreboard, WeekTarget};

#[tauri::command]
pub fn session_pause_note(
    app: AppHandle,
    state: State<'_, AppState>,
    session_id: String,
    text: String,
) -> CommandResult<()> {
    sessions::note_where_stopped(&mut state.db(), &session_id, &text, now_ms())?;
    touched(&app, "sessions");
    Ok(())
}

#[tauri::command]
pub fn focus_context(state: State<'_, AppState>) -> CommandResult<FocusContext> {
    Ok(focus::context(&state.db(), now_ms(), &tz())?)
}

#[tauri::command]
pub fn scoreboard_load(state: State<'_, AppState>) -> CommandResult<Scoreboard> {
    Ok(scoreboard::load(&state.db(), now_ms(), &tz())?)
}

#[tauri::command]
pub fn goal_set(
    app: AppHandle,
    state: State<'_, AppState>,
    statement: String,
) -> CommandResult<Goal> {
    let goal = scoreboard::set_goal(&mut state.db(), &statement, now_ms(), &tz())?;
    touched(&app, "scoreboard");
    Ok(goal)
}

#[tauri::command]
pub fn goal_history(state: State<'_, AppState>) -> CommandResult<Vec<Goal>> {
    Ok(scoreboard::goal_history(&state.db())?)
}

/// `week_of` is any date (YYYY-MM-DD) in the week to change; omitted means this week.
#[tauri::command]
pub fn target_set(
    app: AppHandle,
    state: State<'_, AppState>,
    minutes: i64,
    week_of: Option<String>,
) -> CommandResult<WeekTarget> {
    let week_of = week_of
        .map(|d| {
            d.parse()
                .map_err(|_| bollingen_core::Error::invalid("Invalid date."))
        })
        .transpose()?;
    let target = scoreboard::set_target(&mut state.db(), minutes, week_of, now_ms(), &tz())?;
    touched(&app, "scoreboard");
    Ok(target)
}

use bollingen_core::planner::{self, DayPlan, Draft};

#[tauri::command]
pub fn plan_load(
    state: State<'_, AppState>,
    date: Option<String>,
    revision: Option<i64>,
) -> CommandResult<DayPlan> {
    Ok(planner::load(
        &state.db(),
        date.as_deref(),
        revision,
        now_ms(),
        &tz(),
    )?)
}

#[tauri::command]
pub fn plan_save(
    app: AppHandle,
    state: State<'_, AppState>,
    date: String,
    blocks: Vec<Draft>,
) -> CommandResult<()> {
    planner::save(&mut state.db(), &date, blocks, now_ms(), &tz())?;
    touched(&app, "plan");
    Ok(())
}

#[tauri::command]
pub fn plan_replan(app: AppHandle, state: State<'_, AppState>) -> CommandResult<i64> {
    let number = planner::replan(&mut state.db(), now_ms(), &tz())?;
    touched(&app, "plan");
    Ok(number)
}

#[tauri::command]
pub fn plan_start_block(
    app: AppHandle,
    state: State<'_, AppState>,
    block_id: String,
) -> CommandResult<OpenSession> {
    let open = planner::start_block(&mut state.db(), &block_id, now_ms(), &tz())?;
    touched(&app, "sessions");
    Ok(open)
}

use bollingen_core::review::{self, ReviewData, ReviewInput, WeeklyReview};
use bollingen_core::shutdown::{self, ItemText, ShutdownItem, ShutdownState};

#[tauri::command]
pub fn shutdown_state(state: State<'_, AppState>) -> CommandResult<ShutdownState> {
    Ok(shutdown::state(&mut state.db(), now_ms(), &tz())?)
}

#[tauri::command]
pub fn shutdown_check(
    app: AppHandle,
    state: State<'_, AppState>,
    item_id: String,
    checked: bool,
) -> CommandResult<()> {
    shutdown::set_checked(&mut state.db(), &item_id, checked, now_ms(), &tz())?;
    touched(&app, "shutdown");
    Ok(())
}

#[tauri::command]
pub fn shutdown_complete(app: AppHandle, state: State<'_, AppState>) -> CommandResult<()> {
    shutdown::complete(&mut state.db(), now_ms(), &tz())?;
    touched(&app, "shutdown");
    Ok(())
}

#[tauri::command]
pub fn shutdown_reopen(app: AppHandle, state: State<'_, AppState>) -> CommandResult<()> {
    shutdown::reopen(&mut state.db(), now_ms(), &tz())?;
    touched(&app, "shutdown");
    Ok(())
}

#[tauri::command]
pub fn shutdown_set_items(
    app: AppHandle,
    state: State<'_, AppState>,
    items: Vec<ItemText>,
) -> CommandResult<Vec<ShutdownItem>> {
    let items = shutdown::set_items(&mut state.db(), items, now_ms())?;
    touched(&app, "shutdown");
    Ok(items)
}

#[tauri::command]
pub fn review_load(state: State<'_, AppState>) -> CommandResult<ReviewData> {
    Ok(review::load(&mut state.db(), now_ms(), &tz())?)
}

#[tauri::command]
pub fn review_save(
    app: AppHandle,
    state: State<'_, AppState>,
    input: ReviewInput,
    complete: bool,
) -> CommandResult<WeeklyReview> {
    let r = review::save(&mut state.db(), input, complete, now_ms(), &tz())?;
    touched(&app, "review");
    if complete {
        events::changed(&app, "scoreboard");
    }
    Ok(r)
}

#[tauri::command]
pub fn plan_add_block(
    app: AppHandle,
    state: State<'_, AppState>,
    date: String,
    block: Draft,
) -> CommandResult<()> {
    planner::add_block(&mut state.db(), &date, block, now_ms(), &tz())?;
    touched(&app, "plan");
    Ok(())
}

#[tauri::command]
pub fn plan_remove_block(
    app: AppHandle,
    state: State<'_, AppState>,
    date: String,
    block_id: String,
) -> CommandResult<()> {
    planner::remove_block(&mut state.db(), &date, &block_id, now_ms(), &tz())?;
    touched(&app, "plan");
    Ok(())
}

use bollingen_core::planner::recurring::{self, Recurring, RecurringChange, Repeat};

/// Imported timetables (D29).
#[tauri::command]
pub fn calendar_list(state: State<'_, AppState>) -> CommandResult<Vec<calendar::Calendar>> {
    Ok(calendar::list(&state.db(), now_ms(), &tz())?)
}

/// What importing a file would do; `calendar_id` previews an update of that calendar.
// Off the main thread: it reads or writes files, or every row (plan 2.1).
#[tauri::command(async)]
pub fn calendar_preview(
    state: State<'_, AppState>,
    content: String,
    file_name: String,
    calendar_id: Option<String>,
) -> CommandResult<calendar::Preview> {
    // Parsed without the database lock: a large file would hold every other command up.
    let settings = settings::load(state.db().conn())?;
    let file = calendar::parse_file(&settings, &content, now_ms(), &tz())?;
    Ok(calendar::preview_parsed(
        &state.db(),
        &file,
        &file_name,
        calendar_id.as_deref(),
    )?)
}

// Off the main thread: it reads or writes files, or every row (plan 2.1).
#[tauri::command(async)]
pub fn calendar_import(
    app: AppHandle,
    state: State<'_, AppState>,
    content: String,
    file_name: String,
    calendar_id: Option<String>,
) -> CommandResult<calendar::ImportResult> {
    let settings = settings::load(state.db().conn())?;
    let file = calendar::parse_file(&settings, &content, now_ms(), &tz())?;
    let result = calendar::import_parsed(
        &mut state.db(),
        file,
        &file_name,
        calendar_id.as_deref(),
        now_ms(),
    )?;
    touched(&app, "plan");
    Ok(result)
}

#[tauri::command]
pub fn calendar_remove(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> CommandResult<()> {
    calendar::remove(&mut state.db(), &id, now_ms(), &tz())?;
    touched(&app, "plan");
    Ok(())
}

#[tauri::command]
pub fn recurring_list(state: State<'_, AppState>) -> CommandResult<Vec<Recurring>> {
    Ok(recurring::list(&state.db())?)
}

#[tauri::command]
pub fn recurring_create(
    app: AppHandle,
    state: State<'_, AppState>,
    date: String,
    block_id: String,
    repeat: Repeat,
) -> CommandResult<RecurringChange> {
    let change = recurring::create(&mut state.db(), &date, &block_id, repeat, now_ms(), &tz())?;
    touched(&app, "plan");
    Ok(change)
}

#[tauri::command]
pub fn recurring_update(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    date: String,
    block_id: String,
    repeat: Repeat,
) -> CommandResult<RecurringChange> {
    let change = recurring::update(
        &mut state.db(),
        &id,
        &date,
        &block_id,
        repeat,
        now_ms(),
        &tz(),
    )?;
    touched(&app, "plan");
    Ok(change)
}

#[tauri::command]
pub fn recurring_stop(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    from: String,
) -> CommandResult<RecurringChange> {
    let change = recurring::stop(&mut state.db(), &id, &from, now_ms(), &tz())?;
    touched(&app, "plan");
    Ok(change)
}

use bollingen_core::blocking::{self, BlockEntry, Enforcement, EntryKind, Helper};

#[tauri::command]
pub fn blocking_status(state: State<'_, AppState>) -> CommandResult<Option<Enforcement>> {
    Ok(state.blocking_status())
}

/// One `systemctl` at a time: a second click (or the page reopened) while the password dialog
/// is up must not start another.
static ENABLING: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// Holds `ENABLING` until dropped, on every path out (errors, panics, a dropped future).
struct Enabling;

impl Enabling {
    fn take() -> Option<Self> {
        (!ENABLING.swap(true, std::sync::atomic::Ordering::SeqCst)).then_some(Self)
    }
}

impl Drop for Enabling {
    fn drop(&mut self) {
        ENABLING.store(false, std::sync::atomic::Ordering::SeqCst);
    }
}

/// Turn the site-blocking helper on for this user. The system asks for the password, so
/// this waits on a background thread; the Blocking view's poll shows the helper connect.
/// Error kinds tell the page what to suggest: `auth` and `failed` the terminal command,
/// `start` the helper's log, `conflict` and `busy` nothing.
#[tauri::command]
pub async fn helper_enable(app: AppHandle) -> CommandResult<()> {
    let refuse = |kind: &'static str, message: &str| CommandError {
        kind,
        message: message.into(),
    };
    {
        let state = app.state::<AppState>();
        let mut blocker = state.blocker();
        if state.dev || !blocker.can_enable_helper() {
            return Err(refuse(
                "conflict",
                "Only the installed app turns the system's helper on.",
            ));
        }
        // Checked here, not only in the page: never enable it next to another account's.
        // Asked afresh, not from the published status (up to 1.5 s old): this is the guard.
        // An async command runs on the pool, so only the ticker waits here, not the window.
        if blocker.helper() != Helper::Off {
            return Err(refuse(
                "conflict",
                "Site blocking isn't off: there is nothing to turn on.",
            ));
        }
    }
    let Some(_enabling) = Enabling::take() else {
        return Err(refuse("busy", "Already waiting for the password."));
    };
    tauri::async_runtime::spawn_blocking(crate::blocker::enable_helper)
        .await
        .map_err(|e| CommandError {
            kind: "internal",
            message: e.to_string(),
        })?
        .map_err(|e| CommandError {
            kind: e.kind,
            message: e.message,
        })
}

#[tauri::command]
pub fn blocklist_list(state: State<'_, AppState>) -> CommandResult<Vec<BlockEntry>> {
    Ok(blocking::list(&state.db())?)
}

#[tauri::command]
pub fn blocklist_add(
    app: AppHandle,
    state: State<'_, AppState>,
    kind: EntryKind,
    value: String,
) -> CommandResult<BlockEntry> {
    let entry = blocking::add(&mut state.db(), kind, &value, now_ms())?;
    touched(&app, "blocking");
    Ok(entry)
}

#[tauri::command]
pub fn blocklist_set_enabled(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    enabled: bool,
) -> CommandResult<()> {
    blocking::set_enabled(&mut state.db(), &id, enabled, now_ms())?;
    touched(&app, "blocking");
    Ok(())
}

#[tauri::command]
pub fn blocklist_remove(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> CommandResult<()> {
    blocking::remove(&mut state.db(), &id, now_ms())?;
    touched(&app, "blocking");
    Ok(())
}

use bollingen_core::transfer;

fn stamp() -> String {
    chrono::Local::now().format("%Y-%m-%d-%H%M%S").to_string()
}

/// Where exports go, in order: `BOLLINGEN_EXPORT_DIR` (tests), else Downloads, else the data
/// folder. On macOS and Windows the data folder also comes after Downloads, for when the
/// system refuses access to it (macOS asks the user first; D34).
fn export_dirs(app: &AppHandle, state: &AppState) -> Vec<PathBuf> {
    let fallback = state.data_dir.join("exports");
    let first = std::env::var_os("BOLLINGEN_EXPORT_DIR")
        .map(Into::into)
        .or_else(|| app.path().download_dir().ok());
    match first {
        Some(dir) if cfg!(any(target_os = "macos", windows)) => vec![dir, fallback],
        Some(dir) => vec![dir],
        None => vec![fallback],
    }
}

/// Runs `write` in each folder until one isn't refused. Any other error is final.
fn first_permitted<T>(
    dirs: &[PathBuf],
    write: impl Fn(&Path) -> std::io::Result<T>,
) -> std::io::Result<T> {
    let mut refused = None;
    for dir in dirs {
        match write(dir) {
            Err(e) if e.kind() == std::io::ErrorKind::PermissionDenied => refused = Some(e),
            other => return other,
        }
    }
    Err(refused.unwrap_or_else(|| std::io::Error::other("no folder to export to")))
}

/// Owner-only, where the folder's file system has Unix modes. On a FAT or NTFS drive chmod is
/// refused: the export is still written, and must not be retried in another folder.
fn private(path: &Path) {
    let _ = bollingen_core::db::make_private(path);
}

fn io_err(e: impl std::fmt::Display) -> CommandError {
    bollingen_core::Error::invalid(e.to_string()).into()
}

// Off the main thread: it reads or writes files, or every row (plan 2.1).
#[tauri::command(async)]
pub fn data_export_json(app: AppHandle, state: State<'_, AppState>) -> CommandResult<String> {
    let doc = transfer::export_json(&state.db(), now_ms())?;
    let text = serde_json::to_string_pretty(&doc).map_err(io_err)?;
    let name = format!("bollingen-export-{}.json", stamp());
    let path = first_permitted(&export_dirs(&app, &state), |dir| {
        std::fs::create_dir_all(dir)?;
        let path = dir.join(&name);
        std::fs::write(&path, &text)?;
        private(&path);
        Ok(path)
    })
    .map_err(io_err)?;
    Ok(path.display().to_string())
}

// Off the main thread: it reads or writes files, or every row (plan 2.1).
#[tauri::command(async)]
pub fn data_export_csv(app: AppHandle, state: State<'_, AppState>) -> CommandResult<String> {
    let name = format!("bollingen-csv-{}", stamp());
    // Creating the folder is where a refused one fails; the files follow inside it.
    let dir = first_permitted(&export_dirs(&app, &state), |dir| {
        let dir = dir.join(&name);
        std::fs::create_dir_all(&dir)?;
        private(&dir);
        Ok(dir)
    })
    .map_err(io_err)?;
    // Read under the database lock, written after it (plan 2.1).
    let tables = transfer::csv_tables(&state.db())?;
    for file in transfer::write_csv(&dir, &tables)? {
        private(Path::new(&file));
    }
    Ok(dir.display().to_string())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Imported {
    rows: usize,
    backup: String,
    /// What was changed to fit the app's rules (blocklist entries switched off).
    notes: Vec<String>,
}

/// Replace all data with an export. The current database is backed up first.
// Off the main thread: it reads or writes files, or every row (plan 2.1).
#[tauri::command(async)]
pub fn data_import_json(
    app: AppHandle,
    state: State<'_, AppState>,
    content: String,
) -> CommandResult<Imported> {
    let doc: serde_json::Value = serde_json::from_str(&content)
        .map_err(|_| bollingen_core::Error::invalid("This file is not valid JSON."))?;
    let backup = state
        .data_dir
        .join("backups")
        // Milliseconds too: SQLite won't back up into an existing file, and two imports can
        // land in the same second. Fixed width, so names still sort by age for pruning.
        .join(format!(
            "before-import-{}.db",
            chrono::Local::now().format("%Y-%m-%d-%H%M%S-%3f")
        ));
    let done = {
        let mut db = state.db();
        transfer::backup(&db, &backup)?;
        transfer::import_json(&mut db, &doc, now_ms())?
    };
    if let Some(dir) = backup.parent() {
        // Housekeeping: never fail an import that worked.
        let _ = bollingen_core::db::prune_backups(dir, "before-import-", &backup);
    }
    for topic in [
        "sessions",
        "settings",
        "scoreboard",
        "plan",
        "shutdown",
        "review",
        "blocking",
    ] {
        events::changed(&app, topic);
    }
    tray::refresh(&app);
    Ok(Imported {
        rows: done.rows,
        backup: backup.display().to_string(),
        notes: done.notes,
    })
}

#[tauri::command]
pub fn mini_toggle(app: AppHandle) -> bool {
    let shown = crate::mini::toggle(&app);
    events::changed(&app, "mini");
    shown
}

#[tauri::command]
pub fn mini_visible(app: AppHandle) -> bool {
    crate::mini::is_visible(&app)
}

/// From the mini window: bring the main window to the front.
#[tauri::command]
pub fn show_main(app: AppHandle) {
    crate::actions::show_window(&app);
    crate::mini::set_main_focused(&app, true);
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Autostart {
    enabled: bool,
    path: String,
}

fn autostart_file(app: &AppHandle, state: &AppState) -> CommandResult<PathBuf> {
    let config = app.path().config_dir().map_err(io_err)?;
    Ok(crate::autostart::path(&config, state.dev))
}

/// Whether Bollingen starts at login (D31): the autostart entry is the setting.
// Off the main thread: it reads or writes files, or every row (plan 2.1).
#[tauri::command(async)]
pub fn autostart_get(app: AppHandle, state: State<'_, AppState>) -> CommandResult<Autostart> {
    let file = autostart_file(&app, &state)?;
    Ok(Autostart {
        enabled: crate::autostart::SUPPORTED && crate::autostart::is_enabled(&file),
        path: file.display().to_string(),
    })
}

// Off the main thread: it reads or writes files, or every row (plan 2.1).
#[tauri::command(async)]
pub fn autostart_set(
    app: AppHandle,
    state: State<'_, AppState>,
    enabled: bool,
) -> CommandResult<Autostart> {
    if !crate::autostart::SUPPORTED {
        return Err(io_err("Start at login isn't available on this system yet."));
    }
    let file = autostart_file(&app, &state)?;
    let program = crate::autostart::program().map_err(io_err)?;
    crate::autostart::set(&file, &program, state.dev, enabled).map_err(io_err)?;
    autostart_get(app, state)
}

const RELEASES_URL: &str = "https://github.com/Arthur926564/bollingen/releases";

/// Opens the Releases page in the browser, on macOS and Windows (D35). The app makes no
/// network requests itself; on Linux the package manager brings new versions.
// async: off the main thread, since on macOS it waits for `open`.
#[tauri::command(async)]
pub fn open_releases() -> CommandResult<()> {
    // Full paths, not whatever PATH finds; never through a shell or `cmd /c start`.
    let program: PathBuf = if cfg!(target_os = "macos") {
        "/usr/bin/open".into()
    } else if cfg!(windows) {
        let root = std::env::var_os("SystemRoot").unwrap_or_else(|| r"C:\Windows".into());
        PathBuf::from(root).join("explorer.exe")
    } else {
        return Err(
            bollingen_core::Error::conflict("Your package manager brings new versions.").into(),
        );
    };
    let mut child = std::process::Command::new(program)
        .arg(RELEASES_URL)
        .spawn()
        .map_err(io_err)?;
    if cfg!(target_os = "macos") {
        // `open` returns at once, and its status means something (no browser, say).
        let status = child.wait().map_err(io_err)?;
        if !status.success() {
            return Err(io_err(format!("open failed ({status}).")));
        }
    } else {
        // Reap it later: explorer.exe exits with 1 even when it worked.
        std::thread::spawn(move || child.wait());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::first_permitted;
    use std::io::{Error, ErrorKind};
    use std::path::PathBuf;

    #[test]
    fn a_refused_folder_falls_back_to_the_next() {
        let dirs = [PathBuf::from("downloads"), PathBuf::from("data")];
        let write = |dir: &std::path::Path| match dir.to_str() {
            Some("downloads") => Err(Error::from(ErrorKind::PermissionDenied)),
            _ => Ok(dir.to_owned()),
        };
        assert_eq!(
            first_permitted(&dirs, write).unwrap(),
            PathBuf::from("data")
        );
    }

    #[test]
    fn other_errors_stop_at_the_first_folder() {
        let dirs = [PathBuf::from("downloads"), PathBuf::from("data")];
        let full = |_: &std::path::Path| -> std::io::Result<()> { Err(Error::other("disk full")) };
        assert_eq!(
            first_permitted(&dirs, full).unwrap_err().to_string(),
            "disk full"
        );
        let refused = |_: &std::path::Path| -> std::io::Result<()> {
            Err(Error::from(ErrorKind::PermissionDenied))
        };
        let e = first_permitted(&dirs, refused).unwrap_err();
        assert_eq!(e.kind(), ErrorKind::PermissionDenied);
    }
}
