//! Keeping the notebook safe (D57): a copy each day the app runs, and what to open when the
//! database is found damaged, or gone.

use std::fs;
use std::path::{Path, PathBuf};

use chrono::{DateTime, Days, NaiveDate};
use rusqlite::{Connection, ErrorCode};
use serde::{Deserialize, Serialize};
use ts_rs::TS;

use crate::db::{make_private, Db, KEEP_BACKUPS};
use crate::{transfer, Error, Result};

const DAILY: &str = "daily-";
/// Says that a copy was opened, until the user has seen it: the app may be started at login and
/// quit without its window ever being looked at.
const NOTE: &str = "recovered.json";
/// A copy on its way to being the database.
const RESTORING: &str = "restoring.db";

/// The database was damaged or gone, and a copy was opened in its place.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct Recovered {
    /// The day the copy was made.
    pub day: String,
    /// Where the damaged file was put. It is never deleted. None if there was no file.
    pub damaged: Option<String>,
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
    if backups.join(format!("{DAILY}{day}.db")).exists() {
        return Ok(false);
    }
    copy_again(db, backups, day)
}

/// `daily_copy`, replacing the day's copy if there is one: after an import, which replaces
/// everything that copy holds.
///
/// # Errors
///
/// Those of `daily_copy`.
pub fn copy_again(db: &Db, backups: &Path, day: NaiveDate) -> Result<bool> {
    let target = backups.join(format!("{DAILY}{day}.db"));
    if is_blank(db.conn())? {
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
    for (_, old) in daily_copies(backups, day).into_iter().skip(KEEP_BACKUPS) {
        // Housekeeping: the copy is made.
        let _ = fs::remove_file(old);
    }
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
/// copy instead; the same if it is gone, or the app would start empty and in time replace the
/// copies. With no such copy, whatever `Db::open` makes of the file.
///
/// # Errors
///
/// Those of `Db::open`; `Io` if the copy can't be put in place, as when the disk is full: the
/// file is then still there, to try again.
pub fn open(path: &Path, now: i64) -> Result<(Db, Option<Recovered>)> {
    let dir = path.parent().unwrap_or(Path::new("."));
    let gone = !path.exists();
    if gone && fs::symlink_metadata(path).is_ok() {
        // Not gone: on a disk that isn't there now. A copy in its place would hide it for good.
        return Err(Error::io(format!(
            "{} leads to a place that isn't there. Is its disk connected?",
            path.display()
        )));
    }
    let recovered = if gone || is_damaged(path) {
        recover(path, dir, now)?
    } else {
        None
    };
    Ok((Db::open(path, now)?, recovered))
}

fn in_place(e: std::io::Error) -> Error {
    Error::io(format!("Could not put a copy in place: {e}"))
}

/// The copy opened in place of a damaged database, now or earlier, if the user hasn't said they
/// have seen it.
#[must_use]
pub fn unseen(dir: &Path) -> Option<Recovered> {
    serde_json::from_slice(&fs::read(dir.join(NOTE)).ok()?).ok()
}

/// The user has seen it.
///
/// # Errors
///
/// `Io` if the note can't be removed.
pub fn seen(dir: &Path) -> Result<()> {
    match fs::remove_file(dir.join(NOTE)) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(Error::io(e.to_string())),
        _ => Ok(()),
    }
}

fn recover(path: &Path, dir: &Path, now: i64) -> Result<Option<Recovered>> {
    let restoring = dir.join(RESTORING);
    let gone = !path.exists();
    // A notice nobody has read yet.
    let untold = unseen(dir);
    // A day ahead of UTC, as some time zones are.
    let today = DateTime::from_timestamp_millis(now)
        .unwrap_or_default()
        .date_naive()
        + Days::new(1);
    for (day, copy) in daily_copies(&dir.join("backups"), today) {
        // A copy can be unreadable or damaged too: try the next. Failing to write one is another
        // matter: an older copy, or none, must not be opened because the disk is full.
        let Ok(bytes) = fs::read(&copy) else {
            continue;
        };
        if let Err(e) = write_whole(&restoring, &bytes) {
            let _ = fs::remove_file(&restoring);
            return Err(in_place(e));
        }
        if is_damaged(&restoring) {
            fs::remove_file(&restoring).map_err(in_place)?;
            continue;
        }
        let aside = unused(dir, now);
        let damaged = if gone {
            // Put aside just before the power went, say: where it is must still be told.
            untold.as_ref().and_then(|r| r.damaged.clone())
        } else {
            Some(aside.display().to_string())
        };
        let recovered = Recovered { day, damaged };
        // First, so that no copy is ever opened without a word.
        let note = serde_json::to_vec(&recovered)?;
        let placed =
            write_whole(&dir.join(NOTE), &note).and_then(|()| swap(path, &aside, &restoring));
        if let Err(e) = placed {
            // Nothing changed, so nothing to tell. If the file did go from `path`, the note stays:
            // the next start finds it gone, and tells where it is.
            if gone || path.exists() {
                if untold.is_none() {
                    let _ = seen(dir);
                }
                let _ = fs::remove_file(&restoring);
            }
            return Err(in_place(e));
        }
        return Ok(Some(recovered));
    }
    Ok(None)
}

/// Put `path` aside, if it is there, and `restoring` in its place.
fn swap(path: &Path, aside: &Path, restoring: &Path) -> std::io::Result<()> {
    // SQLite's own files go first: left behind, they would be applied to the copy.
    for end in ["-wal", "-shm"] {
        let from = with_end(path, end);
        if from.exists() {
            fs::rename(from, with_end(aside, end))?;
        }
    }
    // A second name for the file, so that there is a database at `path` at every moment. Some
    // disks (FAT) have no second names: after a power cut here, `open` finds the file gone.
    if path.exists() {
        fs::hard_link(path, aside).or_else(|_| fs::rename(path, aside))?;
    }
    fs::rename(restoring, path).inspect_err(|_| {
        if !path.exists() && aside.exists() {
            let _ = fs::rename(aside, path);
        }
    })
}

/// Written, private and on the disk itself before anything relies on it.
fn write_whole(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    fs::write(path, bytes)?;
    make_private(path)?;
    fs::OpenOptions::new().write(true).open(path)?.sync_all()
}

/// A name no damaged file has yet.
fn unused(dir: &Path, now: i64) -> PathBuf {
    let mut stamp = now.max(0) / 1000;
    loop {
        let name = dir.join(format!("damaged-{stamp}.db"));
        if !name.exists() {
            return name;
        }
        stamp += 1;
    }
}

fn with_end(path: &Path, end: &str) -> PathBuf {
    let mut name = path.as_os_str().to_owned();
    name.push(end);
    name.into()
}

/// The daily copies with their day, newest first. Those dated after `today` come last: the clock
/// was wrong when they were made, and they would pass for the newest for good.
#[expect(
    clippy::disallowed_methods,
    reason = "the copies are the database's own files, made here"
)]
fn daily_copies(backups: &Path, today: NaiveDate) -> Vec<(String, PathBuf)> {
    let Ok(files) = fs::read_dir(backups) else {
        return Vec::new();
    };
    let mut copies: Vec<_> = files
        .filter_map(|f| {
            let path = f.ok()?.path();
            let day = path.file_name()?.to_str()?.strip_prefix(DAILY)?;
            let day = day.strip_suffix(".db")?.to_owned();
            let ahead = day.parse::<NaiveDate>().ok()? > today;
            Some((!ahead, day, path))
        })
        .collect();
    copies.sort();
    copies
        .into_iter()
        .rev()
        .map(|(_, day, path)| (day, path))
        .collect()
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

    const NOW: i64 = 1_798_122_400_000; // 2026-12-24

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
                fs::write(p, "x".repeat(9000)).unwrap();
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
            let (mut db, recovered) = open(&home.db(), NOW).unwrap();
            let recovered = recovered.expect(way);
            assert_eq!(recovered.day, "2026-12-24", "{way}");
            assert_eq!(intentions(&db), ["Lemma 4", "Lemma 5"], "{way}");
            let kept = recovered.damaged.expect(way);
            assert_eq!(fs::read(kept).unwrap(), broken, "{way}");
            assert!(!home.files().contains(&RESTORING.to_owned()));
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
    fn what_a_crash_left_beside_the_damaged_file_is_not_applied_to_the_copy() {
        let home = Home::new();
        two_days(&home);
        let wal = with_end(&home.db(), "-wal");
        let mut db = Db::open(&home.db(), NOW).unwrap();
        work(&mut db, "Only in the log", NOW + 1_800_000);
        let left = fs::read(&wal).unwrap();
        drop(db);
        fs::write(home.db(), "").unwrap();
        fs::write(&wal, &left).unwrap();
        let (db, recovered) = open(&home.db(), NOW).unwrap();
        assert_eq!(intentions(&db), ["Lemma 4", "Lemma 5"]);
        let kept = with_end(Path::new(&recovered.unwrap().damaged.unwrap()), "-wal");
        assert_eq!(fs::read(kept).unwrap(), left);
    }

    #[test]
    fn a_missing_database_is_opened_from_its_newest_copy() {
        let home = Home::new();
        two_days(&home);
        fs::remove_file(home.db()).unwrap();
        // What SQLite left beside it belongs to the file that is gone.
        fs::write(with_end(&home.db(), "-wal"), "stale").unwrap();
        let (db, recovered) = open(&home.db(), NOW).unwrap();
        assert_eq!(intentions(&db), ["Lemma 4", "Lemma 5"]);
        let note = Recovered {
            day: "2026-12-24".into(),
            damaged: None,
        };
        assert_eq!(recovered.as_ref(), Some(&note));
        assert_eq!(unseen(home.dir.path()), recovered);
        assert!(!home.files().contains(&RESTORING.to_owned()));
        drop(db);
        assert_eq!(open(&home.db(), NOW).unwrap().1, None);
    }

    #[test]
    fn a_power_cut_while_a_missing_database_is_replaced_hides_nothing() {
        // The copy is written, but not the notice.
        let home = Home::new();
        two_days(&home);
        fs::remove_file(home.db()).unwrap();
        fs::copy(home.copy("2026-12-24"), home.dir.path().join(RESTORING)).unwrap();
        let (_, recovered) = open(&home.db(), NOW).unwrap();
        assert_eq!(recovered.unwrap().day, "2026-12-24");

        // Both are, but the log of the file that is gone is still there: a real one, which
        // SQLite would apply to the copy.
        let home = Home::new();
        two_days(&home);
        let wal = with_end(&home.db(), "-wal");
        let mut db = Db::open(&home.db(), NOW).unwrap();
        work(&mut db, "Only in the log", NOW + 1_800_000);
        let left = fs::read(&wal).unwrap();
        drop(db);
        fs::remove_file(home.db()).unwrap();
        fs::write(&wal, left).unwrap();
        let dir = home.dir.path();
        fs::copy(home.copy("2026-12-24"), dir.join(RESTORING)).unwrap();
        let note = Recovered {
            day: "2026-12-24".into(),
            damaged: None,
        };
        fs::write(dir.join(NOTE), serde_json::to_vec(&note).unwrap()).unwrap();
        let (db, recovered) = open(&home.db(), NOW).unwrap();
        assert_eq!(recovered, Some(note));
        assert_eq!(intentions(&db), ["Lemma 4", "Lemma 5"]);
    }

    #[cfg(unix)]
    #[test]
    fn a_link_to_a_disk_that_is_away_is_left_alone() {
        let (home, disk) = (Home::new(), Home::new());
        two_days(&home);
        fs::rename(home.db(), disk.db()).unwrap();
        std::os::unix::fs::symlink(disk.db(), home.db()).unwrap();
        let away = disk.dir.path().join("away.db");
        fs::rename(disk.db(), &away).unwrap();
        let why = open(&home.db(), NOW).err().unwrap().to_string();
        assert!(why.contains("Is its disk connected?"), "{why}");
        assert!(!disk.db().exists(), "no empty one there either");
        fs::rename(&away, disk.db()).unwrap();
        let (db, recovered) = open(&home.db(), NOW).unwrap();
        assert_eq!((intentions(&db).len(), recovered), (3, None));
    }

    #[test]
    fn without_a_copy_a_missing_database_is_a_new_one() {
        let home = Home::new();
        let (db, recovered) = open(&home.db(), NOW).unwrap();
        assert_eq!((intentions(&db).len(), recovered), (0, None));
        drop(db);
        // A copy that is broken too is no better.
        fs::remove_file(home.db()).unwrap();
        fs::create_dir_all(home.backups()).unwrap();
        fs::write(home.copy("2026-12-24"), "not a database").unwrap();
        let (db, recovered) = open(&home.db(), NOW).unwrap();
        assert_eq!((intentions(&db).len(), recovered), (0, None));
        assert!(!home.dir.path().join(RESTORING).exists());
    }

    /// One broken table: `SQLite` reads the rest and names the tree.
    #[test]
    fn one_broken_page_is_damage() {
        let home = Home::new();
        two_days(&home);
        let conn = Connection::open(home.db()).unwrap();
        let root: i64 = conn
            .query_row(
                "SELECT rootpage FROM sqlite_master WHERE name = 'sessions'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        drop(conn);
        let root = usize::try_from(root).unwrap();
        let mut bytes = fs::read(home.db()).unwrap();
        // The page's first two rows swapped: out of order, yet each can be read. Garbage would
        // make SQLite list the fault or give up, depending on the rows' random ids.
        let rows = (root - 1) * 4096 + 8;
        let (first, second) = bytes[rows..rows + 4].split_at_mut(2);
        first.swap_with_slice(second);
        fs::write(home.db(), bytes).unwrap();
        let said = check(&home.db()).unwrap().join(" ");
        assert!(said.contains("Tree "), "{said}");
        let (db, recovered) = open(&home.db(), NOW).unwrap();
        assert!(recovered.is_some());
        assert_eq!(intentions(&db).len(), 2);
    }

    #[test]
    fn copies_from_a_clock_set_ahead_come_last_and_go_first() {
        let home = Home::new();
        let mut db = Db::open(&home.db(), NOW).unwrap();
        work(&mut db, "Old", NOW);
        for d in 1..=5 {
            daily_copy(&db, &home.backups(), day(&format!("2031-06-0{d}"))).unwrap();
        }
        work(&mut db, "New", NOW + 600_000);
        daily_copy(&db, &home.backups(), day("2026-12-24")).unwrap();
        assert!(home.copy("2026-12-24").exists());
        assert!(!home.copy("2031-06-01").exists());
        drop(db);
        fs::write(home.db(), "").unwrap();
        let (db, recovered) = open(&home.db(), NOW).unwrap();
        assert_eq!(recovered.unwrap().day, "2026-12-24");
        assert_eq!(intentions(&db), ["Old", "New"]);
    }

    #[test]
    fn a_disk_that_cannot_be_written_starts_no_empty_notebook() {
        for blocked in [RESTORING, NOTE] {
            let home = Home::new();
            two_days(&home);
            fs::remove_file(home.db()).unwrap();
            let block = home.dir.path().join(blocked);
            fs::create_dir(&block).unwrap();
            assert!(open(&home.db(), NOW).is_err(), "{blocked}");
            assert!(!home.db().exists(), "{blocked}");
            assert!(!home.dir.path().join(RESTORING).is_file(), "{blocked}");
            fs::remove_dir(&block).unwrap();
            let (db, recovered) = open(&home.db(), NOW).unwrap();
            assert_eq!(recovered.unwrap().day, "2026-12-24", "{blocked}");
            assert_eq!(intentions(&db).len(), 2, "{blocked}");
        }
    }

    /// A folder where a file should be written stands in for a full disk.
    #[test]
    fn a_disk_that_cannot_be_written_opens_nothing_older_or_empty() {
        for blocked in [RESTORING, NOTE] {
            let home = Home::new();
            two_days(&home);
            fs::write(home.db(), "").unwrap();
            let block = home.dir.path().join(blocked);
            fs::create_dir(&block).unwrap();
            assert!(open(&home.db(), NOW).is_err(), "{blocked}");
            assert_eq!(fs::read(home.db()).unwrap().len(), 0, "{blocked}");
            assert!(!home.dir.path().join(RESTORING).is_file(), "{blocked}");
            // Once it can be written again, all is as it should have been.
            fs::remove_dir(&block).unwrap();
            let (db, recovered) = open(&home.db(), NOW).unwrap();
            assert_eq!(recovered.unwrap().day, "2026-12-24", "{blocked}");
            assert_eq!(intentions(&db).len(), 2, "{blocked}");
        }
    }

    #[test]
    fn a_power_cut_between_the_two_renames_is_finished() {
        let home = Home::new();
        two_days(&home);
        let note = Recovered {
            day: "2026-12-24".into(),
            damaged: Some("damaged-1.db".into()),
        };
        let dir = home.dir.path();
        fs::write(dir.join(NOTE), serde_json::to_vec(&note).unwrap()).unwrap();
        fs::copy(home.copy("2026-12-24"), dir.join(RESTORING)).unwrap();
        fs::rename(home.db(), dir.join("damaged-1.db")).unwrap();
        let (db, recovered) = open(&home.db(), NOW).unwrap();
        assert_eq!(recovered, Some(note));
        assert_eq!(intentions(&db), ["Lemma 4", "Lemma 5"]);
    }

    #[test]
    fn a_second_damaged_file_does_not_replace_the_first() {
        let home = Home::new();
        two_days(&home);
        let mut kept = Vec::new();
        for bad in ["first ", "second "] {
            fs::write(home.db(), bad.repeat(2000)).unwrap();
            let recovered = open(&home.db(), NOW).unwrap().1.unwrap();
            kept.push(recovered.damaged.unwrap());
        }
        assert!(fs::read_to_string(&kept[0]).unwrap().starts_with("first"));
        assert!(fs::read_to_string(&kept[1]).unwrap().starts_with("second"));
    }

    #[test]
    fn an_import_replaces_the_copy_of_the_day() {
        let home = Home::new();
        two_days(&home);
        let mut db = Db::open(&home.db(), NOW).unwrap();
        work(&mut db, "Imported", NOW + 1_800_000);
        assert!(copy_again(&db, &home.backups(), day("2026-12-24")).unwrap());
        let copy = Db::open(&home.copy("2026-12-24"), NOW).unwrap();
        assert_eq!(intentions(&copy).last().unwrap(), "Imported");
    }

    #[test]
    fn it_is_told_until_seen() {
        let home = Home::new();
        two_days(&home);
        assert_eq!(unseen(home.dir.path()), None);
        break_pages(&home.db());
        let (_, recovered) = open(&home.db(), NOW).unwrap();
        // The next start finds nothing wrong, and still has it to say.
        assert_eq!(open(&home.db(), NOW).unwrap().1, None);
        assert_eq!(unseen(home.dir.path()), recovered);
        seen(home.dir.path()).unwrap();
        assert_eq!(unseen(home.dir.path()), None);
        seen(home.dir.path()).unwrap();
    }

    #[test]
    fn a_damaged_or_unreadable_copy_is_passed_over() {
        let home = Home::new();
        two_days(&home);
        break_pages(&home.db());
        break_pages(&home.copy("2026-12-24"));
        // Can't be read as a file at all.
        fs::create_dir(home.copy("2026-12-25")).unwrap();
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
