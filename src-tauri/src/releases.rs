//! The Releases page, opened in the browser on macOS and Windows (D35).

use std::io;
use std::path::PathBuf;

pub const URL: &str = "https://github.com/Arthur926564/bollingen/releases";

/// The program that opens a link, by its full path: never whatever PATH finds, never through a
/// shell or `cmd /c start`. `None` on Linux, where the package manager brings new versions.
pub fn opener() -> Option<PathBuf> {
    if cfg!(target_os = "macos") {
        Some("/usr/bin/open".into())
    } else if cfg!(windows) {
        let root = std::env::var_os("SystemRoot").unwrap_or_else(|| r"C:\Windows".into());
        Some(PathBuf::from(root).join("explorer.exe"))
    } else {
        None
    }
}

/// Opens `url`, always one of the app's own, with `program`, from `opener`.
pub fn open(program: PathBuf, url: &str) -> io::Result<()> {
    let mut child = std::process::Command::new(program).arg(url).spawn()?;
    if cfg!(target_os = "macos") {
        // `open` returns at once, and its status means something (no browser, say).
        let status = child.wait()?;
        if !status.success() {
            return Err(io::Error::other(format!("open failed ({status}).")));
        }
    } else {
        // Reap it later: explorer.exe exits with 1 even when it worked.
        std::thread::spawn(move || child.wait());
    }
    Ok(())
}
