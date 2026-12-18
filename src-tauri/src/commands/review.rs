//! The shutdown ritual and the weekly review.

use super::CommandResult;
use crate::events::Topic;
use crate::state::{now_ms, tz, AppState};
use bollingen_core::review::{self, ReviewData, ReviewInput, WeeklyReview};
use bollingen_core::shutdown::{self, ItemText, ShutdownItem, ShutdownState};
use tauri::{AppHandle, State};

#[tauri::command]
pub fn shutdown_state(state: State<'_, AppState>) -> CommandResult<ShutdownState> {
    // Still writes (tomorrow's plan, the first checklist), and tells nobody: 3.3 moves that out.
    Ok(state.upkeep(|db| shutdown::state(db, now_ms(), &tz()))?)
}

#[tauri::command]
pub fn shutdown_check(
    app: AppHandle,
    state: State<'_, AppState>,
    item_id: String,
    checked: bool,
) -> CommandResult<()> {
    state.write(&app, &[Topic::Shutdown], |db| {
        shutdown::set_checked(db, &item_id, checked, now_ms(), &tz())
    })?;
    Ok(())
}

#[tauri::command]
pub fn shutdown_complete(app: AppHandle, state: State<'_, AppState>) -> CommandResult<()> {
    state.write(&app, &[Topic::Shutdown], |db| {
        shutdown::complete(db, now_ms(), &tz())
    })?;
    Ok(())
}

#[tauri::command]
pub fn shutdown_reopen(app: AppHandle, state: State<'_, AppState>) -> CommandResult<()> {
    state.write(&app, &[Topic::Shutdown], |db| {
        shutdown::reopen(db, now_ms(), &tz())
    })?;
    Ok(())
}

#[tauri::command]
pub fn shutdown_set_items(
    app: AppHandle,
    state: State<'_, AppState>,
    items: Vec<ItemText>,
) -> CommandResult<Vec<ShutdownItem>> {
    Ok(state.write(&app, &[Topic::Shutdown], |db| {
        shutdown::set_items(db, items, now_ms())
    })?)
}

#[tauri::command]
pub fn review_load(state: State<'_, AppState>) -> CommandResult<ReviewData> {
    // Still writes (next week's plans), and tells nobody: 3.3 moves that out.
    Ok(state.upkeep(|db| review::load(db, now_ms(), &tz()))?)
}

#[tauri::command]
pub fn review_save(
    app: AppHandle,
    state: State<'_, AppState>,
    input: ReviewInput,
    complete: bool,
) -> CommandResult<WeeklyReview> {
    // Completing the review counts toward the scoreboard.
    let topics: &[Topic] = if complete {
        &[Topic::Review, Topic::Scoreboard]
    } else {
        &[Topic::Review]
    };
    Ok(state.write(&app, topics, |db| {
        review::save(db, input, complete, now_ms(), &tz())
    })?)
}

include!(concat!(env!("OUT_DIR"), "/contract_review.rs"));
