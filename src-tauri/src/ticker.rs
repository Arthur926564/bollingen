//! Once a second: session upkeep, tray time, end-of-session notification.

use std::panic::{catch_unwind, AssertUnwindSafe};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::Duration;

use bollingen_core::reminders::{self, Reminder, Sent};
use bollingen_core::sessions;
use tauri::{AppHandle, Manager};

use crate::state::{now_ms, tz, AppState};

/// Reminders already sent today. In memory: a restart may repeat one, at most once.
static SENT: Mutex<Sent> = Mutex::new(Sent {
    shutdown: None,
    review: None,
});
use crate::{events, tray};

pub fn spawn(app: AppHandle) {
    std::thread::spawn(move || loop {
        guarded(|| step(&app));
        std::thread::sleep(Duration::from_secs(1));
    });
}

/// Panics caught in the ticker so far.
static PANICS: AtomicU64 = AtomicU64::new(0);

/// Run one tick so that a panic (a bug, or odd data) is logged and the next tick still runs:
/// heartbeats, reminders and blocking renewals must never stop for good. Logged at the 1st,
/// 2nd, 4th, 8th… panic, so a bug that fires every second can't fill the log. Locks poisoned
/// by the panic are recovered where they are taken. Returns whether the tick completed.
fn guarded(tick: impl FnOnce()) -> bool {
    match catch_unwind(AssertUnwindSafe(tick)) {
        Ok(()) => true,
        Err(payload) => {
            let n = PANICS.fetch_add(1, Ordering::Relaxed) + 1;
            if n.is_power_of_two() {
                let what = payload
                    .downcast_ref::<&str>()
                    .map(|s| (*s).to_owned())
                    .or_else(|| payload.downcast_ref::<String>().cloned())
                    .unwrap_or_default();
                crate::log::error(&format!("tick panicked ({n} so far): {what}"));
            }
            false
        }
    }
}

pub fn step(app: &AppHandle) {
    let state = app.state::<AppState>();
    let result = sessions::tick(&mut state.db(), now_ms());
    let tick = match result {
        Ok(t) => t,
        Err(e) => {
            crate::log::error(&format!("tick failed: {e}"));
            return;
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
    let due = {
        let mut sent = SENT.lock().unwrap_or_else(|p| p.into_inner());
        reminders::check(&state.db(), now_ms(), &tz(), &mut sent)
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
    // Blocking follows the session and the internet schedule, re-evaluated every tick.
    let plan = bollingen_core::blocking::evaluate(&state.db(), now_ms(), &tz());
    match plan {
        Ok(plan) => state.blocker().sync(plan, now_ms()),
        Err(e) => crate::log::error(&format!("blocking evaluation failed: {e}")),
    }
    if tick.interrupted || tick.target_reached {
        events::changed(app, "sessions");
    }
    if tick.open.is_some() || tick.interrupted {
        tray::refresh(app);
    }
    crate::mini::sync(app);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_panicking_tick_is_contained_and_the_next_one_runs() {
        let mut ran = 0;
        assert!(!guarded(|| panic!("odd data")));
        assert!(guarded(|| ran += 1));
        assert_eq!(ran, 1);
        assert!(PANICS.load(Ordering::Relaxed) >= 1);
    }
}
