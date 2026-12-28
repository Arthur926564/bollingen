//! What one second of the app costs on a year of data: the statements the ticker runs, and
//! that none of them scans a table that grows with use (plan 2.2, 2.3).

use std::sync::{Arc, Mutex};

use chrono::Utc;
use rusqlite::trace::{TraceEvent, TraceEventCodes};

use crate::db::Db;
use crate::planner::{self, BlockKind, Draft};
use crate::reminders::{self, Sent};
use crate::sessions::{self, NewSession, SessionLog};
use crate::{blocking, settings, shutdown};

const DAY: i64 = 86_400_000;
const MIN: i64 = 60_000;
/// Thursday 2026-12-17 09:00 UTC.
const NOW: i64 = 1_797_498_000_000;

/// A year of use: each day a plan with two deep blocks, two logged sessions with a pause and
/// an urge, and a completed shutdown. Then a session running now.
fn a_year() -> Db {
    let mut db = Db::open_in_memory().unwrap();
    for d in (1..=365).rev() {
        let day = NOW - d * DAY;
        let date = crate::time::local_date(day, &Utc, 5).to_string();
        for (start, title) in [(540, "Thesis"), (840, "Paper")] {
            let block = Draft {
                id: None,
                key: None,
                kind: BlockKind::Deep,
                title: title.into(),
                start_min: start,
                end_min: start + 90,
                recurring_id: None,
                event_id: None,
            };
            planner::add_block(&mut db, &date, block, day, &Utc).unwrap();
        }
        for at in [day, day + 5 * 60 * MIN] {
            let new = NewSession {
                intention: format!("Work {d}"),
                planned_minutes: 90,
                ..Default::default()
            };
            sessions::start(&mut db, new, at, &Utc).unwrap();
            sessions::record_distraction(&mut db, "", at + 10 * MIN, &Utc).unwrap();
            sessions::pause(&mut db, at + 20 * MIN).unwrap();
            sessions::resume(&mut db, at + 25 * MIN).unwrap();
            let id = sessions::end(&mut db, false, at + 90 * MIN)
                .unwrap()
                .session
                .meta
                .id;
            let entry = SessionLog {
                minutes: 85,
                quality: 4,
                accomplished: "Done".into(),
                distraction_notes: String::new(),
                next_step: None,
            };
            sessions::log(&mut db, &id, entry, at + 91 * MIN).unwrap();
        }
        shutdown::complete(&mut db, day + 9 * 60 * MIN, &Utc).unwrap();
    }
    blocking::add(&mut db, blocking::EntryKind::Site, "reddit.com", NOW - DAY).unwrap();
    let new = NewSession {
        intention: "Now".into(),
        planned_minutes: 90,
        ..Default::default()
    };
    sessions::start(&mut db, new, NOW - 30 * MIN, &Utc).unwrap();
    db
}

/// What the shell's ticker asks of core each second, with a session running (ticker.rs):
/// upkeep, then the settings once, then reminders and blocking.
fn one_tick(db: &mut Db, now: i64) {
    let tick = sessions::tick(db, now).unwrap();
    let s = settings::load(db.conn()).unwrap();
    let done = crate::shutdown::done_now(db.conn(), &s, now, &Utc).unwrap();
    reminders::check(db, &s, done, now, &Utc, &mut Sent::default()).unwrap();
    blocking::evaluate(db, &s, tick.open.as_ref(), done, now, &Utc).unwrap();
    // The tray and the mini window use `tick.open` and `s`: no reads of their own.
}

/// The statements `f` runs, with their parameters filled in.
fn traced(db: &mut Db, f: impl FnOnce(&mut Db)) -> Vec<String> {
    let log = Arc::new(Mutex::new(Vec::new()));
    let sink = Arc::clone(&log);
    db.conn
        .trace_v2(
            TraceEventCodes::SQLITE_TRACE_STMT,
            Some(move |e: TraceEvent<'_>| {
                if let TraceEvent::Stmt(stmt, sql) = e {
                    let text = stmt.expanded_sql().unwrap_or_else(|| sql.to_owned());
                    sink.lock().unwrap().push(text);
                }
            }),
        )
        .unwrap();
    f(db);
    db.conn
        .trace_v2(TraceEventCodes::empty(), None::<fn(TraceEvent<'_>)>)
        .unwrap();
    let statements = log.lock().unwrap().clone();
    statements
}

/// The statements one tick runs (after a first, which writes a heartbeat).
fn traced_tick(db: &mut Db) -> Vec<String> {
    one_tick(db, NOW);
    traced(db, |db| one_tick(db, NOW + 1000))
}

/// `SCAN` lines of the query plans of `statements`, for tables that grow with use. Two kinds
/// are bounded and allowed: the partial index of open sessions (at most one row), and an index
/// walked in order for an `ORDER BY … LIMIT n`, which stops after n rows.
fn scans(db: &Db, statements: &[String]) -> Vec<String> {
    const GROWING: [&str; 6] = [
        "sessions",
        "session_pauses",
        "distractions",
        "plan_blocks",
        "plan_revisions",
        "shutdowns",
    ];
    let mut found = Vec::new();
    for sql in statements {
        let sql = sql.trim();
        if !sql.to_ascii_uppercase().starts_with("SELECT") {
            continue;
        }
        let mut stmt = db
            .conn()
            .prepare(&format!("EXPLAIN QUERY PLAN {sql}"))
            .unwrap();
        let details: Vec<String> = stmt
            .query_map([], |r| r.get::<_, String>(3))
            .unwrap()
            .map(Result::unwrap)
            .collect();
        for d in details {
            let scanned = d
                .strip_prefix("SCAN ")
                .map(|rest| rest.split_whitespace().next().unwrap_or_default());
            let bounded = d.contains("USING INDEX sessions_one_open")
                || (d.contains(" USING ") && sql.contains(" LIMIT "));
            if scanned.is_some_and(|t| GROWING.contains(&t)) && !bounded {
                found.push(format!("{d}  <-  {sql}"));
            }
        }
    }
    found
}

#[test]
fn a_tick_on_a_year_of_data() {
    let mut db = a_year();
    let statements = traced_tick(&mut db);
    let scans = scans(&db, &statements);
    assert!(scans.is_empty(), "{scans:#?}");
    // 27 before plan 2.3. Now 6 reads: the upkeep's (the open session, its pauses, its urge
    // count, in a transaction: BEGIN and COMMIT), the settings, today's shutdown (shared by
    // reminders and blocking) and the blocklist. This week's review is read only when its
    // reminder would go.
    assert!(
        statements.len() <= 8,
        "{}: {statements:#?}",
        statements.len()
    );
}

#[test]
fn the_planner_and_the_start_form_on_a_year_of_data() {
    let mut db = a_year();
    let today = crate::time::local_date(NOW, &Utc, 5).to_string();
    let statements = traced(&mut db, |db| {
        planner::load(db, Some(&today), None, NOW, &Utc).unwrap();
        planner::week::load_week(db, Some(&today), NOW, &Utc).unwrap();
        crate::focus::context(db, NOW, &Utc).unwrap();
    });
    let scans = scans(&db, &statements);
    assert!(scans.is_empty(), "{scans:#?}");
}
