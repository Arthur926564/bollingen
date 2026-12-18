//! Sessions, distractions, the start form's context, the scoreboard, goals and targets.

use super::{touched, CommandResult};
use crate::state::{now_ms, tz, AppState};
use bollingen_core::focus::{self, FocusContext};
use bollingen_core::scoreboard::{self, Goal, Scoreboard, WeekTarget};
use bollingen_core::sessions::{self, EndedSession, NewSession, OpenSession, Session, SessionLog};
use tauri::{AppHandle, State};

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
