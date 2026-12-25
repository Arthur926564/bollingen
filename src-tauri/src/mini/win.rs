//! The mini window on Windows: where it is, moving it, and showing it without taking the
//! keyboard from the app in front.

use tauri::{AppHandle, Manager, PhysicalPosition, WebviewWindow};
use windows_sys::Win32::Foundation::HWND;
use windows_sys::Win32::UI::WindowsAndMessaging::{
    GetForegroundWindow, GetWindowLongPtrW, SetWindowLongPtrW, ShowWindow, GWL_EXSTYLE, SW_HIDE,
    SW_SHOWNOACTIVATE, WS_EX_APPWINDOW, WS_EX_TOOLWINDOW,
};

use super::place::{place_of, spot, Area, Place, Screen};
use super::{with, LABEL};
use crate::state::AppState;

/// Kept in this computer's data folder, not in the database: it means nothing on another one.
const FILE: &str = "mini-window.json";

#[derive(Debug, Default)]
pub struct Desk {
    /// Where you left it. Read once.
    place: Option<Place>,
    /// While you drag it: where you hold it, as a share of its width and height. Its size in
    /// pixels changes on the way to a screen with another zoom.
    held: Option<(f64, f64)>,
}

/// tao shows every window with `SW_SHOW`, which activates it. So both ways go through Win32
/// here, and never through tao, whose own idea of "visible" then stays at hidden.
pub fn show(window: &WebviewWindow, show: bool) {
    let Ok(hwnd) = window.hwnd() else {
        return;
    };
    let hwnd: HWND = hwnd.0;
    // SAFETY: the window lives as long as the app, and these calls take any window handle.
    unsafe {
        if show {
            // A tool window isn't listed in Alt+Tab. Each time: tao writes styles anew.
            let style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
            let tool = (style & !(WS_EX_APPWINDOW as isize)) | WS_EX_TOOLWINDOW as isize;
            SetWindowLongPtrW(hwnd, GWL_EXSTYLE, tool);
        }
        ShowWindow(hwnd, if show { SW_SHOWNOACTIVATE } else { SW_HIDE });
    }
}

pub fn in_front(window: &WebviewWindow) -> bool {
    // SAFETY: no arguments; the handle is only compared.
    let front = unsafe { GetForegroundWindow() };
    window.hwnd().is_ok_and(|h| std::ptr::eq(h.0, front))
}

/// The part of it you see. Its frame has borders you don't.
fn area(window: &WebviewWindow) -> tauri::Result<Area> {
    let (at, size) = (window.inner_position()?, window.inner_size()?);
    Ok(Area {
        x: at.x,
        y: at.y,
        w: size.width.try_into().unwrap_or(i32::MAX),
        h: size.height.try_into().unwrap_or(i32::MAX),
    })
}

/// Put what you see of it at (`x`, `y`).
fn put(window: &WebviewWindow, x: i32, y: i32) -> tauri::Result<()> {
    let (outer, inner) = (window.outer_position()?, window.inner_position()?);
    window.set_position(PhysicalPosition::new(
        x - (inner.x - outer.x),
        y - (inner.y - outer.y),
    ))
}

/// The screens, and which one Bollingen is on: the main one when that can't be told, as when
/// it is minimised.
fn screens(app: &AppHandle) -> tauri::Result<(Vec<Screen>, usize)> {
    let monitors = app.available_monitors()?;
    let main = app.get_webview_window("main");
    let on = main
        .filter(|w| !w.is_minimized().unwrap_or(true))
        .and_then(|w| w.current_monitor().ok().flatten())
        .or(app.primary_monitor()?);
    let here = on.and_then(|m| monitors.iter().position(|o| o.name() == m.name()));
    let screens = monitors.iter().map(|m| {
        let work = m.work_area();
        Screen {
            name: m.name().cloned().unwrap_or_default(),
            work: Area {
                x: work.position.x,
                y: work.position.y,
                w: work.size.width.try_into().unwrap_or(i32::MAX),
                h: work.size.height.try_into().unwrap_or(i32::MAX),
            },
            zoom: m.scale_factor(),
        }
    });
    Ok((screens.collect(), here.unwrap_or(0)))
}

/// Where you left it, wholly on a screen that is there. Not while you drag it.
pub fn settle(app: &AppHandle, window: &WebviewWindow) {
    if with(app, |m| m.desk.held.is_some()).unwrap_or(true) {
        return;
    }
    if let Err(e) = try_settle(app, window) {
        crate::log::error(&format!("mini window not placed: {e}"));
    }
}

fn try_settle(app: &AppHandle, window: &WebviewWindow) -> tauri::Result<()> {
    let known = with(app, |m| m.desk.place.clone()).flatten();
    let place = known.unwrap_or_else(|| {
        let file = app.state::<AppState>().data_dir.join(FILE);
        let read = std::fs::read(file).ok();
        let place: Place = read
            .and_then(|b| serde_json::from_slice(&b).ok())
            .unwrap_or_default();
        with(app, |m| m.desk.place = Some(place.clone()));
        place
    });
    let (screens, here) = screens(app)?;
    let Some(to) = spot(&place, &screens, here) else {
        return Ok(());
    };
    // Its size follows the zoom of the screen it lands on, and its borders with it: a second
    // look puts that right.
    for _ in 0..2 {
        let at = area(window)?;
        if (at.x, at.y) == (to.x, to.y) {
            break;
        }
        put(window, to.x, to.y)?;
    }
    Ok(())
}

pub fn drag_start(app: &AppHandle) -> tauri::Result<()> {
    let Some(window) = app.get_webview_window(LABEL) else {
        return Ok(());
    };
    let (at, cursor) = (area(&window)?, app.cursor_position()?);
    let share = |cursor: f64, at: i32, size: i32| {
        ((cursor - f64::from(at)) / f64::from(size.max(1))).clamp(0.0, 1.0)
    };
    let held = (share(cursor.x, at.x, at.w), share(cursor.y, at.y, at.h));
    with(app, |m| m.desk.held = Some(held));
    Ok(())
}

/// Bring it under the cursor again. Nothing once the drag has ended.
pub fn drag_move(app: &AppHandle) -> tauri::Result<()> {
    let held = with(app, |m| m.desk.held).flatten();
    let (Some(window), Some((x, y))) = (app.get_webview_window(LABEL), held) else {
        return Ok(());
    };
    let (at, cursor) = (area(&window)?, app.cursor_position()?);
    let to = |cursor: f64, held: f64, size: i32| (cursor - held * f64::from(size)).round() as i32;
    put(&window, to(cursor.x, x, at.w), to(cursor.y, y, at.h))
}

/// Remember where it is now, and bring it back if part of it is off the screen.
pub fn drag_end(app: &AppHandle) {
    let held = with(app, |m| m.desk.held.take()).flatten();
    let (Some(window), Some(_)) = (app.get_webview_window(LABEL), held) else {
        return;
    };
    let now = area(&window).and_then(|at| Ok(place_of(at, &screens(app)?.0)));
    let Ok(Some(place)) = now else {
        return;
    };
    let file = app.state::<AppState>().data_dir.join(FILE);
    let saved = serde_json::to_vec(&place).map_err(std::io::Error::from);
    if let Err(e) = saved.and_then(|json| std::fs::write(file, json)) {
        crate::log::error(&format!("the mini window's place isn't remembered: {e}"));
    }
    with(app, |m| m.desk.place = Some(place));
    settle(app, &window);
}
