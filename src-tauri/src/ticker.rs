//! Once a second: session upkeep, tray time, end-of-session notification.

use std::panic::{catch_unwind, AssertUnwindSafe};
use std::time::Duration;

use bollingen_core::keep;
use bollingen_core::reminders::{self, Reminder};
use bollingen_core::sessions::{self, OpenSession, Tick};
use bollingen_core::settings::{self, Settings};
use bollingen_core::shutdown;
use chrono::{NaiveDate, TimeZone};
use tauri::{AppHandle, Manager};

use crate::events::{self, Topic};
use crate::state::{now_ms, tz, AppState};
use crate::tray;

pub fn spawn(app: AppHandle) {
    std::thread::spawn(move || {
        let mut copied = None;
        for second in 0_u64.. {
            step(&app);
            // Not at once: the window is reading its first page.
            if second % 60 == 5 {
                guarded(|| keep_copy(&app, &mut copied));
            }
            std::thread::sleep(Duration::from_secs(1));
        }
    });
}

/// Today's copy of the database (D57). `copied` is the last day it was made, or failed: then
/// tomorrow tries again.
fn keep_copy(app: &AppHandle, copied: &mut Option<NaiveDate>) {
    let Some(today) = tz().timestamp_millis_opt(now_ms()).single() else {
        return;
    };
    let today = today.date_naive();
    if *copied == Some(today) {
        return;
    }
    let state = app.state::<AppState>();
    let made = keep::daily_copy(&state.db(), &state.data_dir.join("backups"), today);
    if let Err(e) = &made {
        crate::log::error(&format!("no copy of the database today: {e}"));
    }
    // `false` is also a notebook with nothing in it yet: look again in a minute.
    if !matches!(made, Ok(false)) {
        *copied = Some(today);
    }
}

/// Run one stage of a tick so that a panic in it (a bug, or odd data) stops neither the other
/// stages nor the next tick: heartbeats, reminders and blocking each go on. The panic hook
/// (`log::log_panics`) records the panic, in a log capped in size; locks it poisoned are
/// recovered where they are taken, and a database transaction it cut short rolls back.
fn guarded<T>(stage: impl FnOnce() -> T) -> Option<T> {
    catch_unwind(AssertUnwindSafe(stage)).ok()
}

/// One second: the open session, the settings and today's shutdown are read once and shared
/// by every stage (plan 2.3: 8 statements a tick on a year of data, from 27).
pub fn step(app: &AppHandle) {
    let tick = guarded(|| upkeep(app)).flatten();
    let settings = guarded(|| {
        let state = app.state::<AppState>();
        let loaded = settings::load(state.db().conn());
        loaded
            .map_err(|e| crate::log::error(&format!("settings unreadable: {e}")))
            .ok()
    })
    .flatten();
    // Both reminders and blocking need it; neither can go on without it.
    let shutdown_done = settings.as_ref().and_then(|s| {
        guarded(|| {
            let state = app.state::<AppState>();
            let done = shutdown::done_now(state.db().conn(), s, now_ms(), &tz());
            done.map_err(|e| crate::log::error(&format!("shutdown unreadable: {e}")))
                .ok()
        })
        .flatten()
    });
    if let (Some(s), Some(done)) = (&settings, shutdown_done) {
        guarded(|| remind(app, s, done));
        // Blocking follows the session and the internet schedule, re-evaluated every tick,
        // even when the session upkeep failed.
        guarded(|| block(app, s, done, tick.as_ref()));
    }
    guarded(|| show(app, tick.as_ref(), settings.as_ref()));
}

/// Session heartbeat, interruption, and the notice when the planned time is up.
fn upkeep(app: &AppHandle) -> Option<Tick> {
    let state = app.state::<AppState>();
    let tick = match state.upkeep(|db| sessions::tick(db, now_ms())) {
        Ok(t) => t,
        Err(e) => {
            crate::log::error(&format!("tick failed: {e}"));
            return None;
        }
    };
    if tick.target_reached {
        if let Some(open) = &tick.open {
            events::notify(
                app,
                "Session time is up",
                &format!(
                    "{} minutes on: {}. End and log it when you're ready.",
                    open.session.planned_minutes, open.session.intention
                ),
            );
        }
    }
    Some(tick)
}

fn remind(app: &AppHandle, s: &Settings, shutdown_done: bool) {
    let state = app.state::<AppState>();
    let due = {
        let mut sent = state.sent.lock().unwrap_or_else(|p| p.into_inner());
        reminders::check(&state.db(), s, shutdown_done, now_ms(), &tz(), &mut sent)
    };
    for reminder in due.unwrap_or_default() {
        match reminder {
            Reminder::Shutdown => events::notify(
                app,
                "Time to shut down",
                "Run your shutdown ritual and end the workday.",
            ),
            Reminder::WeeklyReview => events::notify(
                app,
                "Weekly review",
                "Look back at the week and plan the deep blocks for the next one.",
            ),
        }
    }
}

fn block(app: &AppHandle, s: &Settings, shutdown_done: bool, tick: Option<&Tick>) {
    let state = app.state::<AppState>();
    let db = state.db();
    // Without the upkeep's answer, read the session here: blocking must not take a running
    // session for none.
    let read;
    let open: Option<&OpenSession> = match tick {
        Some(t) => t.open.as_ref(),
        None => {
            read = sessions::current(&db, now_ms()).ok().flatten();
            read.as_ref()
        }
    };
    let plan = bollingen_core::blocking::evaluate(&db, s, open, shutdown_done, now_ms(), &tz());
    drop(db);
    match plan {
        Ok(plan) => state.sync_blocking(plan, now_ms()),
        Err(e) => crate::log::error(&format!("blocking evaluation failed: {e}")),
    }
}

/// The views, tray and mini window, from what the upkeep and the settings read (each reads
/// for itself when that failed).
fn show(app: &AppHandle, tick: Option<&Tick>, s: Option<&Settings>) {
    let Some(tick) = tick else {
        crate::mini::sync(app);
        return;
    };
    if tick.interrupted || tick.target_reached {
        events::changed(app, &[Topic::Sessions]);
    }
    // Also when the tray still shows a session that has ended: a refresh from a command can
    // be overtaken by one of ours with the session read before the end (plan review).
    if tick.open.is_some() || tick.interrupted || tray::shows_session(app) {
        tray::refresh_with(app, tick.open.clone());
    }
    match s {
        Some(s) => crate::mini::sync_with(app, tick.open.is_some(), s.mini_window),
        None => crate::mini::sync(app),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_panicking_stage_is_contained_and_the_next_one_runs() {
        assert_eq!(guarded(|| -> u8 { panic!("odd data") }), None);
        assert_eq!(guarded(|| 7), Some(7));
    }
}
