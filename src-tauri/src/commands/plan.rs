//! The planner, imported timetables and weekly repeats.

use super::{touched, CommandResult};
use crate::state::{now_ms, tz, AppState};
use bollingen_core::calendar;
use bollingen_core::planner::recurring::{self, Recurring, RecurringChange, Repeat};
use bollingen_core::planner::{self, DayPlan, Draft};
use bollingen_core::sessions::OpenSession;
use bollingen_core::settings;
use tauri::{AppHandle, State};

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
