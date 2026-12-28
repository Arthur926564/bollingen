use rusqlite::ErrorCode;
use rusqlite_migration::Error as MigrationError;
use serde::Serialize;
use ts_rs::TS;

/// What went wrong, for the page to choose what to say or suggest. Core errors give the first
/// five; the shell adds the rest, for turning the blocking helper on.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub enum ErrorKind {
    /// The database failed.
    Storage,
    /// The input or a file's contents.
    Invalid,
    /// It can't be done in the current state.
    Conflict,
    NotFound,
    /// Reading or writing a file failed (disk full, permission).
    Io,
    /// No password given for the helper.
    Auth,
    /// The helper's command failed.
    Failed,
    /// The helper didn't start.
    Start,
    /// Already waiting for the password.
    Busy,
    /// A bug.
    Internal,
}

/// Errors surfaced by the core. `kind` is stable and safe for the UI to switch on.
#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("database error: {0}")]
    Db(#[from] rusqlite::Error),
    #[error("migration error: {0}")]
    Migration(#[from] rusqlite_migration::Error),
    #[error("invalid data: {0}")]
    Json(#[from] serde_json::Error),
    #[error("{0}")]
    Invalid(String),
    #[error("{0}")]
    Conflict(String),
    /// The table that no longer has the row.
    #[error("{} is no longer there. It may have been deleted, or replaced by an import.", noun(.0))]
    NotFound(&'static str),
    #[error("{0}")]
    Io(String),
}

/// What a row of `table` is to the user.
fn noun(table: &str) -> &'static str {
    match table {
        "sessions" | "session_pauses" => "That session",
        "distractions" => "That urge",
        "plan_blocks" => "That block",
        "plan_revisions" => "That plan",
        "recurring_blocks" => "That weekly repeat",
        "calendars" => "That timetable",
        "calendar_events" => "That event",
        "blocklist" => "That blocklist entry",
        "shutdown_items" => "That step",
        "goals" => "That goal",
        "week_targets" => "That target",
        "weekly_reviews" => "That review",
        _ => "That",
    }
}

impl Error {
    #[must_use]
    pub fn kind(&self) -> ErrorKind {
        match self {
            Error::Db(_) | Error::Migration(_) => ErrorKind::Storage,
            Error::Json(_) | Error::Invalid(_) => ErrorKind::Invalid,
            Error::Conflict(_) => ErrorKind::Conflict,
            Error::NotFound(_) => ErrorKind::NotFound,
            Error::Io(_) => ErrorKind::Io,
        }
    }

    /// Whether `SQLite` couldn't write, as on a full disk. Only opening the database writes a
    /// file beside it, and `SQLite` calls that failure a "disk I/O error".
    #[must_use]
    pub fn maybe_full_disk(&self) -> bool {
        let (Error::Db(e) | Error::Migration(MigrationError::RusqliteError { err: e, .. })) = self
        else {
            return false;
        };
        let code = e.sqlite_error_code();
        matches!(code, Some(ErrorCode::DiskFull | ErrorCode::SystemIoFailure))
    }

    /// A file couldn't be read or written; `msg` says which and why.
    pub fn io(msg: impl Into<String>) -> Self {
        Error::Io(msg.into())
    }

    pub fn invalid(msg: impl Into<String>) -> Self {
        Error::Invalid(msg.into())
    }

    pub fn conflict(msg: impl Into<String>) -> Self {
        Error::Conflict(msg.into())
    }
}

pub type Result<T> = std::result::Result<T, Error>;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_disk_that_may_be_full_is_told_from_other_trouble() {
        let sqlite = |code| rusqlite::Error::SqliteFailure(rusqlite::ffi::Error::new(code), None);
        for code in [
            rusqlite::ffi::SQLITE_FULL,
            rusqlite::ffi::SQLITE_IOERR_SHMSIZE,
        ] {
            assert!(Error::Db(sqlite(code)).maybe_full_disk());
            let query = String::new();
            let err = sqlite(code);
            let migration = MigrationError::RusqliteError { query, err };
            assert!(Error::Migration(migration).maybe_full_disk());
        }
        assert!(!Error::Db(sqlite(rusqlite::ffi::SQLITE_CANTOPEN)).maybe_full_disk());
        assert!(!Error::invalid("a newer version").maybe_full_disk());
    }
}
