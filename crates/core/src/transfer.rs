//! Your data, never locked in: lossless JSON export/import and per-table CSV export.

use std::path::Path;

use serde_json::{json, Map, Value};

use chrono::NaiveDate;
use rusqlite::Connection;

use crate::blocking::{self, BlockEntry};
use crate::calendar::{CalendarRow, EventRow};
use crate::db::Db;
use crate::planner::recurring::{self, RecurringRow};
use crate::planner::{events, Block, Revision};
use crate::repo::{self, bulk};
use crate::review::{WeeklyReview, PLAN_MAX_CHARS};
use crate::scoreboard::{Goal, WeekTarget};
use crate::sessions::{clock, Distraction, Pause, Session, NEXT_STEP_MAX_CHARS, REASON_MAX_CHARS};
use crate::shutdown::{Shutdown, ShutdownItem};
use crate::{settings, Error, Result};

pub const FORMAT: &str = "bollingen-export";
/// What exports said under the app's earlier names (Deep Work, D26; Cloister, D33); they
/// still import.
const LEGACY_FORMATS: [&str; 2] = ["deepwork-export", "cloister-export"];

/// # Errors
///
/// `Storage` if the database can't be read.
pub fn schema_version(db: &Db) -> Result<i64> {
    Ok(db
        .conn()
        .query_row("PRAGMA user_version", [], |r| r.get(0))?)
}

/// Every table and every row (including soft-deleted ones), as one JSON document.
///
/// # Errors
///
/// `Storage` if the database can't be read.
pub fn export_json(db: &Db, exported_at: i64) -> Result<Value> {
    let conn = db.conn();
    let mut tables = Map::new();
    for t in bulk::tables(conn)? {
        let (cols, rows) = bulk::rows(conn, &t)?;
        let rows: Vec<Value> = rows
            .into_iter()
            .map(|r| Value::Object(cols.iter().cloned().zip(r).collect()))
            .collect();
        tables.insert(t, Value::Array(rows));
    }
    Ok(json!({
        "format": FORMAT,
        "schemaVersion": schema_version(db)?,
        "exportedAt": exported_at,
        "app": concat!("bollingen ", env!("CARGO_PKG_VERSION")),
        "tables": tables,
    }))
}

/// What an import did.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Imported {
    pub rows: usize,
    /// What was changed to fit the app's rules, one line each (blocklist entries switched off).
    pub notes: Vec<String>,
}

/// Replace all data with an export.
///
/// # Errors
///
/// `Invalid` for a file that isn't a Bollingen export, comes from a newer version, or holds
/// data the app would never write; `Storage` if the database fails. Nothing changes on any
/// error.
pub fn import_json(db: &mut Db, doc: &Value, now: i64) -> Result<Imported> {
    let format = doc.get("format").and_then(Value::as_str);
    if !format.is_some_and(|f| f == FORMAT || LEGACY_FORMATS.contains(&f)) {
        return Err(Error::invalid("This is not a Bollingen export file."));
    }
    let version = doc
        .get("schemaVersion")
        .and_then(Value::as_i64)
        .ok_or_else(|| Error::invalid("The export file has no schema version."))?;
    let current = schema_version(db)?;
    if version > current {
        return Err(Error::invalid(
            "This export comes from a newer version of Bollingen. Update the app first.",
        ));
    }
    let tables = doc
        .get("tables")
        .and_then(Value::as_object)
        .ok_or_else(|| Error::invalid("The export file has no tables."))?;
    // Older exports load into the current schema; columns they lack take their defaults.
    db.transaction(|conn| {
        let rows = bulk::replace_all(conn, tables)?;
        validate(conn)?;
        validate_plans(conn)?;
        let notes = blocking::settle_imported(conn, now)?;
        // An older export lacks the settings added since: they start at today's defaults,
        // which is what the app that wrote it showed for them (plan 3.9).
        settings::fill_missing(conn, &settings::Settings::default(), now)?;
        Ok(Imported { rows, notes })
    })
}

/// Hold what was just loaded to the rules the app itself keeps, so a crafted or damaged file
/// can't install a blocklist entry in a form the app never writes, or numbers it would never
/// write. The tables' own constraints already ran; this is the rest. Only live rows: deleted
/// ones are inert. An error rolls the whole import back. Entries that are well formed but not
/// allowed on (a protected program, too many sites) are switched off afterwards instead.
fn validate(conn: &Connection) -> Result<()> {
    let refuse =
        |what: String, why: String| Error::invalid(format!("Import refused: {what}: {why}"));
    for e in repo::find::<BlockEntry>(conn, "1", &[])? {
        if e.kind == blocking::EntryKind::App && blocking::protected(&e.value).is_some() {
            continue;
        }
        let ok = blocking::normalize(e.kind, &e.value);
        if ok.as_deref().ok() != Some(e.value.as_str()) {
            let why = ok
                .err()
                .map_or("not in the form the app writes".into(), |e| e.to_string());
            return Err(refuse(format!("blocklist entry \"{}\"", e.value), why));
        }
    }
    settings::check_stored(conn).map_err(|e| refuse("settings".into(), e.to_string()))?;
    let long = |s: &str, max: usize| s.chars().count() > max;
    for s in repo::find::<Session>(conn, "1", &[])? {
        let name = || format!("session \"{}\" ({})", s.intention, s.local_date);
        let span = s
            .ended_at
            .map(|end| clock::loggable_minutes(s.started_at, end));
        let why = if !(1..=720).contains(&s.planned_minutes) {
            Some("its planned length is not 1 to 720 minutes")
        } else if s.ended_at.is_some_and(|end| end < s.started_at) {
            Some("it ends before it starts")
        } else if s
            .logged_minutes
            .is_some_and(|m| m < 0 || span.is_some_and(|max| m > max))
        {
            Some("it counts more minutes than it lasted")
        } else if s.quality.is_some_and(|q| !(1..=5).contains(&q)) {
            Some("its rating is not 1 to 5")
        } else if s.focused_ms.is_some_and(|f| f < 0) {
            Some("its timer is negative")
        } else if long(&s.next_step, NEXT_STEP_MAX_CHARS) {
            Some("its next step is too long")
        } else if s.no_timer_reason.as_ref().is_some_and(|r| {
            let as_written = !r.trim().is_empty() && !long(r, REASON_MAX_CHARS);
            !as_written || s.focused_ms.is_some() || s.logged_at.is_none()
        }) {
            Some("why no timer ran is not as the app writes it")
        } else {
            None
        };
        if let Some(why) = why {
            return Err(refuse(name(), why.into()));
        }
    }
    for p in repo::find::<Pause>(conn, "1", &[])? {
        if p.resumed_at.is_some_and(|r| r < p.paused_at) || long(&p.next_step, NEXT_STEP_MAX_CHARS)
        {
            return Err(refuse(
                format!("pause {}", p.meta.id),
                "it is malformed".into(),
            ));
        }
    }
    for r in repo::find::<WeeklyReview>(conn, "1", &[])? {
        if long(&r.plan_if, PLAN_MAX_CHARS) || long(&r.plan_then, PLAN_MAX_CHARS) {
            return Err(refuse(
                format!("the review of {}", r.week_start),
                "its plan is too long".into(),
            ));
        }
    }
    Ok(())
}

/// The planner's rows, every calendar day, and the repeat rules: one that can't be read would
/// stop Plan, Shutdown and Review from opening at all.
fn validate_plans(conn: &Connection) -> Result<()> {
    let refuse =
        |what: String, why: String| Error::invalid(format!("Import refused: {what}: {why}"));
    // As the app writes it: `2026-12-05`, not another spelling of the same day.
    let day = |what: &str, date: &str| match date.parse::<NaiveDate>() {
        Ok(d) if d.to_string() == date && date.len() == 10 => Ok(()),
        _ => Err(refuse(format!("{what} \"{date}\""), "not a date".into())),
    };
    // The day starts at 12:00 at the latest, so no block ends after 36:00.
    let in_a_day = |start: i64, end: i64| 0 <= start && start < end && end <= 36 * 60;
    for r in repo::find::<Revision>(conn, "1", &[])? {
        day("the plan of", &r.local_date)?;
    }
    for b in repo::find::<Block>(conn, "1", &[])? {
        if !in_a_day(b.start_min, b.end_min) {
            return Err(refuse(
                format!("block \"{}\"", b.title),
                "its times are not within a day".into(),
            ));
        }
    }
    for row in repo::find::<RecurringRow>(conn, "1", &[])? {
        let name = format!("repeating block \"{}\"", row.title);
        if !in_a_day(row.start_min, row.end_min) {
            return Err(refuse(name, "its times are not within a day".into()));
        }
        day("a repeat from", &row.starts_on)?;
        if let Some(end) = &row.ends_on {
            day("a repeat until", end)?;
        }
        recurring::check_stored(row).map_err(|e| refuse(name, e.to_string()))?;
    }
    for e in repo::find::<EventRow>(conn, "1", &[])? {
        let time = |t: &str| events::parse(t).filter(|p| events::format(*p) == t);
        let ok = time(&e.local_start)
            .zip(time(&e.local_end))
            .is_some_and(|(start, end)| start < end);
        if !ok {
            return Err(refuse(
                format!("timetable event \"{}\"", e.title),
                "its times can't be read".into(),
            ));
        }
    }
    // Nothing to check beyond that they can be read.
    repo::find::<ShutdownItem>(conn, "1", &[])
        .map_err(|e| refuse("a shutdown step".into(), e.to_string()))?;
    repo::find::<CalendarRow>(conn, "1", &[])
        .map_err(|e| refuse("a timetable".into(), e.to_string()))?;
    for s in repo::find::<Session>(conn, "1", &[])? {
        day("a session of", &s.local_date)?;
    }
    for d in repo::find::<Distraction>(conn, "1", &[])? {
        day("an urge of", &d.local_date)?;
    }
    for s in repo::find::<Shutdown>(conn, "1", &[])? {
        day("a shutdown of", &s.local_date)?;
    }
    for r in repo::find::<WeeklyReview>(conn, "1", &[])? {
        day("the review of", &r.week_start)?;
    }
    for t in repo::find::<WeekTarget>(conn, "1", &[])? {
        day("the target of", &t.week_start)?;
    }
    for g in repo::find::<Goal>(conn, "1", &[])? {
        day("a goal from", &g.started_on)?;
        if let Some(end) = &g.ended_on {
            day("a goal until", end)?;
        }
    }
    Ok(())
}

/// A consistent copy of the whole database at `path` (`SQLite` `VACUUM INTO`).
///
/// # Errors
///
/// `Io` if the folder can't be made or the copy made private; `Storage` if SQLite can't write
/// the copy.
pub fn backup(db: &Db, path: &Path) -> Result<()> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|e| Error::io(e.to_string()))?;
    }
    db.conn()
        .execute("VACUUM INTO ?1", [path.display().to_string()])?;
    crate::db::make_private(path).map_err(|e| Error::io(e.to_string()))?;
    Ok(())
}

fn csv_field(v: &Value) -> String {
    let s = match v {
        Value::Null => String::new(),
        Value::String(s) => s.clone(),
        other => other.to_string(),
    };
    if s.contains([',', '"', '\n', '\r']) {
        format!("\"{}\"", s.replace('"', "\"\""))
    } else {
        s
    }
}

/// One CSV file per table into `dir` (created). Returns the files written.
///
/// # Errors
///
/// `Io` if a file can't be written; `Storage` if the database can't be read.
pub fn export_csv(db: &Db, dir: &Path) -> Result<Vec<String>> {
    write_csv(dir, &csv_tables(db)?)
}

/// Each table as `(file name, CSV text)`: the part of `export_csv` that reads the database,
/// so the shell writes the files after letting go of it.
///
/// # Errors
///
/// `Storage` if the database can't be read.
pub fn csv_tables(db: &Db) -> Result<Vec<(String, String)>> {
    let conn = db.conn();
    let mut tables = Vec::new();
    for t in bulk::tables(conn)? {
        let (cols, rows) = bulk::rows(conn, &t)?;
        let mut out = cols.join(",");
        out.push('\n');
        for r in rows {
            out.push_str(&r.iter().map(csv_field).collect::<Vec<_>>().join(","));
            out.push('\n');
        }
        tables.push((format!("{t}.csv"), out));
    }
    Ok(tables)
}

/// Write `csv_tables` into `dir`; the paths written.
///
/// # Errors
///
/// `Io` if the folder or a file can't be written.
pub fn write_csv(dir: &Path, tables: &[(String, String)]) -> Result<Vec<String>> {
    std::fs::create_dir_all(dir).map_err(|e| Error::io(e.to_string()))?;
    let mut written = Vec::new();
    for (name, text) in tables {
        let path = dir.join(name);
        std::fs::write(&path, text).map_err(|e| Error::io(e.to_string()))?;
        written.push(path.display().to_string());
    }
    Ok(written)
}

#[cfg(test)]
mod tests {
    use chrono::Utc;

    use super::*;
    use crate::blocking::{self, EntryKind};
    use crate::planner::{self, recurring, BlockKind, Draft};
    use crate::sessions::{self, NewSession, SessionLog};
    use crate::{review, scoreboard, settings, shutdown};

    const T: i64 = 1_796_464_800_000;

    /// A database with rows in every table, soft-deleted ones included.
    #[expect(
        clippy::too_many_lines,
        reason = "a fixture: one row of each kind, in order"
    )]
    fn populated() -> Db {
        let mut db = Db::open_in_memory().unwrap();
        let s = settings::Settings {
            day_start_hour: 5,
            ..Default::default()
        };
        settings::save(&mut db, &s, T).unwrap();
        // As the app does at every start: every setting has its row.
        db.transaction(|c| settings::fill_missing(c, &settings::Settings::default(), T))
            .unwrap();
        planner::save(
            &mut db,
            "2026-12-05",
            vec![Draft {
                id: None,
                key: None,
                kind: BlockKind::Deep,
                title: "Write, \"quoted\"\nline".into(),
                start_min: 600,
                end_min: 660,
                recurring_id: None,
                event_id: None,
            }],
            T,
            &Utc,
        )
        .unwrap();
        planner::replan(&mut db, T + 60_000, &Utc).unwrap();
        let ta = Draft {
            id: None,
            key: None,
            kind: BlockKind::Commitment,
            title: "TA CS-200".into(),
            start_min: 855,
            end_min: 960,
            recurring_id: None,
            event_id: None,
        };
        planner::save(&mut db, "2026-12-08", vec![ta], T, &Utc).unwrap();
        let ta_id = planner::load(&db, Some("2026-12-08"), None, T, &Utc)
            .unwrap()
            .blocks[0]
            .id
            .clone();
        let weekly = recurring::Repeat {
            weekdays: vec![2],
            ends_on: Some("2026-12-22".into()),
        };
        recurring::create(&mut db, "2026-12-08", &ta_id, weekly, T, &Utc).unwrap();
        let timetable = "BEGIN:VCALENDAR\r\nX-WR-CALNAME:Autumn\r\nBEGIN:VEVENT\r\nUID:algo\r\n\
            DTSTART:20261207T091500\r\nDTEND:20261207T110000\r\nRRULE:FREQ=WEEKLY;COUNT=2\r\n\
            SUMMARY:Algorithms\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n";
        crate::calendar::import(&mut db, timetable, "autumn.ics", None, T, &Utc).unwrap();
        planner::prepare(&mut db, Some("2026-12-07"), T, &Utc).unwrap();
        let id = sessions::start(
            &mut db,
            NewSession {
                intention: "Ünïcödé ✓".into(),
                planned_minutes: 50,
                ..Default::default()
            },
            T,
            &Utc,
        )
        .unwrap()
        .session
        .meta
        .id;
        sessions::record_distraction(&mut db, "chat", T + 1000, &Utc).unwrap();
        sessions::pause(&mut db, T + 2000).unwrap();
        sessions::set_pause_note(&mut db, "lemma 4; next, the base case", T + 2500).unwrap();
        sessions::resume(&mut db, T + 3000).unwrap();
        sessions::end(&mut db, false, T + 600_000).unwrap();
        sessions::log(
            &mut db,
            &id,
            SessionLog {
                minutes: 9,
                quality: 5,
                accomplished: "a,b".into(),
                distraction_notes: String::new(),
                next_step: Some("Then the discussion".into()),
            },
            T + 600_000,
        )
        .unwrap();
        let by_hand = sessions::SessionByHand {
            intention: "Reading".into(),
            date: "2026-12-04".into(),
            start_min: 14 * 60,
            no_timer_reason: "In the library".into(),
            log: SessionLog {
                minutes: 45,
                quality: 3,
                accomplished: "One paper".into(),
                distraction_notes: String::new(),
                next_step: None,
            },
        };
        sessions::add_by_hand(&mut db, by_hand, T, &Utc).unwrap();
        scoreboard::set_goal(&mut db, "Ship it", T, &Utc).unwrap();
        scoreboard::set_target(&mut db, 720, None, T, &Utc).unwrap();
        shutdown::prepare(&mut db, T, &Utc).unwrap();
        let st = shutdown::state(&db, T, &Utc).unwrap();
        shutdown::set_checked(&mut db, &st.items[0].meta.id, true, T, &Utc).unwrap();
        shutdown::complete(&mut db, T + 1, &Utc).unwrap();
        review::save(
            &mut db,
            review::ReviewInput {
                week_start: "2026-11-30".into(),
                went_well: "x".into(),
                change: review::ReviewChange::Plan {
                    plan_if: "it's 14:00 and I want chat".into(),
                    plan_then: "I note the urge".into(),
                },
                next_target_minutes: Some(600),
                previous_plan_outcome: Some(review::PlanOutcome::Partly),
            },
            true,
            T,
            &Utc,
        )
        .unwrap();
        let e = blocking::add(&mut db, EntryKind::Site, "reddit.com", T).unwrap();
        blocking::remove(&mut db, &e.meta.id, T + 5).unwrap();
        blocking::add(&mut db, EntryKind::App, "discord", T).unwrap();
        db
    }

    #[test]
    fn every_table_has_rows_in_the_fixture() {
        let db = populated();
        for t in bulk::tables(db.conn()).unwrap() {
            assert!(
                !bulk::rows(db.conn(), &t).unwrap().1.is_empty(),
                "{t} is empty"
            );
        }
    }

    #[test]
    fn export_wipe_import_export_is_identical() {
        let db = populated();
        let first = export_json(&db, 1).unwrap();
        // Through text, as a file would go.
        let text = serde_json::to_string_pretty(&first).unwrap();
        let mut fresh = Db::open_in_memory().unwrap();
        // The fresh database already has rows of its own (defaults) that must disappear.
        shutdown::prepare(&mut fresh, T, &Utc).unwrap();
        let n = import_json(&mut fresh, &serde_json::from_str(&text).unwrap(), T).unwrap();
        assert!(n.rows > 15 && n.notes.is_empty());
        assert_eq!(export_json(&fresh, 1).unwrap(), first);
        // And the app still works on the imported data.
        assert_eq!(settings::load(fresh.conn()).unwrap().day_start_hour, 5);
        assert_eq!(
            scoreboard::load(&fresh, T, &Utc)
                .unwrap()
                .goal
                .unwrap()
                .statement,
            "Ship it"
        );
    }

    #[test]
    fn exports_from_before_the_renames_still_import() {
        let db = populated();
        for name in ["deepwork", "cloister"] {
            let mut old = export_json(&db, 1).unwrap();
            old["format"] = json!(format!("{name}-export"));
            old["app"] = json!(format!("{name} 0.1.0"));
            let mut fresh = Db::open_in_memory().unwrap();
            import_json(&mut fresh, &old, T).unwrap();
            assert_eq!(
                export_json(&fresh, 1).unwrap(),
                export_json(&db, 1).unwrap()
            );
        }
    }

    #[test]
    fn bad_files_are_refused_and_change_nothing() {
        let db = populated();
        let good = export_json(&db, 1).unwrap();
        let mut target = populated();
        let before = export_json(&target, 1).unwrap();
        let mut newer = good.clone();
        newer["schemaVersion"] = json!(999);
        let mut unknown = good.clone();
        unknown["tables"]["sessions"][0]["evil"] = json!(1);
        let mut broken = good.clone();
        broken["tables"]["sessions"][0]["intention"] = Value::Null;
        for doc in [
            json!({}),
            json!({"format": "other"}),
            newer,
            unknown,
            broken,
        ] {
            assert!(import_json(&mut target, &doc, T).is_err());
        }
        assert_eq!(export_json(&target, 1).unwrap(), before, "rolled back");
    }

    #[test]
    #[expect(clippy::too_many_lines, reason = "a table of cases")]
    fn content_the_app_would_never_write_is_refused_and_changes_nothing() {
        let good = export_json(&populated(), 1).unwrap();
        let mut target = populated();
        let before = export_json(&target, 1).unwrap();
        // The first live row of `table` (validation skips deleted rows).
        let row = |doc: &mut Value, table: &str, col: &str, v: Value| {
            let rows = doc["tables"][table].as_array_mut().unwrap();
            let live = rows.iter_mut().find(|r| r["deleted_at"].is_null()).unwrap();
            live[col] = v;
        };
        let cases: Vec<(&str, &str, &str, Value, &str)> = vec![
            (
                "malformed",
                "blocklist",
                "value",
                json!("two words"),
                "blocklist entry",
            ),
            (
                "planned",
                "sessions",
                "planned_minutes",
                json!(1_000_000_000_000_000_i64),
                "planned length",
            ),
            (
                "backwards",
                "sessions",
                "ended_at",
                json!(0),
                "ends before it starts",
            ),
            // The first session has a timer.
            (
                "reason beside a timer",
                "sessions",
                "no_timer_reason",
                json!("Forgot"),
                "why no timer ran",
            ),
            // The table's CHECK catches this one first.
            ("rating", "sessions", "quality", json!(9), "quality"),
            (
                "plan",
                "weekly_reviews",
                "plan_if",
                json!("x".repeat(PLAN_MAX_CHARS + 1)),
                "too long",
            ),
            // Weekdays that aren't a list stopped Plan, Shutdown and Review from opening.
            (
                "rule days",
                "recurring_blocks",
                "weekdays",
                json!("\"mon\""),
                "repeating block",
            ),
            (
                "rule day 9",
                "recurring_blocks",
                "weekdays",
                json!("[9]"),
                "from 1 to 7",
            ),
            (
                "rule start",
                "recurring_blocks",
                "starts_on",
                json!("soon"),
                "not a date",
            ),
            (
                "rule times",
                "recurring_blocks",
                "end_min",
                json!(9_000_000_000_000_000_000_i64),
                "within a day",
            ),
            (
                "plan day",
                "plan_revisions",
                "local_date",
                json!("garbage"),
                "not a date",
            ),
            (
                "block times",
                "plan_blocks",
                "start_min",
                json!(-9_000_000_000_000_000_000_i64),
                "within a day",
            ),
            (
                "target week",
                "week_targets",
                "week_start",
                json!("nope"),
                "not a date",
            ),
            (
                "event",
                "calendar_events",
                "local_end",
                json!("later"),
                "timetable event",
            ),
            (
                "far year",
                "weekly_reviews",
                "week_start",
                json!("+262142-12-31"),
                "not a date",
            ),
            (
                "step place",
                "shutdown_items",
                "position",
                json!("x"),
                "shutdown step",
            ),
            (
                "session day",
                "sessions",
                "local_date",
                json!("+2026-12-05"),
                "not a date",
            ),
        ];
        for (what, table, col, value, says) in cases {
            let mut doc = good.clone();
            row(&mut doc, table, col, value);
            let e = import_json(&mut target, &doc, T).expect_err(what);
            assert!(e.to_string().contains(says), "{what}: {e}");
        }
        // The session added by hand: its reason, and the log it was added with.
        for (col, value) in [
            ("no_timer_reason", json!(" ")),
            ("no_timer_reason", json!("x".repeat(REASON_MAX_CHARS + 1))),
            ("logged_at", Value::Null),
        ] {
            let mut doc = good.clone();
            let rows = doc["tables"]["sessions"].as_array_mut().unwrap();
            let mut by_hand = rows.iter_mut().filter(|r| !r["no_timer_reason"].is_null());
            by_hand.next().unwrap()[col] = value;
            let e = import_json(&mut target, &doc, T).expect_err(col);
            assert!(e.to_string().contains("why no timer ran"), "{col}: {e}");
        }
        let mut doc = good.clone();
        doc["tables"]["settings"] = json!([{
            "id": "x", "created_at": 1, "updated_at": 1, "deleted_at": null,
            "key": "dayStartHour", "value": "20"
        }]);
        assert!(import_json(&mut target, &doc, T)
            .unwrap_err()
            .to_string()
            .contains("settings"));
        // Each fine alone, not together: `load` would drop one, so the file is refused.
        doc["tables"]["settings"] = json!([{
            "id": "y", "created_at": 1, "updated_at": 1, "deleted_at": null,
            "key": "hotkeyOpen", "value": "\"Ctrl+Alt+S\""
        }]);
        assert!(import_json(&mut target, &doc, T)
            .unwrap_err()
            .to_string()
            .contains("settings"));
        // A setting an older version had is no reason to refuse.
        doc["tables"]["settings"] = json!([{
            "id": "z", "created_at": 1, "updated_at": 1, "deleted_at": null,
            "key": "retiredSetting", "value": "1"
        }]);
        // (into a database of its own: `target` must stay as it was, checked below)
        import_json(&mut Db::open_in_memory().unwrap(), &doc, T).unwrap();
        assert_eq!(export_json(&target, 1).unwrap(), before, "rolled back");
    }

    #[test]
    fn an_older_export_naming_protected_programs_or_too_many_sites_imports_them_switched_off() {
        let mut doc = export_json(&populated(), 1).unwrap();
        let entry = |kind: &str, value: &str| {
            json!({"id": value, "created_at": 1, "updated_at": 1, "deleted_at": null,
                   "kind": kind, "value": value, "enabled": 1})
        };
        let list = doc["tables"]["blocklist"].as_array_mut().unwrap();
        list.push(entry("app", "java"));
        list.push(entry("app", "gnome-shell"));
        for i in 0..=blocking::MAX_SITES {
            list.push(entry("site", &format!("site{i}.com")));
        }
        let mut db = Db::open_in_memory().unwrap();
        let done = import_json(&mut db, &doc, T + 9).unwrap();
        let says = |what: &str| done.notes.iter().any(|n| n.contains(what));
        assert_eq!(done.notes.len(), 3, "{:?}", done.notes);
        assert!(says("java runs many programs"), "{:?}", done.notes);
        assert!(says("gnome-shell keeps your desktop"), "{:?}", done.notes);
        assert!(says("Switched off 1 site:"), "{:?}", done.notes);
        let off: Vec<String> = blocking::list(&db)
            .unwrap()
            .into_iter()
            .filter(|e| !e.enabled)
            .map(|e| e.value)
            .collect();
        assert_eq!(off.len(), 3, "{off:?}");
        assert!(off.contains(&"java".to_owned()) && off.contains(&"gnome-shell".to_owned()));
        // Switching java back on is refused, with the reason.
        let java = blocking::list(&db)
            .unwrap()
            .into_iter()
            .find(|e| e.value == "java")
            .unwrap();
        assert!(blocking::set_enabled(&mut db, &java.meta.id, true, T).is_err());
    }

    #[test]
    fn an_older_export_gets_rows_for_the_settings_added_since() {
        let mut doc = export_json(&populated(), 1).unwrap();
        let rows = doc["tables"]["settings"].as_array_mut().unwrap();
        let before = rows.len();
        rows.retain(|r| r["key"] != "miniWindow");
        assert_eq!(rows.len(), before - 1);
        let mut fresh = Db::open_in_memory().unwrap();
        import_json(&mut fresh, &doc, T).unwrap();
        let again = export_json(&fresh, 1).unwrap();
        let keys: Vec<&str> = again["tables"]["settings"]
            .as_array()
            .unwrap()
            .iter()
            .filter_map(|r| r["key"].as_str())
            .collect();
        assert!(keys.contains(&"miniWindow"), "{keys:?}");
        assert_eq!(keys.len(), before);
    }

    #[test]
    fn swapped_shortcuts_move_to_another_computer() {
        let mut db = populated();
        let swapped = settings::Settings {
            hotkey_start: "Ctrl+Alt+D".into(),
            hotkey_distraction: "Ctrl+Alt+S".into(),
            ..settings::load(db.conn()).unwrap()
        };
        settings::save(&mut db, &swapped, T).unwrap();
        let mut other = Db::open_in_memory().unwrap();
        import_json(&mut other, &export_json(&db, 1).unwrap(), T).unwrap();
        assert_eq!(settings::load(other.conn()).unwrap(), swapped);
    }

    #[test]
    fn backup_is_a_complete_database() {
        let db = populated();
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("b/backup.db");
        backup(&db, &path).unwrap();
        let copy = Db::open(&path, T).unwrap();
        assert_eq!(export_json(&copy, 1).unwrap(), export_json(&db, 1).unwrap());
    }

    #[test]
    fn csv_quotes_what_needs_quoting() {
        let db = populated();
        let dir = tempfile::tempdir().unwrap();
        let files = export_csv(&db, dir.path()).unwrap();
        assert_eq!(files.len(), bulk::tables(db.conn()).unwrap().len());
        let blocks = std::fs::read_to_string(dir.path().join("plan_blocks.csv")).unwrap();
        assert!(blocks.starts_with(
            "id,created_at,updated_at,deleted_at,revision_id,key,kind,title,start_min,end_min,recurring_id,event_id\n"
        ));
        assert!(blocks.contains("\"Write, \"\"quoted\"\"\nline\""));
        let sessions = std::fs::read_to_string(dir.path().join("sessions.csv")).unwrap();
        assert!(sessions.contains("Ünïcödé ✓"));
    }
}
