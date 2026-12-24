//! A second launch (`bollingen --toggle` from a compositor's shortcut) hands its arguments to the
//! running app and exits.
//!
//! The single-instance plugin does the same, but only once GTK and the shortcuts' X11 thread are
//! starting: its `exit` then races them, and now and then the process crashed after handing over
//! (3 launches in 3,908, plan 5.8). So on Linux we ask first, before any of that exists. It also
//! makes a shortcut quicker. When nobody answers, the app starts as usual, and the plugin still
//! settles two launches at the same instant.

/// Whether a running app took `args`: then this process has nothing left to do.
#[cfg(target_os = "linux")]
pub fn to_running_app(identifier: &str, args: &[String]) -> bool {
    let (name, path) = address(identifier);
    let cwd = std::env::current_dir().unwrap_or_default();
    let call = || -> zbus::Result<()> {
        zbus::blocking::Connection::session()?.call_method(
            Some(name.as_str()),
            path.as_str(),
            Some("org.SingleInstance.DBus"),
            "ExecuteCallback",
            &(args, cwd.to_string_lossy().as_ref()),
        )?;
        Ok(())
    };
    call().is_ok()
}

#[cfg(not(target_os = "linux"))]
pub fn to_running_app(_identifier: &str, _args: &[String]) -> bool {
    false
}

/// Where the plugin (2.x) listens. If a later version moves, nobody answers here and the plugin
/// does the handing over again, as it did before.
#[cfg(target_os = "linux")]
fn address(identifier: &str) -> (String, String) {
    let name = format!("{identifier}.SingleInstance");
    let path = format!("/{}", name.replace('.', "/").replace('-', "_"));
    (name, path)
}

#[cfg(all(test, target_os = "linux"))]
mod tests {
    #[test]
    fn the_address_is_the_plugins() {
        assert_eq!(
            super::address("local.deepwork.app.dev"),
            (
                "local.deepwork.app.dev.SingleInstance".into(),
                "/local/deepwork/app/dev/SingleInstance".into()
            )
        );
    }
}
