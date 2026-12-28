//! Actions shared by the tray, global shortcuts and the command line.

use bollingen_core::sessions;
use tauri::{AppHandle, Manager};

use crate::events::{self, Topic, WindowRequest};
use crate::state::{now_ms, tz, AppState};
use crate::tray;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Action {
    /// Show the window and focus whatever comes next: the start form, or the session.
    Show,
    /// Pause or resume the open session; with none open, show the start form.
    Toggle,
    Distraction,
    /// Show or hide the mini window.
    Mini,
}

impl Action {
    pub const CLI: &'static [(&'static str, Action)] = &[
        ("--show", Action::Show),
        ("--toggle", Action::Toggle),
        ("--distraction", Action::Distraction),
        ("--mini", Action::Mini),
    ];

    pub fn from_args(args: &[String]) -> Option<Action> {
        args.iter().find_map(|a| {
            Self::CLI
                .iter()
                .find(|(flag, _)| flag == a)
                .map(|(_, x)| *x)
        })
    }
}

pub fn show_window(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

pub fn run(app: &AppHandle, action: Action) {
    // Still starting, or telling why it can't: nothing to act on yet. On Windows a second launch
    // is heard that early, and a panic there would end the first one.
    let Some(state) = app.try_state::<AppState>() else {
        return;
    };
    let now = now_ms();
    match action {
        Action::Show => show_window(app),
        Action::Toggle => {
            let has_open = matches!(sessions::current(&state.db(), now), Ok(Some(_)));
            if has_open {
                let paused = state.write(app, &[Topic::Sessions], |db| {
                    sessions::toggle_pause(db, now)
                });
                if let Err(e) = paused {
                    crate::log::error(&format!("toggle failed: {e}"));
                }
            } else {
                show_window(app);
                events::request(app, WindowRequest::FocusStart);
            }
        }
        Action::Mini => {
            crate::mini::toggle(app);
            // Its row reads Show or Hide mini window.
            tray::refresh(app);
        }
        Action::Distraction => {
            let recorded = state.write(app, &[Topic::Sessions], |db| {
                sessions::record_distraction(db, "", now, &tz())
            });
            if let Err(e) = recorded {
                crate::log::error(&format!("distraction failed: {e}"));
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_cli_flags() {
        let args = |a: &[&str]| a.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        assert_eq!(Action::from_args(&args(&["bollingen"])), None);
        assert_eq!(
            Action::from_args(&args(&["bollingen", "--toggle"])),
            Some(Action::Toggle)
        );
        assert_eq!(
            Action::from_args(&args(&["/x/bollingen", "--distraction"])),
            Some(Action::Distraction)
        );
    }
}
