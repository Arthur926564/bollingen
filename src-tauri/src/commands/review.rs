//! The shutdown ritual and the weekly review.

use super::CommandResult;
use crate::events::Topic;
use crate::state::{now_ms, tz, AppState};
use bollingen_core::review::{self, ReviewData, ReviewInput, WeeklyReview};
use bollingen_core::shutdown::{self, ItemText, ShutdownItem, ShutdownState};
use tauri::{AppHandle, State};

#[tauri::command]
pub fn shutdown_state(app: AppHandle, state: State<'_, AppState>) -> CommandResult<ShutdownState> {
    // The first checklist, and tomorrow planned from its rules (plan 3.3).
    let (now, tz) = (now_ms(), tz());
    state.write_if(&app, &[Topic::Shutdown, Topic::Plan], |db| {
        shutdown::prepare(db, now, &tz)
    })?;
    Ok(shutdown::state(&state.db(), now, &tz)?)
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

/// Undo a shutdown pressed by mistake, in its first 30 seconds.
#[tauri::command]
pub fn shutdown_undo(app: AppHandle, state: State<'_, AppState>) -> CommandResult<()> {
    state.write(&app, &[Topic::Shutdown], |db| {
        shutdown::undo(db, now_ms(), &tz())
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
pub fn review_load(app: AppHandle, state: State<'_, AppState>) -> CommandResult<ReviewData> {
    // Next week's days planned from their rules, as the review shows them (plan 3.3).
    let (now, tz) = (now_ms(), tz());
    state.write_if(&app, &[Topic::Plan], |db| review::prepare(db, now, &tz))?;
    Ok(review::load(&state.db(), now, &tz)?)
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
