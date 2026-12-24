//! Windows without WebView2, which shows every window of the app (D54). The installer fetches it;
//! the Store's copy can't, and would otherwise not open and say nothing.

use windows_sys::Win32::UI::WindowsAndMessaging::{
    MessageBoxW, IDYES, MB_ICONINFORMATION, MB_SETFOREGROUND, MB_YESNO,
};

use crate::releases;

/// Microsoft's page for people, not developers.
const DOWNLOAD: &str = "https://developer.microsoft.com/microsoft-edge/webview2/consumer/";
const TEXT: &str = "Bollingen needs Microsoft Edge WebView2 to show its window, and this computer \
                    doesn't have it. It is free and comes from Microsoft.\n\nOpen the download page \
                    now? Once WebView2 is installed, start Bollingen again.";

/// Whether the app can go on. If not, the person has been told why and offered the download.
pub fn ready() -> bool {
    let Err(e) = tauri::webview_version() else {
        return true;
    };
    eprintln!("no WebView2: {e}");
    if ask(TEXT) {
        if let Some(browser) = releases::opener() {
            if let Err(e) = releases::open(browser, DOWNLOAD) {
                eprintln!("could not open the download page: {e}");
            }
        }
    }
    false
}

/// A plain Windows box with Yes and No: the app has no window of its own to ask in.
fn ask(text: &str) -> bool {
    let wide = |s: &str| s.encode_utf16().chain([0]).collect::<Vec<u16>>();
    let (text, title) = (wide(text), wide("Bollingen"));
    // SAFETY: both strings end with a zero and outlive the call; no owner window is allowed.
    let answer = unsafe {
        MessageBoxW(
            std::ptr::null_mut(),
            text.as_ptr(),
            title.as_ptr(),
            MB_YESNO | MB_ICONINFORMATION | MB_SETFOREGROUND,
        )
    };
    answer == IDYES
}
