//! The shutdown ritual and the weekly review.

use super::{touched, CommandResult};
use crate::events;
use crate::state::{now_ms, tz, AppState};
use bollingen_core::review::{self, ReviewData, ReviewInput, WeeklyReview};
use bollingen_core::shutdown::{self, ItemText, ShutdownItem, ShutdownState};
use tauri::{AppHandle, State};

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
