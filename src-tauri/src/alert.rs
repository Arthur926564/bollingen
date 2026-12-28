//! A box of the system's own, for when the app has no window to say something in.

/// Shows `text` until it is closed. On the main thread, once Tauri is being set up (GTK runs).
#[cfg(target_os = "linux")]
pub fn error(text: &str) {
    use gtk::prelude::*;
    let dialog = gtk::MessageDialog::new(
        None::<&gtk::Window>,
        gtk::DialogFlags::empty(),
        gtk::MessageType::Error,
        gtk::ButtonsType::Close,
        text,
    );
    dialog.set_title("Bollingen");
    dialog.run();
}

/// Shows `text` until it is closed. The text is an argument, so nothing in it is a command.
#[cfg(target_os = "macos")]
pub fn error(text: &str) {
    let script =
        "on run argv\ndisplay alert \"Bollingen\" message (item 1 of argv) as critical\nend";
    let shown = std::process::Command::new("/usr/bin/osascript")
        .args(["-e", script, text])
        .status();
    if let Err(e) = shown {
        crate::log::error(&format!("could not show it: {e}"));
    }
}

#[cfg(windows)]
pub use windows::{ask, error};

#[cfg(windows)]
mod windows {
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        MessageBoxW, IDYES, MB_ICONERROR, MB_ICONINFORMATION, MB_OK, MB_SETFOREGROUND, MB_YESNO,
        MESSAGEBOX_RESULT, MESSAGEBOX_STYLE,
    };

    /// Shows `text` until it is closed.
    pub fn error(text: &str) {
        show(text, MB_OK | MB_ICONERROR);
    }

    /// Whether the answer is Yes.
    pub fn ask(text: &str) -> bool {
        show(text, MB_YESNO | MB_ICONINFORMATION) == IDYES
    }

    fn show(text: &str, style: MESSAGEBOX_STYLE) -> MESSAGEBOX_RESULT {
        let wide = |s: &str| s.encode_utf16().chain([0]).collect::<Vec<u16>>();
        let (text, title) = (wide(text), wide("Bollingen"));
        // SAFETY: both strings end with a zero and outlive the call; no owner window is allowed.
        unsafe {
            MessageBoxW(
                std::ptr::null_mut(),
                text.as_ptr(),
                title.as_ptr(),
                style | MB_SETFOREGROUND,
            )
        }
    }
}
