//! Export and import.

use super::{io_err, CommandResult};
use crate::events::Topic;
use crate::export::{export_dirs, first_permitted, private, stamp, write_text};
use crate::hotkeys;
use crate::state::{now_ms, today, tz, AppState};
use bollingen_core::{calendar, keep, settings, transfer};
use serde::Serialize;
use std::path::Path;
use tauri::{AppHandle, State};
use ts_rs::TS;

// Off the main thread: it reads or writes files, or every row (plan 2.1).
#[tauri::command(async)]
pub fn data_export_json(app: AppHandle, state: State<'_, AppState>) -> CommandResult<String> {
    let doc = transfer::export_json(&state.db(), now_ms())?;
    let text = serde_json::to_string_pretty(&doc).map_err(io_err)?;
    let name = format!("bollingen-export-{}.json", stamp());
    let path = write_text(&export_dirs(&app, &state), &name, &text).map_err(io_err)?;
    Ok(path.display().to_string())
}

#[derive(Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct WeekExported {
    blocks: usize,
    path: String,
}

/// The week `date` is in as an .ics file, to copy into another calendar (D68).
// Off the main thread: it writes a file (plan 2.1).
#[tauri::command(async)]
pub fn data_export_week(
    app: AppHandle,
    state: State<'_, AppState>,
    date: String,
    hide_titles: bool,
) -> CommandResult<WeekExported> {
    // Read under the database lock, written after it (plan 2.1).
    let week = calendar::export::week(&state.db(), Some(&date), hide_titles, now_ms(), &tz())?;
    let dirs = export_dirs(&app, &state);
    let path = write_text(&dirs, &week.name, &week.text).map_err(io_err)?;
    Ok(WeekExported {
        blocks: week.blocks,
        path: path.display().to_string(),
    })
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

#[derive(Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct Imported {
    rows: usize,
    backup: String,
    /// What was changed to fit the app's rules (blocklist entries switched off), and shortcuts
    /// the system refused.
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
    // Everything may have changed.
    let done = state.write(&app, Topic::ALL, |db| {
        transfer::backup(db, &backup)?;
        let mut done = transfer::import_json(db, &doc, now_ms())?;
        if cfg!(windows) {
            // The data is in by now: at worst, the shortcuts stay as the file has them.
            let said = settings::leave_alt_gr(db, now_ms()).unwrap_or_default();
            done.notes.extend(said);
        }
        Ok::<_, bollingen_core::Error>(done)
    })?;
    if let Some(dir) = backup.parent() {
        // Today's copy is of what was replaced. Never fail an import that worked.
        if let Err(e) = keep::copy_again(&state.db(), dir, today()) {
            crate::log::error(&format!("no copy of the imported data: {e}"));
        }
        let _ = bollingen_core::db::prune_backups(dir, "before-import-", &backup);
    }
    let mut notes = done.notes;
    // The imported shortcuts work from now on, not from the next start.
    let settings = settings::load(state.db().conn())?;
    for failure in hotkeys::apply(&app, &settings) {
        notes.push(format!("Shortcut not registered: {failure}"));
    }
    Ok(Imported {
        rows: done.rows,
        backup: backup.display().to_string(),
        notes,
    })
}

include!(concat!(env!("OUT_DIR"), "/contract_data.rs"));
