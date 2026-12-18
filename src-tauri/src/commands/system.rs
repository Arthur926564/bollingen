//! The app itself: its info, settings, windows, start at login, new versions.

use super::{io_err, CommandResult};
use crate::state::{now_ms, AppState};
use crate::{events, hotkeys};
use bollingen_core::settings::{self, Settings};
use serde::Serialize;
use std::path::PathBuf;
use tauri::{AppHandle, Manager, State};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    version: &'static str,
    data_dir: String,
    dev: bool,
    desktop: crate::desktop::Desktop,
}

#[tauri::command]
pub fn app_info(state: State<'_, AppState>) -> AppInfo {
    AppInfo {
        version: env!("CARGO_PKG_VERSION"),
        data_dir: state.data_dir.display().to_string(),
        dev: state.dev,
        desktop: state.desktop,
    }
}

#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> CommandResult<Settings> {
    Ok(settings::load(state.db().conn())?)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedSettings {
    settings: Settings,
    /// Shortcuts the system refused, e.g. because another app holds them.
    hotkey_errors: Vec<String>,
}

/// Change only the fields in `patch` (plan 2.10): screens never write back a copy of the
/// whole settings, so none undoes another's change.
#[tauri::command]
pub fn settings_update(
    app: AppHandle,
    state: State<'_, AppState>,
    patch: serde_json::Map<String, serde_json::Value>,
) -> CommandResult<SavedSettings> {
    let saved = settings::update(&mut state.db(), &patch, now_ms())?;
    let hotkey_errors = hotkeys::apply(&app, &saved);
    events::changed(&app, "settings");
    Ok(SavedSettings {
        settings: saved,
        hotkey_errors,
    })
}

#[tauri::command]
pub fn mini_toggle(app: AppHandle) -> bool {
    let shown = crate::mini::toggle(&app);
    events::changed(&app, "mini");
    shown
}

#[tauri::command]
pub fn mini_visible(app: AppHandle) -> bool {
    crate::mini::is_visible(&app)
}

/// From the mini window: bring the main window to the front.
#[tauri::command]
pub fn show_main(app: AppHandle) {
    crate::actions::show_window(&app);
    crate::mini::set_main_focused(&app, true);
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Autostart {
    enabled: bool,
    path: String,
}

fn autostart_file(app: &AppHandle, state: &AppState) -> CommandResult<PathBuf> {
    let config = app.path().config_dir().map_err(io_err)?;
    Ok(crate::autostart::path(&config, state.dev))
}

/// Whether Bollingen starts at login (D31): the autostart entry is the setting.
// Off the main thread: it reads or writes files, or every row (plan 2.1).
#[tauri::command(async)]
pub fn autostart_get(app: AppHandle, state: State<'_, AppState>) -> CommandResult<Autostart> {
    let file = autostart_file(&app, &state)?;
    Ok(Autostart {
        enabled: crate::autostart::SUPPORTED && crate::autostart::is_enabled(&file),
        path: file.display().to_string(),
    })
}

// Off the main thread: it reads or writes files, or every row (plan 2.1).
#[tauri::command(async)]
pub fn autostart_set(
    app: AppHandle,
    state: State<'_, AppState>,
    enabled: bool,
) -> CommandResult<Autostart> {
    if !crate::autostart::SUPPORTED {
        return Err(io_err("Start at login isn't available on this system yet."));
    }
    let file = autostart_file(&app, &state)?;
    let program = crate::autostart::program().map_err(io_err)?;
    crate::autostart::set(&file, &program, state.dev, enabled).map_err(io_err)?;
    autostart_get(app, state)
}

const RELEASES_URL: &str = "https://github.com/Arthur926564/bollingen/releases";

/// Opens the Releases page in the browser, on macOS and Windows (D35). The app makes no
/// network requests itself; on Linux the package manager brings new versions.
// async: off the main thread, since on macOS it waits for `open`.
#[tauri::command(async)]
pub fn open_releases() -> CommandResult<()> {
    // Full paths, not whatever PATH finds; never through a shell or `cmd /c start`.
    let program: PathBuf = if cfg!(target_os = "macos") {
        "/usr/bin/open".into()
    } else if cfg!(windows) {
        let root = std::env::var_os("SystemRoot").unwrap_or_else(|| r"C:\Windows".into());
        PathBuf::from(root).join("explorer.exe")
    } else {
        return Err(
            bollingen_core::Error::conflict("Your package manager brings new versions.").into(),
        );
    };
    let mut child = std::process::Command::new(program)
        .arg(RELEASES_URL)
        .spawn()
        .map_err(io_err)?;
    if cfg!(target_os = "macos") {
        // `open` returns at once, and its status means something (no browser, say).
        let status = child.wait().map_err(io_err)?;
        if !status.success() {
            return Err(io_err(format!("open failed ({status}).")));
        }
    } else {
        // Reap it later: explorer.exe exits with 1 even when it worked.
        std::thread::spawn(move || child.wait());
    }
    Ok(())
}
