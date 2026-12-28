mod actions;
mod alert;
mod autostart;
mod blocker;
mod commands;
mod desktop;
mod env;
mod events;
mod export;
mod handover;
mod hotkeys;
#[cfg(test)]
mod layout_tests;
mod log;
mod mini;
mod releases;
mod state;
mod store;
#[cfg(target_os = "linux")]
mod theme;
mod ticker;
mod tray;
#[cfg(windows)]
mod webview;

use tauri::{Manager, WebviewWindowBuilder, WindowEvent};

use actions::Action;

/// Tells every window which system it runs on before its page loads, so the first paint
/// already shows the right keys (D35). Read by `src/lib/platform.ts`.
/// `BOLLINGEN_FAKE_PLATFORM` (macos, windows, windows-store) lets e2e tests show those screens on Linux;
/// only the page changes, not what the shell does.
fn platform_script() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    let fake = env::fake_platform();
    let platform = match fake.as_deref() {
        Some(p @ ("linux" | "macos" | "windows")) => p,
        // The Store's copy is told apart by `app_info`.
        Some("windows-store") => "windows",
        _ => std::env::consts::OS,
    };
    tauri::plugin::Builder::new("platform")
        .js_init_script(format!("window.__BOLLINGEN_PLATFORM__ = {platform:?};"))
        .build()
}

/// What the person reads when the database, or the folder it is in, can't be opened.
fn cannot_open(why: &(dyn std::error::Error + 'static), app: &tauri::AppHandle) -> String {
    let folder = state::data_dir(app).map_or_else(|e| e.to_string(), |d| d.display().to_string());
    let full = why
        .downcast_ref::<bollingen_core::Error>()
        .is_some_and(bollingen_core::Error::maybe_full_disk);
    let advice = if full {
        "The disk may be full: make some room, then start Bollingen again.\n\n"
    } else {
        ""
    };
    format!(
        "Bollingen can't open your notebook, so it didn't start.\n\n\
         {why}\n\n{advice}Your data is in this folder:\n{folder}"
    )
}

pub fn run() {
    // Changes the environment, so before the handover: its D-Bus connection starts threads.
    let desktop = desktop::Desktop::current();
    desktop::apply_rendering_workaround(desktop);
    let context = tauri::generate_context!();
    let args: Vec<String> = std::env::args().collect();
    if handover::to_running_app(&context.config().identifier, &args) {
        return;
    }
    #[cfg(windows)]
    if !webview::ready() {
        return;
    }
    log::log_panics();
    tauri::Builder::default()
        // Must be first: a second launch `handover` missed hands its arguments over and exits.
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
            let state = match state::AppState::open(app.handle(), desktop) {
                Ok(state) => state,
                Err(e) => {
                    // Handed to Tauri, the error would end in a panic that nobody sees.
                    log::error(&format!("could not open the data: {e}"));
                    alert::error(&cannot_open(e.as_ref(), app.handle()));
                    std::process::exit(1);
                }
            };
            let settings = bollingen_core::settings::load(state.db().conn())?;
            app.manage(state);
            #[cfg(target_os = "linux")]
            let dark_before = theme::gtk_is_dark();
            // Only now (`"create": false` in tauri.conf.json): its page asks for the data at
            // once, and on Windows creating it already lets a second launch in.
            for window in app.config().app.windows.clone() {
                WebviewWindowBuilder::from_config(app.handle(), &window)?.build()?;
            }
            // Recover a session interrupted by a crash before anything is displayed.
            ticker::step(app.handle());
            for failure in hotkeys::apply(app.handle(), &settings) {
                crate::log::error(&format!("shortcut not registered: {failure}"));
            }
            if let Err(e) = mini::create(app.handle()) {
                crate::log::error(&format!("mini window unavailable: {e}"));
            }
            #[cfg(target_os = "linux")]
            theme::start(app.handle(), dark_before);
            if let Err(e) = tray::create(app.handle()) {
                crate::log::error(&format!("tray unavailable: {e}"));
            }
            ticker::spawn(app.handle().clone());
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
                // The desktop's: every window hears it, and GTK has already followed.
                #[cfg(target_os = "linux")]
                WindowEvent::ThemeChanged(theme) if window.label() == "main" => {
                    theme::desktop_changed(app, *theme == tauri::Theme::Dark);
                }
                _ => {}
            }
        })
        .invoke_handler(commands::handlers!())
        .build(context)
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
