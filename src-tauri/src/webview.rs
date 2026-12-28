//! Windows without WebView2, which shows every window of the app (D54). The installer fetches it;
//! the Store's copy can't, and would otherwise not open and say nothing.

use crate::{alert, releases};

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
    if alert::ask(TEXT) {
        if let Some(browser) = releases::opener() {
            if let Err(e) = releases::open(browser, DOWNLOAD) {
                eprintln!("could not open the download page: {e}");
            }
        }
    }
    false
}
