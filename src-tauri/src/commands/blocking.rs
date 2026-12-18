//! Blocking: its status, the site helper, the blocklist.

use super::{CommandError, CommandResult};
use crate::events::Topic;
use crate::state::{now_ms, AppState};
use bollingen_core::blocking::{self, BlockEntry, Enforcement, EntryKind, Helper};
use bollingen_core::ErrorKind;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{AppHandle, Manager, State};

#[tauri::command]
pub fn blocking_status(state: State<'_, AppState>) -> CommandResult<Option<Enforcement>> {
    Ok(state.blocking_status())
}

/// Holds `AppState::enabling` until dropped, on every path out (errors, panics, a dropped
/// future): one `systemctl` at a time, so a second click (or the page reopened) while the
/// password dialog is up doesn't start another.
struct Enabling<'a>(&'a AtomicBool);

impl<'a> Enabling<'a> {
    fn take(flag: &'a AtomicBool) -> Option<Self> {
        (!flag.swap(true, Ordering::SeqCst)).then_some(Self(flag))
    }
}

impl Drop for Enabling<'_> {
    fn drop(&mut self) {
        self.0.store(false, Ordering::SeqCst);
    }
}

/// Turn the site-blocking helper on for this user. The system asks for the password, so
/// this waits on a background thread; the Blocking view's poll shows the helper connect.
/// Error kinds tell the page what to suggest: `auth` and `failed` the terminal command,
/// `start` the helper's log, `conflict` and `busy` nothing.
#[tauri::command]
pub async fn helper_enable(app: AppHandle) -> CommandResult<()> {
    let refuse = |kind: ErrorKind, message: &str| CommandError {
        kind,
        message: message.into(),
    };
    {
        let state = app.state::<AppState>();
        let mut blocker = state.blocker();
        if state.dev || !blocker.can_enable_helper() {
            return Err(refuse(
                ErrorKind::Conflict,
                "Only the installed app turns the system's helper on.",
            ));
        }
        // Checked here, not only in the page: never enable it next to another account's.
        // Asked afresh, not from the published status (up to 1.5 s old): this is the guard.
        // An async command runs on the pool, so only the ticker waits here, not the window.
        if blocker.helper() != Helper::Off {
            return Err(refuse(
                ErrorKind::Conflict,
                "Site blocking isn't off: there is nothing to turn on.",
            ));
        }
    }
    let state = app.state::<AppState>();
    let Some(_enabling) = Enabling::take(&state.enabling) else {
        return Err(refuse(ErrorKind::Busy, "Already waiting for the password."));
    };
    tauri::async_runtime::spawn_blocking(crate::blocker::enable_helper)
        .await
        .map_err(|e| CommandError {
            kind: ErrorKind::Internal,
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
    Ok(state.write(&app, &[Topic::Blocking], |db| {
        blocking::add(db, kind, &value, now_ms())
    })?)
}

#[tauri::command]
pub fn blocklist_set_enabled(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    enabled: bool,
) -> CommandResult<()> {
    state.write(&app, &[Topic::Blocking], |db| {
        blocking::set_enabled(db, &id, enabled, now_ms())
    })?;
    Ok(())
}

#[tauri::command]
pub fn blocklist_remove(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> CommandResult<()> {
    state.write(&app, &[Topic::Blocking], |db| {
        blocking::remove(db, &id, now_ms())
    })?;
    Ok(())
}

include!(concat!(env!("OUT_DIR"), "/contract_blocking.rs"));
