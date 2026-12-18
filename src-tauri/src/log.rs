//! Errors the app can't show anywhere else. Always on stderr; on macOS and Windows, where a
//! desktop app has no visible stderr, also in `bollingen.log` in the data folder (D34).
//!
//! Users attach this file to bug reports: write what failed and why, never what they wrote
//! (intentions, notes, block titles, calendar contents).

use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};

/// Over this size the file becomes `bollingen.log.1`, replacing the previous one.
const CAP_BYTES: u64 = 1024 * 1024;
const FILE_NAME: &str = "bollingen.log";

/// Global, not in `AppState`: the panic hook writes here, and a panic can come before
/// `AppState` exists or from a thread without the `AppHandle`.
static FILE: OnceLock<Mutex<PathBuf>> = OnceLock::new();

/// Start writing to the data folder. Does nothing on Linux, where stderr is enough.
pub fn init(data_dir: &Path) {
    if cfg!(any(target_os = "macos", windows)) {
        let _ = FILE.set(Mutex::new(data_dir.join(FILE_NAME)));
    }
}

pub fn error(message: &str) {
    eprintln!("{message}");
    if let Some(file) = FILE.get() {
        to_file(&file.lock().unwrap_or_else(|e| e.into_inner()), message);
    }
}

/// Panics go to the file too: a failed start (the database won't open) ends in one, and
/// is the case the file is most needed for. stderr still gets the usual message.
pub fn log_panics() {
    let previous = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        // try_lock: the panic may have happened while this thread held the lock.
        if let Some(Ok(path)) = FILE.get().map(Mutex::try_lock) {
            to_file(&path, &format!("panic: {info}"));
        }
        previous(info);
    }));
}

fn to_file(path: &Path, message: &str) {
    let line = format!("{} {message}\n", chrono::Local::now().to_rfc3339());
    // Nowhere left to report a failure to write the log.
    let _ = append(path, &line, CAP_BYTES);
}

fn append(path: &Path, line: &str, cap: u64) -> std::io::Result<()> {
    if std::fs::metadata(path).is_ok_and(|m| m.len() + line.len() as u64 > cap) {
        let mut old = path.as_os_str().to_owned();
        old.push(".1");
        std::fs::rename(path, old)?;
    }
    std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(path)?
        .write_all(line.as_bytes())
}

#[cfg(test)]
mod tests {
    use super::append;

    #[test]
    fn appends_then_rotates_at_the_cap() {
        let dir = std::env::temp_dir().join(format!("bollingen-log-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("bollingen.log");
        append(&path, "one\n", 10).unwrap();
        append(&path, "two\n", 10).unwrap();
        assert_eq!(std::fs::read_to_string(&path).unwrap(), "one\ntwo\n");
        // A third line would pass 10 bytes: the file moves to .1 and starts again.
        append(&path, "three\n", 10).unwrap();
        assert_eq!(std::fs::read_to_string(&path).unwrap(), "three\n");
        let old = dir.join("bollingen.log.1");
        assert_eq!(std::fs::read_to_string(&old).unwrap(), "one\ntwo\n");
        // Rotating again replaces the previous .1.
        append(&path, "four plus\n", 10).unwrap();
        assert_eq!(std::fs::read_to_string(&old).unwrap(), "three\n");
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
