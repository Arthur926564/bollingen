//! GTK draws the lists and menus that open over the page, light or dark as the desktop asks.
//! This has it follow the theme chosen in Settings instead (D66). Linux only.

use std::sync::atomic::{AtomicBool, Ordering};

use bollingen_core::settings::{self, Theme};
use gtk::prelude::GtkSettingsExt;
use tauri::{AppHandle, Manager};

use crate::state::AppState;

/// Whether the desktop asks for dark, which is what "System" shows. Kept in `AppState`:
/// `apply` writes over the one place GTK has for it.
#[derive(Debug, Default)]
pub struct DesktopDark(AtomicBool);

/// What GTK would draw now. On the main thread, like all of GTK.
pub fn gtk_is_dark() -> bool {
    gtk::Settings::default().is_some_and(|s| s.is_gtk_application_prefer_dark_theme())
}

/// Once the windows exist. Creating one asks the desktop, whose "no preference" counts as light,
/// also where GTK's own file asks for dark: `dark_before` is what GTK said until then.
pub fn start(app: &AppHandle, dark_before: bool) {
    desktop_changed(app, dark_before || gtk_is_dark());
}

pub fn desktop_changed(app: &AppHandle, dark: bool) {
    if let Some(state) = app.try_state::<AppState>() {
        state.desktop_dark.0.store(dark, Ordering::Relaxed);
        apply(app);
    }
}

/// After every change of the settings, and whenever the desktop has set GTK to its own theme.
pub fn apply(app: &AppHandle) {
    let state = app.state::<AppState>();
    let Ok(settings) = settings::load(state.db().conn()) else {
        return;
    };
    let dark = match settings.theme {
        Theme::Light => false,
        Theme::Dark => true,
        Theme::System => state.desktop_dark.0.load(Ordering::Relaxed),
    };
    let _ = app.run_on_main_thread(move || {
        if let Some(gtk) = gtk::Settings::default() {
            gtk.set_gtk_application_prefer_dark_theme(dark);
        }
    });
}
