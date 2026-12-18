//! Which desktop Bollingen runs on, and what that changes (D30).
//!
//! Detected from the session, not the toolkit: someone forcing `GDK_BACKEND=x11` on a
//! Wayland session runs under XWayland, where shortcut grabs and "keep above" still fail.

use serde::Serialize;
use ts_rs::TS;

// Renamed in TypeScript: core has a `Session` (a focus session).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, rename = "DesktopSession")]
pub enum Session {
    X11,
    Wayland,
    Unknown,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, rename = "DesktopName")]
pub enum Name {
    Gnome,
    Kde,
    Hyprland,
    Sway,
    Other,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[ts(export)]
pub struct Desktop {
    pub session: Session,
    pub name: Name,
}

impl Desktop {
    /// From environment variables; `var` is `std::env::var` outside tests.
    pub fn detect(var: impl Fn(&str) -> Option<String>) -> Self {
        let set = |k: &str| var(k).is_some_and(|v| !v.is_empty());
        let session = match var("XDG_SESSION_TYPE").as_deref() {
            Some("wayland") => Session::Wayland,
            Some("x11") => Session::X11,
            _ if set("WAYLAND_DISPLAY") => Session::Wayland,
            _ if set("DISPLAY") => Session::X11,
            _ => Session::Unknown,
        };
        // "ubuntu:GNOME", "KDE", "Hyprland", "sway": a colon-separated list.
        let current = var("XDG_CURRENT_DESKTOP")
            .unwrap_or_default()
            .to_lowercase();
        let has = |name: &str| current.split(':').any(|d| d == name);
        let name = if set("HYPRLAND_INSTANCE_SIGNATURE") || has("hyprland") {
            Name::Hyprland
        } else if set("SWAYSOCK") || has("sway") {
            Name::Sway
        } else if has("kde") {
            Name::Kde
        } else if has("gnome") {
            Name::Gnome
        } else {
            Name::Other
        };
        Self { session, name }
    }

    pub fn current() -> Self {
        Self::detect(|k| std::env::var(k).ok())
    }

    pub fn wayland(self) -> bool {
        self.session == Session::Wayland
    }

    /// Wayland lets only Hyprland keep the mini window on top without a rule, so a new
    /// database elsewhere on Wayland starts with the mini window off.
    pub fn mini_on_by_default(self) -> bool {
        !self.wayland() || self.name == Name::Hyprland
    }

    /// WebKit's DMA-BUF renderer draws a blank window with NVIDIA's driver under Wayland.
    pub fn needs_dmabuf_workaround(self, nvidia: bool, already_set: bool) -> bool {
        self.wayland() && nvidia && !already_set
    }
}

/// NVIDIA's own kernel module (proprietary or open), not nouveau. Linux only.
pub fn nvidia_driver_loaded() -> bool {
    cfg!(target_os = "linux") && std::path::Path::new("/sys/module/nvidia").exists()
}

/// Called first thing, before WebKit reads its environment.
pub fn apply_rendering_workaround(desktop: Desktop) {
    const VAR: &str = "WEBKIT_DISABLE_DMABUF_RENDERER";
    if desktop.needs_dmabuf_workaround(nvidia_driver_loaded(), std::env::var_os(VAR).is_some()) {
        // No other thread runs yet.
        std::env::set_var(VAR, "1");
    }
}

/// Whether a tray icon can be seen. Wayland has no XEmbed tray, so it takes a
/// StatusNotifier host (Waybar, KDE, GNOME's AppIndicator extension); on X11, assume yes.
pub fn tray_visible(desktop: Desktop) -> bool {
    !desktop.wayland() || status_notifier_host()
}

#[cfg(not(target_os = "linux"))]
fn status_notifier_host() -> bool {
    false
}

#[cfg(target_os = "linux")]
fn status_notifier_host() -> bool {
    let ask = || -> zbus::Result<bool> {
        let conn = zbus::blocking::Connection::session()?;
        let dbus = zbus::blocking::fdo::DBusProxy::new(&conn)?;
        Ok(dbus.name_has_owner("org.kde.StatusNotifierWatcher".try_into()?)?)
    };
    ask().unwrap_or(false)
}

/// What closing the main window does.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Close {
    /// Into the tray, where the app is still in reach.
    Hide,
    /// No tray to come back from: stay in the taskbar so the session can't get lost.
    Minimize,
    /// No tray and nothing running: quit, like any other app.
    Quit,
}

pub fn on_close(tray: bool, session_open: bool) -> Close {
    match (tray, session_open) {
        (true, _) => Close::Hide,
        (false, true) => Close::Minimize,
        (false, false) => Close::Quit,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn env(pairs: &[(&str, &str)]) -> Desktop {
        let pairs: Vec<(String, String)> = pairs
            .iter()
            .map(|(k, v)| (k.to_string(), v.to_string()))
            .collect();
        Desktop::detect(|k| {
            pairs
                .iter()
                .find(|(key, _)| key == k)
                .map(|(_, v)| v.clone())
        })
    }

    #[test]
    fn detects_the_session_and_desktop() {
        let ubuntu = env(&[
            ("XDG_SESSION_TYPE", "wayland"),
            ("XDG_CURRENT_DESKTOP", "ubuntu:GNOME"),
        ]);
        assert_eq!(ubuntu.session, Session::Wayland);
        assert_eq!(ubuntu.name, Name::Gnome);
        let hypr = env(&[
            ("WAYLAND_DISPLAY", "wayland-1"),
            ("HYPRLAND_INSTANCE_SIGNATURE", "abc"),
        ]);
        assert_eq!(
            (hypr.session, hypr.name),
            (Session::Wayland, Name::Hyprland)
        );
        let kde_x11 = env(&[("XDG_SESSION_TYPE", "x11"), ("XDG_CURRENT_DESKTOP", "KDE")]);
        assert_eq!((kde_x11.session, kde_x11.name), (Session::X11, Name::Kde));
        assert_eq!(env(&[("SWAYSOCK", "/run/sway")]).name, Name::Sway);
        let xfce = env(&[("DISPLAY", ":0"), ("XDG_CURRENT_DESKTOP", "XFCE")]);
        assert_eq!((xfce.session, xfce.name), (Session::X11, Name::Other));
        assert_eq!(env(&[]).session, Session::Unknown);
    }

    #[test]
    fn forcing_x11_inside_wayland_still_counts_as_wayland() {
        let d = env(&[
            ("XDG_SESSION_TYPE", "wayland"),
            ("DISPLAY", ":1"),
            ("GDK_BACKEND", "x11"),
        ]);
        assert!(d.wayland());
    }

    #[test]
    fn mini_window_starts_off_only_on_wayland_outside_hyprland() {
        let wl = |name| Desktop {
            session: Session::Wayland,
            name,
        };
        assert!(wl(Name::Hyprland).mini_on_by_default());
        for name in [Name::Gnome, Name::Kde, Name::Sway, Name::Other] {
            assert!(!wl(name).mini_on_by_default(), "{name:?}");
        }
        let x11 = Desktop {
            session: Session::X11,
            name: Name::Gnome,
        };
        assert!(x11.mini_on_by_default());
    }

    #[test]
    fn rendering_workaround_only_for_nvidia_on_wayland() {
        let wl = Desktop {
            session: Session::Wayland,
            name: Name::Kde,
        };
        let x11 = Desktop {
            session: Session::X11,
            name: Name::Kde,
        };
        assert!(wl.needs_dmabuf_workaround(true, false));
        assert!(!wl.needs_dmabuf_workaround(false, false));
        assert!(
            !wl.needs_dmabuf_workaround(true, true),
            "the user's value wins"
        );
        assert!(!x11.needs_dmabuf_workaround(true, false));
    }

    #[test]
    fn closing_never_loses_a_running_session() {
        assert_eq!(on_close(true, true), Close::Hide);
        assert_eq!(on_close(true, false), Close::Hide);
        assert_eq!(on_close(false, true), Close::Minimize);
        assert_eq!(on_close(false, false), Close::Quit);
    }
}
