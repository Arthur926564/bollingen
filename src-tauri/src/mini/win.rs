//! Showing the mini window on Windows without taking the keyboard from the app in front.
//!
//! tao shows every window with `SW_SHOW`, which activates it. So both ways go through Win32
//! here, and never through tao, whose own idea of "visible" then stays at hidden.

use tauri::WebviewWindow;
use windows_sys::Win32::Foundation::HWND;
use windows_sys::Win32::UI::WindowsAndMessaging::{
    GetWindowLongPtrW, SetWindowLongPtrW, ShowWindow, GWL_EXSTYLE, SW_HIDE, SW_SHOWNOACTIVATE,
    WS_EX_APPWINDOW, WS_EX_TOOLWINDOW,
};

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
