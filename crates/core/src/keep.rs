//! Keeping the notebook safe (D57): a copy each day the app runs, and what to open when the
//! database is found damaged.

use std::fs;
use std::path::{Path, PathBuf};

use chrono::NaiveDate;
use rusqlite::{Connection, ErrorCode};
use serde::Serialize;
use ts_rs::TS;

use crate::db::{make_private, prune_backups, Db};
use crate::{transfer, Error, Result};

const DAILY: &str = "daily-";

/// The database was damaged, and a copy was opened in its place.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct Recovered {
    /// The day the copy was made.
    pub day: String,
    /// Where the damaged file was put. It is never deleted.
    pub damaged: String,
}

/// Copy the database into `backups`, once per `day`, and keep the newest `KEEP_BACKUPS`. Says
/// whether it made one: there is none of a notebook with nothing in it, which must not push
/// out the copies of a full one.
///
/// # Errors
///
/// `Storage` if the database can't be read, as when it is damaged; `Io` if the copy can't be
/// written. The older copies are then left alone.
pub fn daily_copy(db: &Db, backups: &Path, day: NaiveDate) -> Result<bool> {
    let target = backups.join(format!("{DAILY}{day}.db"));
    if target.exists() || is_blank(db.conn())? {
        return Ok(false);
    }
    // Under another name until it is whole: a copy cut short must not pass for today's.
    let unfinished = backups.join("unfinished.db");
    let io = |e: std::io::Error| Error::io(format!("Could not keep today's copy: {e}"));
    if unfinished.exists() {
        fs::remove_file(&unfinished).map_err(io)?;
    }
    transfer::backup(db, &unfinished)?;
    fs::rename(&unfinished, &target).map_err(io)?;
    // Housekeeping: the copy is made.
    let _ = prune_backups(backups, DAILY, &target);
    Ok(true)
}

/// Neither a session nor a plan yet.
fn is_blank(conn: &Connection) -> Result<bool> {
    Ok(conn.query_row(
        "SELECT NOT EXISTS (SELECT 1 FROM sessions) AND NOT EXISTS (SELECT 1 FROM plan_blocks)",
        [],
        |r| r.get(0),
    )?)
}

/// Open the database at `path`. If it is damaged, put it aside and open the newest good daily
/// copy instead; with no such copy, whatever `Db::open` makes of the file.
///
/// # Errors
///
/// Those of `Db::open`; `Io` if the copy can't be put in place, and the file is then untouched.
pub fn open(path: &Path, now: i64) -> Result<(Db, Option<Recovered>)> {
    let recovered = if path.exists() && is_damaged(path) {
        recover(path, now)?
    } else {
        None
    };
    Ok((Db::open(path, now)?, recovered))
}

fn recover(path: &Path, now: i64) -> Result<Option<Recovered>> {
    let io = |e: std::io::Error| Error::io(format!("Could not put a copy in place: {e}"));
    let dir = path.parent().unwrap_or(Path::new("."));
    let restoring = dir.join("restoring.db");
    for (day, copy) in daily_copies(&dir.join("backups")) {
        // Checked where it will be used: a copy can be damaged too.
        fs::copy(&copy, &restoring).map_err(io)?;
        if is_damaged(&restoring) {
            fs::remove_file(&restoring).map_err(io)?;
            continue;
        }
        make_private(&restoring).map_err(io)?;
        fs::OpenOptions::new()
            .write(true)
            .open(&restoring)
            .and_then(|f| f.sync_all())
            .map_err(io)?;

        let aside = dir.join(format!("damaged-{}.db", now.max(0) / 1000));
        // SQLite's own files go first: left behind, they would be applied to the copy.
        for end in ["-wal", "-shm"] {
            let from = with_end(path, end);
            if from.exists() {
                fs::rename(from, with_end(&aside, end)).map_err(io)?;
            }
        }
        // A copy, so that there is a database at `path` at every moment. A disk that can't read
        // the file to the end can still rename it.
        fs::copy(path, &aside)
            .and_then(|_| make_private(&aside))
            .or_else(|_| fs::rename(path, &aside))
            .map_err(io)?;
        fs::rename(&restoring, path).map_err(io)?;
        return Ok(Some(Recovered {
            day,
            damaged: aside.display().to_string(),
        }));
    }
    Ok(None)
}

fn with_end(path: &Path, end: &str) -> PathBuf {
    let mut name = path.as_os_str().to_owned();
    name.push(end);
    name.into()
}

/// The daily copies with their day, newest first.
#[expect(
    clippy::disallowed_methods,
    reason = "the copies are the database's own files, made here"
)]
fn daily_copies(backups: &Path) -> Vec<(String, PathBuf)> {
    let Ok(files) = fs::read_dir(backups) else {
        return Vec::new();
    };
    let mut copies: Vec<_> = files
        .filter_map(|f| {
            let path = f.ok()?.path();
            let day = path.file_name()?.to_str()?.strip_prefix(DAILY)?;
            let day = day.strip_suffix(".db")?.to_owned();
            day.parse::<NaiveDate>().ok()?;
            Some((day, path))
        })
        .collect();
    copies.sort();
    copies.reverse();
    copies
}

/// Whether `SQLite` finds the file itself broken. Anything else that keeps it from being read
/// (no permission, in use, saved by a newer version) is not damage: `Db::open` says what it is.
fn is_damaged(path: &Path) -> bool {
    // Cut to nothing, as a power cut can leave it. `SQLite` would take it for a new database.
    if fs::metadata(path).is_ok_and(|m| m.len() == 0) {
        return true;
    }
    match check(path) {
        // It also reports values a constraint wouldn't allow: odd, but all there. Broken pages
        // are named by the tree they are in.
        Ok(lines) => lines
            .iter()
            .flat_map(|l| l.lines())
            .any(|l| l.starts_with("Tree ")),
        Err(e) => matches!(
            e.sqlite_error_code(),
            Some(ErrorCode::DatabaseCorrupt | ErrorCode::NotADatabase)
        ),
    }
}

fn check(path: &Path) -> rusqlite::Result<Vec<String>> {
    let conn = Connection::open(path)?;
    conn.busy_timeout(std::time::Duration::from_secs(5))?;
    let mut stmt = conn.prepare("PRAGMA quick_check")?;
    let lines = stmt.query_map([], |r| r.get(0))?.collect();
    lines
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::KEEP_BACKUPS;
    use crate::sessions::{self, NewSession};
    use chrono_tz::Europe::Zurich;

    const NOW: i64 = 1_766_500_000_000;

    struct Home {
        dir: tempfile::TempDir,
    }
    impl Home {
        fn new() -> Self {
            let dir = tempfile::tempdir().unwrap();
            Self { dir }
        }
        fn db(&self) -> PathBuf {
            self.dir.path().join("deepwork.db")
        }
        fn backups(&self) -> PathBuf {
            self.dir.path().join("backups")
        }
        fn copy(&self, day: &str) -> PathBuf {
            self.backups().join(format!("daily-{day}.db"))
        }
        fn files(&self) -> Vec<String> {
            names(self.dir.path())
        }
    }
    #[expect(clippy::disallowed_methods, reason = "a test looks at the files left")]
    fn names(dir: &Path) -> Vec<String> {
        let mut all: Vec<String> = fs::read_dir(dir)
            .unwrap()
            .map(|e| e.unwrap().file_name().into_string().unwrap())
            .collect();
        all.sort();
        all
    }
    fn day(s: &str) -> NaiveDate {
        s.parse().unwrap()
    }
    fn work(db: &mut Db, intention: &str, now: i64) {
        let new = NewSession {
            intention: intention.into(),
            planned_minutes: 50,
            ..NewSession::default()
        };
        sessions::start(db, new, now, &Zurich).unwrap();
        sessions::end(db, false, now + 60_000).unwrap();
    }
    fn intentions(db: &Db) -> Vec<String> {
        let mut stmt = db
            .conn()
            .prepare("SELECT intention FROM sessions ORDER BY started_at")
            .unwrap();
        let all = stmt.query_map([], |r| r.get(0)).unwrap();
        all.map(std::result::Result::unwrap).collect()
    }
    /// Two days of work, each copied, then the file closed.
    fn two_days(home: &Home) {
        let (mut db, recovered) = open(&home.db(), NOW).unwrap();
        assert_eq!(recovered, None);
        work(&mut db, "Lemma 4", NOW);
        assert!(daily_copy(&db, &home.backups(), day("2026-12-23")).unwrap());
        work(&mut db, "Lemma 5", NOW + 600_000);
        assert!(daily_copy(&db, &home.backups(), day("2026-12-24")).unwrap());
        work(&mut db, "After the copy", NOW + 1_200_000);
    }
    /// Overwrite everything after the first page, as a failing disk might.
    fn break_pages(path: &Path) {
        let mut bytes = fs::read(path).unwrap();
        bytes[4096..].fill(0x5a);
        fs::write(path, bytes).unwrap();
    }

    #[test]
    fn one_copy_a_day_and_the_newest_few_are_kept() {
        let home = Home::new();
        let mut db = Db::open(&home.db(), NOW).unwrap();
        assert!(!daily_copy(&db, &home.backups(), day("2026-12-01")).unwrap());
        assert!(!home.backups().exists(), "nothing worth a copy yet");
        work(&mut db, "Lemma 4", NOW);
        for d in 1..=8 {
            let today = day(&format!("2026-12-0{d}"));
            assert!(daily_copy(&db, &home.backups(), today).unwrap());
            assert!(!daily_copy(&db, &home.backups(), today).unwrap());
        }
        let left = names(&home.backups());
        assert_eq!(left.len(), KEEP_BACKUPS);
        assert_eq!(left[0], "daily-2026-12-04.db");
    }

    #[test]
    fn a_copy_cut_short_is_made_again() {
        let home = Home::new();
        let mut db = Db::open(&home.db(), NOW).unwrap();
        work(&mut db, "Lemma 4", NOW);
        fs::create_dir_all(home.backups()).unwrap();
        fs::write(home.backups().join("unfinished.db"), "half").unwrap();
        assert!(daily_copy(&db, &home.backups(), day("2026-12-24")).unwrap());
        assert_eq!(names(&home.backups()), ["daily-2026-12-24.db"]);
    }

    #[test]
    fn a_healthy_database_is_left_alone() {
        let home = Home::new();
        two_days(&home);
        let (db, recovered) = open(&home.db(), NOW).unwrap();
        assert_eq!(recovered, None);
        assert_eq!(intentions(&db).len(), 3);
        assert!(!home.files().iter().any(|f| f.starts_with("damaged")));
    }

    #[test]
    fn a_damaged_database_is_put_aside_and_the_newest_copy_opened() {
        type Damage = fn(&Path);
        let ways: [(&str, Damage); 4] = [
            ("broken pages", break_pages),
            ("not a database", |p| {
                fs::write(p, "x".repeat(9000)).unwrap()
            }),
            ("emptied", |p| fs::write(p, "").unwrap()),
            ("cut short", |p| {
                let bytes = fs::read(p).unwrap();
                fs::write(p, &bytes[..bytes.len() / 2]).unwrap();
            }),
        ];
        for (way, damage) in ways {
            let home = Home::new();
            two_days(&home);
            damage(&home.db());
            let broken = fs::read(home.db()).unwrap();
            // Left by a crash: they belong to the damaged file, not to the copy.
            fs::write(with_end(&home.db(), "-wal"), "old").unwrap();
            let (mut db, recovered) = open(&home.db(), NOW).unwrap();
            let recovered = recovered.expect(way);
            assert_eq!(recovered.day, "2026-12-24", "{way}");
            assert_eq!(intentions(&db), ["Lemma 4", "Lemma 5"], "{way}");
            assert_eq!(fs::read(&recovered.damaged).unwrap(), broken, "{way}");
            assert!(!home.files().contains(&"restoring.db".to_owned()));
            // It is an ordinary database again, and the copy it came from is still there.
            work(&mut db, "Lemma 6", NOW + 1_800_000);
            drop(db);
            let (db, again) = open(&home.db(), NOW).unwrap();
            assert_eq!(again, None, "{way}");
            assert_eq!(intentions(&db).len(), 3, "{way}");
            assert!(home.copy("2026-12-24").exists());
        }
    }

    #[test]
    fn a_damaged_copy_is_passed_over() {
        let home = Home::new();
        two_days(&home);
        break_pages(&home.db());
        break_pages(&home.copy("2026-12-24"));
        let (db, recovered) = open(&home.db(), NOW).unwrap();
        assert_eq!(recovered.unwrap().day, "2026-12-23");
        assert_eq!(intentions(&db), ["Lemma 4"]);
    }

    #[test]
    fn without_a_good_copy_the_damaged_file_stays_where_it_is() {
        let home = Home::new();
        fs::write(home.db(), "x".repeat(9000)).unwrap();
        assert!(open(&home.db(), NOW).is_err());
        assert_eq!(fs::read(home.db()).unwrap().len(), 9000);
        assert!(!home.files().iter().any(|f| f.starts_with("damaged")));
    }

    #[test]
    fn a_damaged_database_makes_no_copy_and_pushes_none_out() {
        let home = Home::new();
        two_days(&home);
        break_pages(&home.db());
        let conn = Connection::open(home.db()).unwrap();
        assert!(daily_copy(&Db { conn }, &home.backups(), day("2026-12-25")).is_err());
        let left = names(&home.backups());
        assert!(left.contains(&"daily-2026-12-23.db".to_owned()));
        assert!(!left.contains(&"daily-2026-12-25.db".to_owned()));
    }

    #[test]
    fn odd_values_are_not_damage() {
        let home = Home::new();
        two_days(&home);
        let conn = Connection::open(home.db()).unwrap();
        conn.execute_batch(
            "CREATE TABLE odd (n INTEGER CHECK (n > 0));
             PRAGMA ignore_check_constraints = 1;
             INSERT INTO odd VALUES (-1);",
        )
        .unwrap();
        drop(conn);
        assert_ne!(check(&home.db()).unwrap(), ["ok"]);
        assert!(!is_damaged(&home.db()));
    }
}
