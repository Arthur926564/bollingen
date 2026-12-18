//! Export and import.

use super::{io_err, CommandResult};
use crate::export::{export_dirs, first_permitted, private, stamp};
use crate::state::{now_ms, AppState};
use crate::{events, tray};
use bollingen_core::transfer;
use serde::Serialize;
use std::path::Path;
use tauri::{AppHandle, State};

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
