//! Where exports go, and how they are written: private, into the first folder that takes
//! them.

use crate::state::AppState;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

pub(crate) fn stamp() -> String {
    chrono::Local::now().format("%Y-%m-%d-%H%M%S").to_string()
}

/// Where exports go, in order: `BOLLINGEN_EXPORT_DIR` (tests), else Downloads, else the data
/// folder. On macOS and Windows the data folder also comes after Downloads, for when the
/// system refuses access to it (macOS asks the user first; D34). Never in the Store's copy, where
/// uninstalling deletes that folder and the export with it (D54).
pub(crate) fn export_dirs(app: &AppHandle, state: &AppState) -> Vec<PathBuf> {
    let fallback = state.data_dir.join("exports");
    let first = crate::env::export_dir().or_else(|| app.path().download_dir().ok());
    match first {
        first if crate::store::app_id().is_some() => first.into_iter().collect(),
        Some(dir) if cfg!(any(target_os = "macos", windows)) => vec![dir, fallback],
        Some(dir) => vec![dir],
        None => vec![fallback],
    }
}

/// Runs `write` in each folder until one isn't refused. Any other error is final.
pub(crate) fn first_permitted<T>(
    dirs: &[PathBuf],
    write: impl Fn(&Path) -> std::io::Result<T>,
) -> std::io::Result<T> {
    let mut refused = None;
    for dir in dirs {
        match write(dir) {
            Err(e) if e.kind() == std::io::ErrorKind::PermissionDenied => refused = Some(e),
            other => return other,
        }
    }
    Err(refused.unwrap_or_else(|| std::io::Error::other("no folder to export to")))
}

/// Writes a text file that only its owner can read, in place of one of that name. Where it went.
pub(crate) fn write_text(dirs: &[PathBuf], name: &str, text: &str) -> std::io::Result<PathBuf> {
    first_permitted(dirs, |dir| {
        std::fs::create_dir_all(dir)?;
        let path = dir.join(name);
        std::fs::write(&path, text)?;
        private(&path);
        Ok(path)
    })
}

/// Owner-only, where the folder's file system has Unix modes. On a FAT or NTFS drive chmod is
/// refused: the export is still written, and must not be retried in another folder.
pub(crate) fn private(path: &Path) {
    let _ = bollingen_core::db::make_private(path);
}

#[cfg(test)]
mod tests {
    use super::first_permitted;
    use std::io::{Error, ErrorKind};
    use std::path::PathBuf;

    #[test]
    fn a_refused_folder_falls_back_to_the_next() {
        let dirs = [PathBuf::from("downloads"), PathBuf::from("data")];
        let write = |dir: &std::path::Path| match dir.to_str() {
            Some("downloads") => Err(Error::from(ErrorKind::PermissionDenied)),
            _ => Ok(dir.to_owned()),
        };
        assert_eq!(
            first_permitted(&dirs, write).unwrap(),
            PathBuf::from("data")
        );
    }

    #[test]
    fn other_errors_stop_at_the_first_folder() {
        let dirs = [PathBuf::from("downloads"), PathBuf::from("data")];
        let full = |_: &std::path::Path| -> std::io::Result<()> { Err(Error::other("disk full")) };
        assert_eq!(
            first_permitted(&dirs, full).unwrap_err().to_string(),
            "disk full"
        );
        let refused = |_: &std::path::Path| -> std::io::Result<()> {
            Err(Error::from(ErrorKind::PermissionDenied))
        };
        let e = first_permitted(&dirs, refused).unwrap_err();
        assert_eq!(e.kind(), ErrorKind::PermissionDenied);
    }
}
