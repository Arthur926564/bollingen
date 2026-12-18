//! Tray icon: remaining time in the title and first menu row, start/pause/end controls.

use bollingen_core::sessions::{self, OpenSession, SessionStatus};
use std::sync::Mutex;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Manager, Wry};

use crate::actions::{self, Action};
use crate::events::{self, WindowRequest};
use crate::state::{now_ms, AppState};

const ID: &str = "main";

pub fn clock(ms: i64) -> String {
    let secs = ms.unsigned_abs() / 1000;
    let (h, m, s) = (secs / 3600, secs / 60 % 60, secs % 60);
    let sign = if ms < 0 { "+" } else { "" };
    if h > 0 {
        format!("{sign}{h}:{m:02}:{s:02}")
    } else {
        format!("{sign}{m:02}:{s:02}")
    }
}

/// Title text: remaining time, or overtime prefixed with "+".
pub fn label(open: &OpenSession) -> String {
    let remaining = bollingen_core::sessions::clock::minutes_ms(open.session.planned_minutes)
        .saturating_sub(open.focused_ms);
    // Round up so the display reaches 00:00 exactly when time is up.
    let shown = if remaining > 0 {
        remaining.saturating_add(999)
    } else {
        remaining
    };
    let time = clock(shown);
    match open.session.status {
        SessionStatus::Paused => format!("Paused {time}"),
        _ => time,
    }
}

/// The menu rows that change while a session is open, in menu order: the time, Pause or
/// Resume, the mini window toggle and the distraction count.
pub fn session_texts(open: &OpenSession, mini_visible: bool) -> [String; 4] {
    let toggle = if open.session.status == SessionStatus::Paused {
        "Resume"
    } else {
        "Pause"
    };
    let mini = if mini_visible {
        "Hide mini window"
    } else {
        "Show mini window"
    };
    [
        label(open),
        toggle.to_owned(),
        mini.to_owned(),
        format!("Log distraction ({})", open.distraction_count),
    ]
}

/// The items `refresh` updates in place, and the text each one shows.
struct Rows {
    items: [MenuItem<Wry>; 4],
    texts: [String; 4],
}

/// The menu's current shape: `Some` while a session is open. Rebuilding the menu every
/// second closes or empties it under the pointer on Windows, so it is rebuilt only when the
/// shape changes and otherwise updated row by row (D34).
#[derive(Default)]
pub struct TrayMenu(Mutex<Option<Option<Rows>>>);

fn build_menu(
    app: &AppHandle,
    open: Option<&OpenSession>,
) -> tauri::Result<(Menu<Wry>, Option<Rows>)> {
    let menu = Menu::new(app)?;
    let rows = match open {
        Some(o) => {
            let texts = session_texts(o, crate::mini::is_visible(app));
            let item = |id: &str, text: &str, enabled: bool| {
                MenuItem::with_id(app, id, text, enabled, None::<&str>)
            };
            let items = [
                item("status", &texts[0], false)?,
                item("toggle", &texts[1], true)?,
                item("end", "End session", true)?,
                item("mini", &texts[2], true)?,
                item("distraction", &texts[3], true)?,
            ];
            for i in &items {
                menu.append(i)?;
            }
            let [status, toggle, _end, mini, distraction] = items;
            Some(Rows {
                items: [status, toggle, mini, distraction],
                texts,
            })
        }
        None => {
            menu.append(&MenuItem::with_id(
                app,
                "start",
                "Start session…",
                true,
                None::<&str>,
            )?)?;
            None
        }
    };
    menu.append(&PredefinedMenuItem::separator(app)?)?;
    menu.append(&MenuItem::with_id(
        app,
        "show",
        "Open Bollingen",
        true,
        None::<&str>,
    )?)?;
    menu.append(&MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?)?;
    Ok((menu, rows))
}

pub fn create(app: &AppHandle) -> tauri::Result<()> {
    app.manage(TrayMenu::default());
    let (menu, _) = build_menu(app, None)?;
    let mut builder = TrayIconBuilder::with_id(ID)
        .tooltip(app.package_info().name.clone())
        .menu(&menu)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "start" | "show" => actions::run(app, Action::Show),
            "toggle" => actions::run(app, Action::Toggle),
            "distraction" => actions::run(app, Action::Distraction),
            "mini" => actions::run(app, Action::Mini),
            "end" => {
                // Ending needs the log form, so it happens in the window.
                actions::show_window(app);
                events::request(app, WindowRequest::FocusEnd);
            }
            "quit" => app.exit(0),
            _ => {}
        });
    #[cfg(not(target_os = "macos"))]
    if let Some(icon) = app.default_window_icon().cloned() {
        builder = builder.icon(icon);
    }
    // macOS menu bar: a template image, which the system tints for light and dark bars.
    #[cfg(target_os = "macos")]
    {
        builder = builder
            .icon(tauri::include_image!("icons/tray-template.png"))
            .icon_as_template(true);
    }
    // Windows: a left click opens the app, as other tray apps do; the menu is a right click.
    // (Linux trays send no clicks; macOS shows the menu on any click.)
    #[cfg(windows)]
    {
        use tauri::tray::{MouseButton, MouseButtonState, TrayIconEvent};
        builder = builder
            .show_menu_on_left_click(false)
            .on_tray_icon_event(|tray, event| {
                if let TrayIconEvent::Click {
                    button: MouseButton::Left,
                    button_state: MouseButtonState::Up,
                    ..
                } = event
                {
                    actions::show_window(tray.app_handle());
                }
            });
    }
    builder.build(app)?;
    *app.state::<TrayMenu>()
        .0
        .lock()
        .unwrap_or_else(|e| e.into_inner()) = Some(None);
    refresh(app);
    Ok(())
}

/// Rebuild the menu when its shape changes (a session opens or closes); otherwise set the
/// text of the rows that changed, and nothing else. Runs on the main thread, so only one
/// refresh touches the menu at a time: menu calls from another thread wait for the main
/// thread, which could otherwise be waiting for the lock.
pub fn refresh(app: &AppHandle) {
    let open = sessions::current(&app.state::<AppState>().db(), now_ms())
        .ok()
        .flatten();
    refresh_with(app, open);
}

/// Whether the tray's menu has a session's rows (Pause, End…).
pub fn shows_session(app: &AppHandle) -> bool {
    app.try_state::<TrayMenu>().is_some_and(|m| {
        matches!(
            *m.0.lock().unwrap_or_else(|e| e.into_inner()),
            Some(Some(_))
        )
    })
}

/// `refresh` with the open session already read (the ticker's).
pub fn refresh_with(app: &AppHandle, open: Option<OpenSession>) {
    let handle = app.clone();
    let _ = app.run_on_main_thread(move || refresh_now(&handle, open));
}

fn refresh_now(app: &AppHandle, open: Option<OpenSession>) {
    let Some(tray) = app.tray_by_id(ID) else {
        return;
    };
    let title = open.as_ref().map(label);
    let _ = tray.set_title(title.as_deref());
    let name = app.package_info().name.clone();
    let _ = tray.set_tooltip(Some(title.as_deref().unwrap_or(&name)));

    let Some(menu_state) = app.try_state::<TrayMenu>() else {
        return;
    };
    let mut current = menu_state.0.lock().unwrap_or_else(|e| e.into_inner());
    if let (Some(Some(rows)), Some(o)) = (current.as_mut(), open.as_ref()) {
        let texts = session_texts(o, crate::mini::is_visible(app));
        for ((item, shown), text) in rows.items.iter().zip(rows.texts.iter_mut()).zip(texts) {
            if *shown != text && item.set_text(&text).is_ok() {
                *shown = text;
            }
        }
        return;
    }
    if matches!(current.as_ref(), Some(None)) && open.is_none() {
        return;
    }
    if let Ok((menu, rows)) = build_menu(app, open.as_ref()) {
        if tray.set_menu(Some(menu)).is_ok() {
            *current = Some(rows);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::clock;

    #[test]
    fn clock_format() {
        assert_eq!(clock(0), "00:00");
        assert_eq!(clock(61_000), "01:01");
        assert_eq!(clock(3_725_000), "1:02:05");
        assert_eq!(clock(-5_000), "+00:05");
    }
}
