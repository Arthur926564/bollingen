//! The app itself: its info, settings, windows, start at login, new versions.

use super::{io_err, CommandResult};
use crate::events::Topic;
use crate::state::{now_ms, AppState};
use crate::{hotkeys, releases};
use bollingen_core::keep::{self, Recovered};
use bollingen_core::settings::{self, Settings};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use tauri::{AppHandle, Manager, State};
use ts_rs::TS;

#[derive(Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct AppInfo {
    version: &'static str,
    data_dir: String,
    dev: bool,
    /// From the Microsoft Store: it updates the app, and uninstalling deletes the data.
    store: bool,
    desktop: crate::desktop::Desktop,
    /// The database was found damaged and a copy opened, which the user hasn't seen yet.
    recovered: Option<Recovered>,
}

#[tauri::command]
pub fn app_info(state: State<'_, AppState>) -> AppInfo {
    AppInfo {
        version: env!("CARGO_PKG_VERSION"),
        data_dir: state.data_dir.display().to_string(),
        dev: state.dev,
        store: crate::store::app_id().is_some()
            || crate::env::fake_platform().as_deref() == Some("windows-store"),
        desktop: state.desktop,
        recovered: keep::unseen(&state.data_dir),
    }
}

/// The user dismissed the notice that a copy was opened.
#[tauri::command]
pub fn recovery_seen(state: State<'_, AppState>) -> CommandResult<()> {
    Ok(keep::seen(&state.data_dir)?)
}

#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> CommandResult<Settings> {
    Ok(settings::load(state.db().conn())?)
}

#[derive(Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct SavedSettings {
    settings: Settings,
    /// Shortcuts the system refused, e.g. because another app holds them.
    hotkey_errors: Vec<String>,
}

/// Some of the settings, by their camelCase names: what `settings_update` changes.
#[derive(Deserialize)]
pub struct SettingsPatch(serde_json::Map<String, serde_json::Value>);

/// `Partial<Settings>` in TypeScript. Written by hand: ts-rs's `#[ts(type)]` would name it but
/// not import `Settings`, which `visit_generics` does here (it is how fields' types are
/// imported).
impl TS for SettingsPatch {
    type WithoutGenerics = Self;
    type OptionInnerType = Self;

    fn name(cfg: &ts_rs::Config) -> String {
        format!("Partial<{}>", Settings::name(cfg))
    }

    fn inline(cfg: &ts_rs::Config) -> String {
        Self::name(cfg)
    }

    fn visit_generics(v: &mut impl ts_rs::TypeVisitor)
    where
        Self: 'static,
    {
        v.visit::<Settings>();
    }
}

/// Change only the fields in `patch` (plan 2.10): screens never write back a copy of the
/// whole settings, so none undoes another's change.
#[tauri::command]
pub fn settings_update(
    app: AppHandle,
    state: State<'_, AppState>,
    patch: SettingsPatch,
) -> CommandResult<SavedSettings> {
    let saved = state.write(&app, &[Topic::Settings], |db| {
        settings::update(db, &patch.0, now_ms())
    })?;
    let hotkey_errors = hotkeys::apply(&app, &saved);
    Ok(SavedSettings {
        settings: saved,
        hotkey_errors,
    })
}

#[tauri::command]
pub fn mini_toggle(app: AppHandle) -> bool {
    crate::mini::toggle(&app)
}

#[tauri::command]
pub fn mini_visible(app: AppHandle) -> bool {
    crate::mini::is_visible(&app)
}

/// The mini window's own ×: away until the session ends, or you ask for it again.
#[tauri::command]
pub fn mini_hide(app: AppHandle) {
    crate::mini::hide_for_session(&app);
    // Its row reads Show or Hide mini window.
    crate::tray::refresh(&app);
}

/// The mini window is being dragged: start, each move, end (`mini::drag_start`).
#[tauri::command]
pub fn mini_drag_start(app: AppHandle, x: f64, y: f64) -> CommandResult<()> {
    crate::mini::drag_start(&app, (x, y)).map_err(io_err)
}

#[tauri::command]
pub fn mini_drag_move(app: AppHandle) -> CommandResult<()> {
    crate::mini::drag_move(&app).map_err(io_err)
}

#[tauri::command]
pub fn mini_drag_end(app: AppHandle) {
    crate::mini::drag_end(&app);
}

/// From the mini window: bring the main window to the front.
#[tauri::command]
pub fn show_main(app: AppHandle) {
    crate::actions::show_window(&app);
    crate::mini::set_main_focused(&app, true);
}

#[derive(Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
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

/// Opens the Releases page in the browser, on macOS and Windows (D35). The app makes no
/// network requests itself; on Linux the package manager brings new versions.
// async: off the main thread, since on macOS it waits for `open`.
#[tauri::command(async)]
pub fn open_releases() -> CommandResult<()> {
    let Some(program) = releases::opener() else {
        return Err(
            bollingen_core::Error::conflict("Your package manager brings new versions.").into(),
        );
    };
    releases::open(program, releases::URL).map_err(io_err)
}

include!(concat!(env!("OUT_DIR"), "/contract_system.rs"));
