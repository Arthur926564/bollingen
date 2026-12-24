//! The environment variables Bollingen reads, all for tests and development. This file is
//! the only place the shell reads them (a test checks), and `VARS` is the only list of them:
//! a test writes it into `docs/development.md`.
//!
//! Variables that aren't Bollingen's own (`APPIMAGE`, `SystemRoot`, the desktop's) are read
//! where they are used.

use std::ffi::OsString;
use std::path::PathBuf;

/// The list exists for the doc; the app reads through the functions below.
#[cfg(test)]
pub struct Var {
    pub name: &'static str,
    /// Who reads it: `app` (the shell) or `e2e` (the test harness).
    pub read_by: &'static str,
    pub purpose: &'static str,
}

const DATA_DIR: &str = "BOLLINGEN_DATA_DIR";
const FAKE_NOW: &str = "BOLLINGEN_FAKE_NOW";
const FAKE_PLATFORM: &str = "BOLLINGEN_FAKE_PLATFORM";
const BLOCKER: &str = "BOLLINGEN_BLOCKER";
// The helper is Linux-only.
#[cfg(any(test, target_os = "linux"))]
const BLOCKD_SOCKET: &str = "BOLLINGEN_BLOCKD_SOCKET";
const BLOCK_LEASE_SECS: &str = "BOLLINGEN_BLOCK_LEASE_SECS";
#[cfg(any(test, target_os = "linux"))]
const BLOCKD_UNIT_DIR: &str = "BOLLINGEN_BLOCKD_UNIT_DIR";
const EXPORT_DIR: &str = "BOLLINGEN_EXPORT_DIR";

#[cfg(test)]
pub const VARS: &[Var] = &[
    Var {
        name: DATA_DIR,
        read_by: "app",
        purpose: "the folder for the database, backups and logs, instead of the platform's \
                  data folder.",
    },
    Var {
        name: FAKE_NOW,
        read_by: "app",
        purpose: "epoch ms the app's clock starts at; it still advances.",
    },
    Var {
        name: FAKE_PLATFORM,
        read_by: "app",
        purpose: "`macos`, `windows` or `windows-store`: the pages render as on that system (keys, Settings, \
                  Blocking); the shell still acts as Linux.",
    },
    Var {
        name: BLOCKER,
        read_by: "app",
        purpose: "`dry-run:<file>`: log blocking actions to the file instead of acting (the \
                  e2e default).",
    },
    Var {
        name: BLOCKD_SOCKET,
        read_by: "app",
        purpose: "the socket of a test `bollingen-blockd`, used even in a dry run.",
    },
    Var {
        name: BLOCK_LEASE_SECS,
        read_by: "app",
        purpose: "the lease the app asks that helper for, in seconds (default 90).",
    },
    Var {
        name: BLOCKD_UNIT_DIR,
        read_by: "app",
        purpose: "a folder where a test pretends the helper's unit is installed, so a silent \
                  helper looks off (the Turn on button shows; turning it on is still refused \
                  outside the installed app).",
    },
    Var {
        name: EXPORT_DIR,
        read_by: "app",
        purpose: "where exports go, instead of Downloads.",
    },
    Var {
        name: "BOLLINGEN_BINARY",
        read_by: "e2e",
        purpose: "the binary the e2e tests run (default: the release build).",
    },
];

pub fn data_dir() -> Option<PathBuf> {
    std::env::var_os(DATA_DIR).map(PathBuf::from)
}

pub fn fake_now() -> Option<i64> {
    std::env::var(FAKE_NOW).ok()?.parse().ok()
}

pub fn fake_platform() -> Option<String> {
    std::env::var(FAKE_PLATFORM).ok()
}

/// The raw value: whether it is set at all matters too (`blocker/linux.rs`).
pub fn blocker() -> Option<OsString> {
    std::env::var_os(BLOCKER)
}

/// The log file of `dry-run:<file>`.
pub fn dry_run_log() -> Option<PathBuf> {
    blocker()?
        .to_str()?
        .strip_prefix("dry-run:")
        .map(PathBuf::from)
}

#[cfg(target_os = "linux")]
pub fn blockd_socket() -> Option<OsString> {
    std::env::var_os(BLOCKD_SOCKET)
}

pub fn block_lease_secs() -> Option<u64> {
    std::env::var(BLOCK_LEASE_SECS).ok()?.parse().ok()
}

#[cfg(target_os = "linux")]
pub fn blockd_unit_dir() -> Option<PathBuf> {
    std::env::var_os(BLOCKD_UNIT_DIR).map(PathBuf::from)
}

pub fn export_dir() -> Option<PathBuf> {
    std::env::var_os(EXPORT_DIR).map(PathBuf::from)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::Path;

    const START: &str = "<!-- prettier-ignore-start -->\n<!-- Written by src-tauri/src/env.rs: \
                         edit VARS there, then run cargo test. -->\n";
    const END: &str = "<!-- prettier-ignore-end -->";

    fn wrap(text: &str, first: &str, rest: &str) -> String {
        let mut out = String::new();
        let mut line = first.to_owned();
        for word in text.split_whitespace() {
            if line.len() + 1 + word.len() > 100 && line.len() > rest.len() {
                out += line.trim_end();
                out.push('\n');
                line = rest.to_owned();
            }
            if !line.ends_with(' ') {
                line.push(' ');
            }
            line += word;
        }
        out + line.trim_end() + "\n"
    }

    fn listing() -> String {
        VARS.iter()
            .map(|v| wrap(v.purpose, &format!("- `{}` ({}):", v.name, v.read_by), "  "))
            .collect()
    }

    /// Like the bindings: the test rewrites the doc, and `make check` fails if that changed it.
    #[test]
    fn the_development_doc_lists_every_variable() {
        let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../docs/development.md");
        let doc = std::fs::read_to_string(&path).unwrap();
        let start = doc
            .find(START)
            .expect("the start marker in docs/development.md")
            + START.len();
        let end = start + doc[start..].find(END).expect("the end marker");
        let new = format!("{}{}{}", &doc[..start], listing(), &doc[end..]);
        if new != doc {
            std::fs::write(&path, new).unwrap();
        }
    }

    #[test]
    fn names_are_unique_and_the_apps_own() {
        let mut names: Vec<_> = VARS.iter().map(|v| v.name).collect();
        names.sort_unstable();
        names.dedup();
        assert_eq!(names.len(), VARS.len());
        assert!(VARS.iter().all(|v| v.name.starts_with("BOLLINGEN_")));
        assert!(VARS.iter().all(|v| matches!(v.read_by, "app" | "e2e")));
    }

    fn rust_files(dir: &Path, out: &mut Vec<PathBuf>) {
        for entry in std::fs::read_dir(dir).unwrap() {
            let path = entry.unwrap().path();
            if path.is_dir() {
                rust_files(&path, out);
            } else if path.extension().is_some_and(|e| e == "rs") {
                out.push(path);
            }
        }
    }

    #[test]
    fn no_other_file_reads_a_bollingen_variable() {
        let mut files = Vec::new();
        rust_files(
            &Path::new(env!("CARGO_MANIFEST_DIR")).join("src"),
            &mut files,
        );
        let readers: Vec<_> = files
            .iter()
            .filter(|f| !f.ends_with("env.rs"))
            .filter(|f| std::fs::read_to_string(f).unwrap().contains("\"BOLLINGEN_"))
            .collect();
        assert!(readers.is_empty(), "read it through env.rs: {readers:?}");
    }
}
