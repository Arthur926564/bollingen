//! Sessions, distractions, the start form's context, the scoreboard, goals and targets.

use super::CommandResult;
use crate::events::Topic;
use crate::state::{now_ms, tz, AppState};
use bollingen_core::focus::{self, FocusContext};
use bollingen_core::scoreboard::{self, Goal, Scoreboard, WeekTarget};
use bollingen_core::sessions::{
    self, EndedSession, LookBack, NewSession, OpenSession, Session, SessionByHand, SessionLog,
};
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
    Ok(state.write(&app, &[Topic::Sessions], |db| {
        sessions::start(db, session, now_ms(), &tz())
    })?)
}

#[tauri::command]
pub fn session_pause(app: AppHandle, state: State<'_, AppState>) -> CommandResult<OpenSession> {
    Ok(state.write(&app, &[Topic::Sessions], |db| sessions::pause(db, now_ms()))?)
}

#[tauri::command]
pub fn session_resume(app: AppHandle, state: State<'_, AppState>) -> CommandResult<OpenSession> {
    Ok(state.write(&app, &[Topic::Sessions], |db| {
        sessions::resume(db, now_ms())
    })?)
}

#[tauri::command]
pub fn session_end(
    app: AppHandle,
    state: State<'_, AppState>,
    abandoned: bool,
) -> CommandResult<EndedSession> {
    Ok(state.write(&app, &[Topic::Sessions], |db| {
        sessions::end(db, abandoned, now_ms())
    })?)
}

#[tauri::command]
pub fn session_log(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    entry: SessionLog,
) -> CommandResult<Session> {
    Ok(state.write(&app, &[Topic::Sessions], |db| {
        sessions::log(db, &id, entry, now_ms())
    })?)
}

/// Add a session no timer measured.
#[tauri::command]
pub fn session_add_by_hand(
    app: AppHandle,
    state: State<'_, AppState>,
    session: SessionByHand,
) -> CommandResult<Session> {
    Ok(state.write(&app, &[Topic::Sessions], |db| {
        sessions::add_by_hand(db, session, now_ms(), &tz())
    })?)
}

/// One ended session, to correct its log.
#[tauri::command]
pub fn session_ended(state: State<'_, AppState>, id: String) -> CommandResult<EndedSession> {
    Ok(sessions::ended(&state.db(), &id)?)
}

#[tauri::command]
pub fn session_awaiting_log(state: State<'_, AppState>) -> CommandResult<Vec<EndedSession>> {
    Ok(sessions::awaiting_log(&state.db())?)
}

#[tauri::command]
pub fn session_recent(state: State<'_, AppState>, limit: i64) -> CommandResult<Vec<Session>> {
    Ok(sessions::recent(&state.db(), limit)?)
}

/// Past sessions that mention every one of `words`; without any, all of them.
#[tauri::command]
pub fn session_look_back(state: State<'_, AppState>, words: String) -> CommandResult<LookBack> {
    Ok(sessions::look_back(&state.db(), &words)?)
}

#[tauri::command]
pub fn session_delete(app: AppHandle, state: State<'_, AppState>, id: String) -> CommandResult<()> {
    state.write(&app, &[Topic::Sessions], |db| {
        sessions::delete(db, &id, now_ms())
    })?;
    Ok(())
}

/// Undo `session_delete`.
#[tauri::command]
pub fn session_restore(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> CommandResult<()> {
    state.write(&app, &[Topic::Sessions], |db| {
        sessions::restore(db, &id, now_ms())
    })?;
    Ok(())
}

#[tauri::command]
pub fn distraction_record(
    app: AppHandle,
    state: State<'_, AppState>,
    note: String,
) -> CommandResult<()> {
    state.write(&app, &[Topic::Sessions], |db| {
        sessions::record_distraction(db, &note, now_ms(), &tz())
    })?;
    Ok(())
}

#[tauri::command]
pub fn session_pause_note(
    app: AppHandle,
    state: State<'_, AppState>,
    session_id: String,
    text: String,
) -> CommandResult<()> {
    state.write(&app, &[Topic::Sessions], |db| {
        sessions::note_where_stopped(db, &session_id, &text, now_ms())
    })?;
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
    Ok(state.write(&app, &[Topic::Scoreboard], |db| {
        scoreboard::set_goal(db, &statement, now_ms(), &tz())
    })?)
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
    Ok(state.write(&app, &[Topic::Scoreboard], |db| {
        scoreboard::set_target(db, minutes, week_of, now_ms(), &tz())
    })?)
}

include!(concat!(env!("OUT_DIR"), "/contract_session.rs"));
