//! The planner, imported timetables and weekly repeats.

use super::CommandResult;
use crate::events::Topic;
use crate::state::{now_ms, tz, AppState};
use bollingen_core::calendar;
use bollingen_core::planner::recurring::{self, Recurring, RecurringChange, Repeat};
use bollingen_core::planner::week::{self, WeekPlan};
use bollingen_core::planner::{self, DayPlan, Draft};
use bollingen_core::sessions::OpenSession;
use bollingen_core::settings;
use tauri::{AppHandle, State};

#[tauri::command]
pub fn plan_load(
    app: AppHandle,
    state: State<'_, AppState>,
    date: Option<String>,
    revision: Option<i64>,
) -> CommandResult<DayPlan> {
    // A day opened for the first time is planned from its rules first (plan 3.3).
    let (now, tz) = (now_ms(), tz());
    state.write_if(&app, &[Topic::Plan], |db| {
        planner::prepare(db, date.as_deref(), now, &tz)
    })?;
    Ok(planner::load(
        &state.db(),
        date.as_deref(),
        revision,
        now,
        &tz,
    )?)
}

/// The week `date` is in. Only looks: its unopened days stay unplanned (D67).
#[tauri::command]
pub fn plan_load_week(state: State<'_, AppState>, date: Option<String>) -> CommandResult<WeekPlan> {
    Ok(week::load_week(
        &state.db(),
        date.as_deref(),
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
    state.write(&app, &[Topic::Plan], |db| {
        planner::save(db, &date, blocks, now_ms(), &tz())
    })?;
    Ok(())
}

#[tauri::command]
pub fn plan_replan(app: AppHandle, state: State<'_, AppState>) -> CommandResult<i64> {
    Ok(state.write(&app, &[Topic::Plan], |db| {
        planner::replan(db, now_ms(), &tz())
    })?)
}

#[tauri::command]
pub fn plan_start_block(
    app: AppHandle,
    state: State<'_, AppState>,
    block_id: String,
) -> CommandResult<OpenSession> {
    Ok(state.write(&app, &[Topic::Sessions], |db| {
        planner::start_block(db, &block_id, now_ms(), &tz())
    })?)
}

#[tauri::command]
pub fn plan_add_block(
    app: AppHandle,
    state: State<'_, AppState>,
    date: String,
    block: Draft,
) -> CommandResult<()> {
    state.write(&app, &[Topic::Plan], |db| {
        planner::add_block(db, &date, block, now_ms(), &tz())
    })?;
    Ok(())
}

#[tauri::command]
pub fn plan_remove_block(
    app: AppHandle,
    state: State<'_, AppState>,
    date: String,
    block_id: String,
) -> CommandResult<()> {
    state.write(&app, &[Topic::Plan], |db| {
        planner::remove_block(db, &date, &block_id, now_ms(), &tz())
    })?;
    Ok(())
}

/// Undo `plan_remove_block`, or a delete saved with `plan_save`.
#[tauri::command]
pub fn plan_restore_block(
    app: AppHandle,
    state: State<'_, AppState>,
    date: String,
    block_id: String,
) -> CommandResult<()> {
    state.write(&app, &[Topic::Plan], |db| {
        planner::restore_block(db, &date, &block_id, now_ms(), &tz())
    })?;
    Ok(())
}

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
    Ok(state.write(&app, &[Topic::Plan], |db| {
        calendar::import_parsed(db, file, &file_name, calendar_id.as_deref(), now_ms())
    })?)
}

#[tauri::command]
pub fn calendar_remove(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> CommandResult<()> {
    state.write(&app, &[Topic::Plan], |db| {
        calendar::remove(db, &id, now_ms(), &tz())
    })?;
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
    Ok(state.write(&app, &[Topic::Plan], |db| {
        recurring::create(db, &date, &block_id, repeat, now_ms(), &tz())
    })?)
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
    Ok(state.write(&app, &[Topic::Plan], |db| {
        recurring::update(db, &id, &date, &block_id, repeat, now_ms(), &tz())
    })?)
}

#[tauri::command]
pub fn recurring_stop(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    from: String,
) -> CommandResult<RecurringChange> {
    Ok(state.write(&app, &[Topic::Plan], |db| {
        recurring::stop(db, &id, &from, now_ms(), &tz())
    })?)
}

include!(concat!(env!("OUT_DIR"), "/contract_plan.rs"));
