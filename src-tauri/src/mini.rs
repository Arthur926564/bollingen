//! The mini window: a small timer that stays with you while you work in other windows.
//!
//! It shows during a session whenever the main window isn't in front, and hides when you
//! come back to it or the session ends. You can also toggle it by hand (`M`, the tray,
//! `bollingen --mini`); that choice holds until the session ends.
//!
//! Staying on top and on every workspace is up to the window manager: Tauri asks for it
//! (works on X11, macOS, Windows), Wayland compositors need rules (README, Hyprland).

use bollingen_core::{sessions, settings};
use tauri::{
    AppHandle, Manager, PhysicalPosition, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
};

use crate::state::{now_ms, AppState};

#[cfg(windows)]
mod win;

pub const LABEL: &str = "mini";
/// Stable title so compositor rules can match it.
pub const TITLE: &str = "Bollingen mini";

/// Kept in `AppState`.
#[derive(Debug)]
pub struct Mini {
    /// Set by a manual toggle; cleared when the session ends.
    manual: Option<bool>,
    main_focused: bool,
    /// While you drag it: where you hold it, as a share of its width and height. Its size in
    /// pixels changes on the way to a screen with another zoom.
    held: Option<(f64, f64)>,
}

impl Default for Mini {
    fn default() -> Self {
        Self {
            manual: None,
            main_focused: true,
            held: None,
        }
    }
}

/// Runs `f` on the mini window's state. `None` before setup has registered `AppState`: the
/// main window's focus events can come first, and then there is nothing to show yet.
fn with<R>(app: &AppHandle, f: impl FnOnce(&mut Mini) -> R) -> Option<R> {
    let state = app.try_state::<AppState>()?;
    let mut mini = state.mini.lock().unwrap_or_else(|p| p.into_inner());
    Some(f(&mut mini))
}

/// Pure decision, unit-tested below.
pub fn should_show(
    session_open: bool,
    main_in_front: bool,
    enabled: bool,
    manual: Option<bool>,
) -> bool {
    session_open && manual.unwrap_or(enabled && !main_in_front)
}

pub fn create(app: &AppHandle) -> tauri::Result<()> {
    let mut window = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("index.html".into()))
        .title(TITLE)
        // Not `.resizable(false)`: GTK would then pin the window to WebKit's natural size,
        // 200 px tall, whatever size is asked for. It has no frame to resize it by anyway.
        .inner_size(320.0, 48.0)
        .decorations(false)
        .skip_taskbar(true)
        .always_on_top(true)
        .visible_on_all_workspaces(true)
        .focused(false)
        // Clicking its buttons must not pull keyboard focus away from your work.
        .focusable(false)
        .visible(false);
    // On Windows both windows share one browser, which refuses a second set of arguments. Only
    // the build for the Windows tests has any (.github/workflows/previews.yml).
    let main = app.config().app.windows.first();
    if let Some(args) = main.and_then(|w| w.additional_browser_args.as_ref()) {
        window = window.additional_browser_args(args);
    }
    // Its edges can't be pulled. GTK is left out for the reason above.
    #[cfg(not(target_os = "linux"))]
    {
        window = window.resizable(false);
    }
    window.build()?;
    Ok(())
}

fn main_in_front(app: &AppHandle) -> bool {
    let Some(main) = app.get_webview_window("main") else {
        return false;
    };
    main.is_visible().unwrap_or(false)
        && !main.is_minimized().unwrap_or(false)
        && with(app, |m| m.main_focused).unwrap_or(true)
}

/// Bring the mini window in line with the session and the main window. Cheap; called on
/// every tick and after anything that may change the answer.
pub fn sync(app: &AppHandle) {
    // Window events can arrive before setup has registered the state.
    let Some(state) = app.try_state::<AppState>() else {
        return;
    };
    let (open, enabled) = {
        let db = state.db();
        let open = sessions::current(&db, now_ms()).ok().flatten().is_some();
        let enabled = settings::load(db.conn())
            .map(|s| s.mini_window)
            .unwrap_or(true);
        (open, enabled)
    };
    sync_with(app, open, enabled);
}

/// `sync` with what it depends on already read: whether a session is open and whether the
/// mini window is on in Settings (the ticker's reads).
pub fn sync_with(app: &AppHandle, open: bool, enabled: bool) {
    let Some(window) = app.get_webview_window(LABEL) else {
        return;
    };
    let manual = with(app, |m| {
        if !open {
            m.manual = None;
        }
        m.manual
    })
    .flatten();
    let show = should_show(open, main_in_front(app), enabled, manual);
    if show != window.is_visible().unwrap_or(false) {
        if !show {
            drag_end(app);
        }
        set_visible(&window, show);
    }
}

#[cfg(windows)]
fn set_visible(window: &WebviewWindow, show: bool) {
    win::show(window, show);
}

#[cfg(not(windows))]
fn set_visible(window: &WebviewWindow, show: bool) {
    let _ = if show { window.show() } else { window.hide() };
}

/// You pressed on the mini window and moved. Elsewhere the system takes over from here; on
/// Windows its own dragging is unreliable for a window that never takes the keyboard, so the
/// app moves it (`drag_move`).
pub fn drag_start(app: &AppHandle) -> tauri::Result<()> {
    let Some(window) = app.get_webview_window(LABEL) else {
        return Ok(());
    };
    if !cfg!(windows) {
        return window.start_dragging();
    }
    let (at, size) = (window.inner_position()?, window.inner_size()?);
    let cursor = app.cursor_position()?;
    let share = |cursor: f64, at: i32, size: u32| {
        ((cursor - f64::from(at)) / f64::from(size.max(1))).clamp(0.0, 1.0)
    };
    let held = (
        share(cursor.x, at.x, size.width),
        share(cursor.y, at.y, size.height),
    );
    with(app, |m| m.held = Some(held));
    Ok(())
}

/// Bring it under the cursor again. Nothing once the drag has ended.
pub fn drag_move(app: &AppHandle) -> tauri::Result<()> {
    let (Some(window), Some((x, y))) = (
        app.get_webview_window(LABEL),
        with(app, |m| m.held).flatten(),
    ) else {
        return Ok(());
    };
    let (outer, inner) = (window.outer_position()?, window.inner_position()?);
    let size = window.inner_size()?;
    let cursor = app.cursor_position()?;
    // A position is the outer frame's, with borders nobody sees.
    let to = |cursor: f64, held: f64, size: u32, border: i32| {
        (cursor - held * f64::from(size)).round() as i32 - border
    };
    window.set_position(PhysicalPosition::new(
        to(cursor.x, x, size.width, inner.x - outer.x),
        to(cursor.y, y, size.height, inner.y - outer.y),
    ))
}

pub fn drag_end(app: &AppHandle) {
    with(app, |m| m.held = None);
}

pub fn set_main_focused(app: &AppHandle, focused: bool) {
    with(app, |m| m.main_focused = focused);
    sync(app);
}

/// Manual toggle; returns whether it is now shown.
pub fn toggle(app: &AppHandle) -> bool {
    let visible = app
        .get_webview_window(LABEL)
        .and_then(|w| w.is_visible().ok())
        .unwrap_or(false);
    with(app, |m| m.manual = Some(!visible));
    sync(app);
    is_visible(app)
}

/// Closing the mini window (e.g. a compositor keybind) hides it for this session.
pub fn hide_for_session(app: &AppHandle) {
    with(app, |m| m.manual = Some(false));
    sync(app);
}

pub fn is_visible(app: &AppHandle) -> bool {
    app.get_webview_window(LABEL)
        .and_then(|w| w.is_visible().ok())
        .unwrap_or(false)
}

#[cfg(test)]
mod tests {
    use super::should_show;

    #[test]
    fn shows_while_away_from_the_main_window() {
        assert!(should_show(true, false, true, None));
        assert!(
            !should_show(true, true, true, None),
            "hidden while the app is in front"
        );
        assert!(
            !should_show(false, false, true, None),
            "only during a session"
        );
        assert!(
            !should_show(true, false, false, None),
            "turned off in settings"
        );
    }

    #[test]
    fn a_manual_choice_wins_for_the_session() {
        assert!(should_show(true, true, true, Some(true)));
        assert!(should_show(true, false, false, Some(true)));
        assert!(!should_show(true, false, true, Some(false)));
        assert!(
            !should_show(false, false, true, Some(true)),
            "never without a session"
        );
    }
}
