mod actions;
mod autostart;
mod blocker;
mod commands;
mod desktop;
mod events;
mod export;
mod hotkeys;
#[cfg(test)]
mod layout_tests;
mod log;
mod mini;
mod releases;
mod state;
mod ticker;
mod tray;

use tauri::{Manager, WindowEvent};

use actions::Action;

/// Tells every window which system it runs on before its page loads, so the first paint
/// already shows the right keys (D35). Read by `src/lib/platform.ts`.
/// `BOLLINGEN_FAKE_PLATFORM` (macos, windows) lets e2e tests show those screens on Linux;
/// only the page changes, not what the shell does.
fn platform_script() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    let fake = std::env::var("BOLLINGEN_FAKE_PLATFORM").ok();
    let platform = match fake.as_deref() {
        Some(p @ ("linux" | "macos" | "windows")) => p,
        _ => std::env::consts::OS,
    };
    tauri::plugin::Builder::new("platform")
        .js_init_script(format!("window.__BOLLINGEN_PLATFORM__ = {platform:?};"))
        .build()
}

pub fn run() {
    let desktop = desktop::Desktop::current();
    desktop::apply_rendering_workaround(desktop);
    log::log_panics();
    tauri::Builder::default()
        // Must be first: a second launch hands its arguments to the running app and exits.
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            // A login start while the app already runs (an autostart entry next to a
            // compositor's exec) leaves it as it is.
            if args.iter().any(|a| a == autostart::BACKGROUND_FLAG) {
                return;
            }
            actions::run(app, Action::from_args(&args).unwrap_or(Action::Show));
        }))
        .plugin(platform_script())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_notification::init())
        .setup(move |app| {
            let state = state::AppState::open(app.handle(), desktop)?;
            let settings = bollingen_core::settings::load(state.db().conn())?;
            app.manage(state);
            // Recover a session interrupted by a crash before anything is displayed.
            ticker::step(app.handle());
            for failure in hotkeys::apply(app.handle(), &settings) {
                crate::log::error(&format!("shortcut not registered: {failure}"));
            }
            if let Err(e) = mini::create(app.handle()) {
                crate::log::error(&format!("mini window unavailable: {e}"));
            }
            if let Err(e) = tray::create(app.handle()) {
                crate::log::error(&format!("tray unavailable: {e}"));
            }
            ticker::spawn(app.handle().clone());
            let args: Vec<String> = std::env::args().collect();
            // The window starts hidden (tauri.conf.json) so a login start never flashes.
            if let Some(main) = app.get_webview_window("main") {
                if !args.iter().any(|a| a == autostart::BACKGROUND_FLAG) {
                    main.show()?;
                } else if !(app.tray_by_id("main").is_some() && desktop::tray_visible(desktop)) {
                    // No tray to open it from: wait in the taskbar instead.
                    main.show()?;
                    main.minimize()?;
                }
            }
            if let Some(action) = Action::from_args(&args) {
                actions::run(app.handle(), action);
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            let app = window.app_handle();
            match event {
                WindowEvent::CloseRequested { api, .. } if window.label() == mini::LABEL => {
                    api.prevent_close();
                    mini::hide_for_session(app);
                }
                // Closing hides to the tray, where the session keeps running; with no tray
                // to come back from, it must not vanish (D30).
                WindowEvent::CloseRequested { api, .. } => {
                    let Some(state) = app.try_state::<state::AppState>() else {
                        return;
                    };
                    let tray =
                        app.tray_by_id("main").is_some() && desktop::tray_visible(state.desktop);
                    let open = matches!(
                        bollingen_core::sessions::current(&state.db(), state::now_ms()),
                        Ok(Some(_))
                    );
                    match desktop::on_close(tray, open) {
                        desktop::Close::Hide => {
                            api.prevent_close();
                            let _ = window.hide();
                            mini::set_main_focused(app, false);
                        }
                        desktop::Close::Minimize => {
                            api.prevent_close();
                            let _ = window.minimize();
                            mini::set_main_focused(app, false);
                        }
                        desktop::Close::Quit => {
                            api.prevent_close();
                            app.exit(0);
                        }
                    }
                }
                WindowEvent::Focused(focused) if window.label() == "main" => {
                    mini::set_main_focused(app, *focused);
                }
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::app_info,
            commands::get_settings,
            commands::settings_update,
            commands::session_current,
            commands::session_start,
            commands::session_pause,
            commands::session_resume,
            commands::session_end,
            commands::session_log,
            commands::session_awaiting_log,
            commands::session_recent,
            commands::session_delete,
            commands::distraction_record,
            commands::focus_context,
            commands::session_pause_note,
            commands::scoreboard_load,
            commands::goal_set,
            commands::goal_history,
            commands::target_set,
            commands::plan_load,
            commands::plan_save,
            commands::plan_replan,
            commands::plan_start_block,
            commands::plan_add_block,
            commands::plan_remove_block,
            commands::calendar_list,
            commands::calendar_preview,
            commands::calendar_import,
            commands::calendar_remove,
            commands::recurring_list,
            commands::recurring_create,
            commands::recurring_update,
            commands::recurring_stop,
            commands::shutdown_state,
            commands::shutdown_check,
            commands::shutdown_complete,
            commands::shutdown_reopen,
            commands::shutdown_set_items,
            commands::review_load,
            commands::review_save,
            commands::blocking_status,
            commands::helper_enable,
            commands::blocklist_list,
            commands::blocklist_add,
            commands::blocklist_set_enabled,
            commands::blocklist_remove,
            commands::data_export_json,
            commands::data_export_csv,
            commands::data_import_json,
            commands::mini_toggle,
            commands::mini_visible,
            commands::show_main,
            commands::open_releases,
            commands::autostart_get,
            commands::autostart_set,
        ])
        .build(tauri::generate_context!())
        .expect("error while building Bollingen")
        .run(|app, event| match event {
            // Never leave sites blocked behind us (the helper's lease is the backstop).
            tauri::RunEvent::Exit => {
                if let Some(state) = app.try_state::<state::AppState>() {
                    state.blocker().shutdown();
                }
            }
            // macOS: a click on the Dock icon brings back the main window, even when only the
            // mini window is showing.
            #[cfg(target_os = "macos")]
            tauri::RunEvent::Reopen { .. } => actions::show_window(app),
            _ => {}
        });
}
