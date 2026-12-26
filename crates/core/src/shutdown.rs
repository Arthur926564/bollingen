//! Shutdown ritual: an editable checklist, ticked each day, ending with "Shutdown complete".
//! After that, the app is calm until the next day begins (`day_start_hour`).

use chrono::{Datelike, TimeZone};
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

use crate::db::Db;
use crate::planner::{self, BlockKind};
use crate::repo::{self, entity, Meta};
use crate::scoreboard::context;
use crate::{review, Error, Result};

pub const DEFAULT_ITEMS: &[&str] = &[
    "Check email and messages one last time",
    "Capture loose tasks into your task list",
    "Look over the task list for the coming days",
    "Review tomorrow's plan",
    "Say the shutdown phrase",
];

entity! {
    #[ts(export)]
    pub struct ShutdownItem in "shutdown_items" {
        pub position: i64,
        pub text: String,
    }
}

entity! {
    #[ts(export)]
    pub struct Shutdown in "shutdowns" {
        pub local_date: String,
        /// JSON array of ticked item ids.
        pub checked: String,
        pub completed_at: Option<i64>,
        /// Written by versions up to 0.3.0, where the day could be reopened at any time.
        pub reopened_at: Option<i64>,
    }
}

fn is_done(row: &Shutdown) -> bool {
    row.completed_at.is_some() && row.reopened_at.is_none()
}

/// A shutdown pressed by mistake can be undone for this long. Then the day is closed: a workday
/// you can reopen at any time isn't over (D61).
pub const UNDO_MS: i64 = 30_000;
/// A press just before the end still counts when it arrives just after.
const UNDO_GRACE_MS: i64 = 2_000;

/// What is left of the time to undo. None before the shutdown: the clock was set back.
fn undo_ms_left(completed_at: i64, now: i64) -> i64 {
    let since = now.saturating_sub(completed_at);
    if since < 0 {
        return 0;
    }
    (UNDO_MS - since).max(0)
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct ItemText {
    #[ts(optional)]
    pub id: Option<String>,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct TomorrowBlock {
    pub title: String,
    pub kind: BlockKind,
    pub start_min: i64,
    pub end_min: i64,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct ShutdownState {
    pub date: String,
    pub items: Vec<ShutdownItem>,
    pub checked: Vec<String>,
    /// Shutdown completed today: show the calm state.
    pub done: bool,
    /// How much longer it can be undone; 0 once the day is closed.
    pub undo_ms_left: i64,
    pub completed_at: Option<i64>,
    pub tomorrow_date: String,
    /// The hour at which `tomorrow_date` begins: when a closed day opens again.
    pub day_start_hour: u32,
    /// It is the day of the weekly review, which isn't done: after the shutdown it waits.
    pub review_waiting: bool,
    pub tomorrow: Vec<TomorrowBlock>,
    /// Today's sessions that ended with a next step.
    pub open_loops: Vec<crate::sessions::history::OpenLoop>,
}

/// Writes the default checklist if there has never been one: deleted items count, so a
/// checklist you emptied stays empty. Whether it wrote.
fn seed_items(conn: &Connection, now: i64) -> Result<bool> {
    // Every row, deleted ones too: on purpose (the soft-delete check allows it).
    let ever: i64 = conn.query_row("SELECT count(*) FROM shutdown_items", [], |r| r.get(0))?;
    if ever > 0 {
        return Ok(false);
    }
    for (i, text) in DEFAULT_ITEMS.iter().enumerate() {
        repo::insert(
            conn,
            &ShutdownItem {
                meta: Meta::new(now),
                position: crate::time::count(i),
                text: (*text).to_owned(),
            },
        )?;
    }
    Ok(true)
}

fn items(conn: &Connection) -> Result<Vec<ShutdownItem>> {
    repo::find(conn, "1 ORDER BY position, created_at", &[])
}

/// What `state` shows, written if missing: the default checklist the first time, and
/// tomorrow's plan from its rules. Commands call it before `state`, which only reads (plan
/// 3.3). Whether it wrote.
///
/// # Errors
///
/// `Storage` if the database fails.
pub fn prepare<Tz: TimeZone>(db: &mut Db, now: i64, tz: &Tz) -> Result<bool> {
    db.transaction(|conn| {
        let c = planner::clock(conn, now, tz)?;
        let tomorrow = c.today + chrono::Days::new(1);
        let seeded = seed_items(conn, now)?;
        // Shut down while the clock ran ahead: that day must not start out closed. Only the next
        // day: with the clock far in the past for a moment, every day on record is still to come.
        let ahead: Vec<Shutdown> = repo::find(
            conn,
            "local_date = ?1 AND completed_at IS NOT NULL",
            &[&tomorrow.to_string()],
        )?;
        let reopened = !ahead.is_empty();
        for mut row in ahead {
            row.completed_at = None;
            repo::update(conn, &mut row, now)?;
        }
        Ok(planner::fill_days(conn, &c, &[tomorrow], now)? | seeded | reopened)
    })
}

fn today_row(conn: &Connection, date: &str) -> Result<Option<Shutdown>> {
    repo::find_one(conn, "local_date = ?1", &[&date])
}

fn checked_ids(row: Option<&Shutdown>) -> Vec<String> {
    row.and_then(|r| serde_json::from_str(&r.checked).ok())
        .unwrap_or_default()
}

/// Today's ritual and tomorrow's plan. Only reads: see `prepare`.
///
/// # Errors
///
/// `Storage` if the database can't be read.
pub fn state<Tz: TimeZone>(db: &Db, now: i64, tz: &Tz) -> Result<ShutdownState> {
    let conn = db.conn();
    let settings = crate::settings::load(conn)?;
    let c = planner::clock_from(&settings, now, tz);
    let today = c.today;
    let review_day =
        crate::time::weekday_from_number(settings.review_weekday).unwrap_or(chrono::Weekday::Fri);
    let review_waiting = today.weekday() == review_day
        && crate::settings::parse_hhmm(&settings.review_time).is_some()
        && !review::done_for_week(db, review::review_week(today, review_day, c.first_day))?;
    let today_sessions: Vec<crate::sessions::Session> =
        repo::find(conn, "local_date = ?1", &[&today.to_string()])?;
    let date = today.to_string();
    let tomorrow_date = (today + chrono::Days::new(1)).to_string();
    let items = items(conn)?;
    let row = today_row(conn, &date)?;
    let open_loops = crate::sessions::history::open_loops(&today_sessions, today);
    let plan = planner::load(db, Some(&tomorrow_date), None, now, tz)?;
    let live: Vec<String> = items.iter().map(|i| i.meta.id.clone()).collect();
    Ok(ShutdownState {
        checked: checked_ids(row.as_ref())
            .into_iter()
            .filter(|id| live.contains(id))
            .collect(),
        done: row.as_ref().is_some_and(is_done),
        undo_ms_left: row
            .as_ref()
            .filter(|r| is_done(r))
            .and_then(|r| r.completed_at)
            .map_or(0, |at| undo_ms_left(at, now)),
        completed_at: row.as_ref().and_then(|r| r.completed_at),
        open_loops,
        items,
        date,
        tomorrow: plan
            .blocks
            .into_iter()
            .map(|b| TomorrowBlock {
                title: b.title,
                kind: b.kind,
                start_min: b.start_min,
                end_min: b.end_min,
            })
            .collect(),
        tomorrow_date,
        day_start_hour: settings.day_start_hour,
        review_waiting,
    })
}

fn upsert_today<Tz: TimeZone>(
    conn: &Connection,
    now: i64,
    tz: &Tz,
    change: impl FnOnce(&mut Shutdown),
) -> Result<()> {
    let date = context(conn, now, tz)?.today.to_string();
    if let Some(mut row) = today_row(conn, &date)? {
        change(&mut row);
        repo::update(conn, &mut row, now)
    } else {
        let mut row = Shutdown {
            meta: Meta::new(now),
            local_date: date,
            checked: "[]".into(),
            completed_at: None,
            reopened_at: None,
        };
        change(&mut row);
        repo::insert(conn, &row)
    }
}

/// # Errors
///
/// `NotFound` for an unknown item; `Storage` if the database fails.
pub fn set_checked<Tz: TimeZone>(
    db: &mut Db,
    item_id: &str,
    checked: bool,
    now: i64,
    tz: &Tz,
) -> Result<()> {
    db.transaction(|conn| {
        repo::get::<ShutdownItem>(conn, item_id)?;
        upsert_today(conn, now, tz, |row| {
            let mut ids = checked_ids(Some(row));
            ids.retain(|id| id != item_id);
            if checked {
                ids.push(item_id.to_owned());
            }
            row.checked = serde_json::to_string(&ids).unwrap_or_else(|_| "[]".into());
        })
    })
}

/// Record the end of the workday. Unticked items are allowed: the ritual is yours to keep.
///
/// # Errors
///
/// `Conflict` while a session is open; `Storage` if the database fails.
pub fn complete<Tz: TimeZone>(db: &mut Db, now: i64, tz: &Tz) -> Result<()> {
    db.transaction(|conn| {
        let open: i64 = conn.query_row(
            "SELECT count(*) FROM sessions WHERE ended_at IS NULL AND deleted_at IS NULL",
            [],
            |r| r.get(0),
        )?;
        if open > 0 {
            return Err(Error::conflict("End your session before shutting down."));
        }
        upsert_today(conn, now, tz, |row| {
            row.completed_at = Some(now);
            row.reopened_at = None;
        })
    })
}

/// Undo a shutdown pressed by mistake, as if it never was: the reminder still comes in the
/// evening. The ticks stay.
///
/// # Errors
///
/// `Conflict` if today wasn't shut down, or more than `UNDO_MS` ago; `Storage` if the database
/// fails.
pub fn undo<Tz: TimeZone>(db: &mut Db, now: i64, tz: &Tz) -> Result<()> {
    db.transaction(|conn| {
        let date = context(conn, now, tz)?.today.to_string();
        let mut row = today_row(conn, &date)?
            .filter(is_done)
            .ok_or_else(|| Error::conflict("The workday has not been shut down."))?;
        let since = now.saturating_sub(row.completed_at.unwrap_or(now));
        if !(0..=UNDO_MS + UNDO_GRACE_MS).contains(&since) {
            return Err(Error::conflict("This workday is over. See you tomorrow."));
        }
        row.completed_at = None;
        repo::update(conn, &mut row, now)
    })
}

/// Replace the checklist with `texts`, in order. Existing ids keep their ticks.
///
/// # Errors
///
/// `Storage` if the database fails. Empty items are left out.
pub fn set_items(db: &mut Db, texts: Vec<ItemText>, now: i64) -> Result<Vec<ShutdownItem>> {
    db.transaction(|conn| {
        seed_items(conn, now)?;
        let existing = items(conn)?;
        let mut keep = Vec::new();
        for (i, item) in texts.iter().enumerate() {
            let text = item.text.trim().to_owned();
            if text.is_empty() {
                continue;
            }
            if let Some(e) = item
                .id
                .as_ref()
                .and_then(|id| existing.iter().find(|e| &e.meta.id == id))
            {
                let mut e = e.clone();
                if e.text != text || e.position != crate::time::count(i) {
                    e.text = text;
                    e.position = crate::time::count(i);
                    repo::update(conn, &mut e, now)?;
                }
                keep.push(e.meta.id);
            } else {
                let e = ShutdownItem {
                    meta: Meta::new(now),
                    position: crate::time::count(i),
                    text,
                };
                repo::insert(conn, &e)?;
                keep.push(e.meta.id);
            }
        }
        for e in &existing {
            if !keep.contains(&e.meta.id) {
                repo::soft_delete::<ShutdownItem>(conn, &e.meta.id, now)?;
            }
        }
        repo::find(conn, "1 ORDER BY position, created_at", &[])
    })
}

/// # Errors
///
/// `Storage` if the database can't be read.
pub fn done_today(conn: &Connection, date: &str) -> Result<bool> {
    Ok(today_row(conn, date)?.is_some_and(|r| r.completed_at.is_some()))
}

/// Whether today's shutdown is done, today as `s` (the settings) places it. Read once a tick
/// and handed to reminders and blocking, which both need it.
///
/// # Errors
///
/// `Storage` if the database can't be read.
pub fn done_now<Tz: chrono::TimeZone>(
    conn: &Connection,
    s: &crate::settings::Settings,
    now: i64,
    tz: &Tz,
) -> Result<bool> {
    done_today(
        conn,
        &crate::time::local_date(now, tz, s.day_start_hour).to_string(),
    )
}

#[cfg(test)]
mod tests {
    use chrono::Utc;

    use super::*;

    /// The ritual as the command shows it: prepared, then read.
    fn shown(db: &mut Db, now: i64) -> ShutdownState {
        prepare(db, now, &Utc).unwrap();
        state(db, now, &Utc).unwrap()
    }

    /// 2026-12-05 18:00 UTC.
    const EVENING: i64 = 1_796_493_600_000;
    const HOUR: i64 = 3_600_000;

    #[test]
    fn defaults_tick_complete_and_calm_until_the_next_day() {
        let mut db = Db::open_in_memory().unwrap();
        let s = shown(&mut db, EVENING);
        assert_eq!(s.items.len(), DEFAULT_ITEMS.len());
        assert!(!s.done);
        set_checked(&mut db, &s.items[0].meta.id, true, EVENING, &Utc).unwrap();
        set_checked(&mut db, &s.items[1].meta.id, true, EVENING, &Utc).unwrap();
        set_checked(&mut db, &s.items[0].meta.id, false, EVENING, &Utc).unwrap();
        assert_eq!(
            shown(&mut db, EVENING).checked,
            vec![s.items[1].meta.id.clone()]
        );

        complete(&mut db, EVENING + HOUR, &Utc).unwrap();
        let s = shown(&mut db, EVENING + 2 * HOUR);
        assert!(s.done);
        assert_eq!(s.completed_at, Some(EVENING + HOUR));
        // 03:00 the next morning is still the same day (day starts at 04:00).
        assert!(shown(&mut db, EVENING + 9 * HOUR).done);
        let morning = shown(&mut db, EVENING + 10 * HOUR);
        assert!(!morning.done);
        assert!(morning.checked.is_empty(), "a fresh checklist each day");
    }

    #[test]
    fn cannot_shut_down_during_a_session() {
        let mut db = Db::open_in_memory().unwrap();
        crate::sessions::start(
            &mut db,
            crate::sessions::NewSession {
                intention: "x".into(),
                planned_minutes: 30,
                ..Default::default()
            },
            EVENING,
            &Utc,
        )
        .unwrap();
        assert!(complete(&mut db, EVENING + 1000, &Utc).is_err());
    }

    #[test]
    fn a_shutdown_by_mistake_is_undone_as_if_it_never_was() {
        let mut db = Db::open_in_memory().unwrap();
        assert!(undo(&mut db, EVENING, &Utc).is_err(), "nothing to undo");
        let s = shown(&mut db, EVENING);
        let first = s.items[0].meta.id.clone();
        set_checked(&mut db, &first, true, EVENING, &Utc).unwrap();
        assert_eq!(s.undo_ms_left, 0);

        complete(&mut db, EVENING, &Utc).unwrap();
        assert_eq!(shown(&mut db, EVENING + 12_000).undo_ms_left, 18_000);
        undo(&mut db, EVENING + 12_000, &Utc).unwrap();
        let s = shown(&mut db, EVENING + 12_000);
        assert_eq!((s.done, s.completed_at, s.undo_ms_left), (false, None, 0));
        assert_eq!(s.checked, vec![first], "the ticks stay");
        assert!(
            !done_today(db.conn(), "2026-12-05").unwrap(),
            "so the reminder still comes"
        );
        complete(&mut db, EVENING + HOUR, &Utc).unwrap();
        assert!(shown(&mut db, EVENING + HOUR).done);
    }

    #[test]
    fn after_thirty_seconds_the_day_is_closed() {
        let mut db = Db::open_in_memory().unwrap();
        complete(&mut db, EVENING, &Utc).unwrap();
        let s = shown(&mut db, EVENING + UNDO_MS);
        assert_eq!((s.done, s.undo_ms_left), (true, 0));
        for late in [EVENING + 33_000, EVENING + 3 * HOUR] {
            assert!(matches!(undo(&mut db, late, &Utc), Err(Error::Conflict(_))));
        }
        // Nor before it, with the clock set back.
        assert_eq!(shown(&mut db, EVENING - HOUR).undo_ms_left, 0);
        assert!(undo(&mut db, EVENING - HOUR, &Utc).is_err());
        assert!(shown(&mut db, EVENING + 3 * HOUR).done);
        // Pressed at the last moment, it still counts.
        let mut db = Db::open_in_memory().unwrap();
        complete(&mut db, EVENING, &Utc).unwrap();
        undo(&mut db, EVENING + UNDO_MS + 500, &Utc).unwrap();
    }

    #[test]
    fn a_clock_that_ran_ahead_closes_no_day_to_come() {
        let mut db = Db::open_in_memory().unwrap();
        complete(&mut db, EVENING + 24 * HOUR, &Utc).unwrap();
        // The clock is right again.
        assert!(!shown(&mut db, EVENING).done);
        assert!(!prepare(&mut db, EVENING, &Utc).unwrap(), "cleared once");
        assert!(!shown(&mut db, EVENING + 23 * HOUR).done);
    }

    #[test]
    fn a_clock_far_in_the_past_erases_no_shutdown() {
        let mut db = Db::open_in_memory().unwrap();
        for day in 0..3 {
            complete(&mut db, EVENING + day * 24 * HOUR, &Utc).unwrap();
        }
        // Started before the clock was set, as with a dead battery.
        shown(&mut db, 1_577_836_800_000);
        for day in 0..3 {
            assert!(state(&db, EVENING + day * 24 * HOUR, &Utc).unwrap().done);
        }
    }

    #[test]
    fn says_when_it_opens_again_and_that_the_review_waits() {
        // Saturday, with the review on Fridays by default.
        let mut db = Db::open_in_memory().unwrap();
        let s = shown(&mut db, EVENING);
        assert_eq!(
            (s.tomorrow_date.as_str(), s.day_start_hour, s.review_waiting),
            ("2026-12-06", 4, false)
        );
        let friday = EVENING - 24 * HOUR;
        assert!(shown(&mut db, friday).review_waiting);
        // 01:00 on Saturday is still Friday: it opens again three hours later.
        let s = shown(&mut db, friday + 7 * HOUR);
        assert_eq!(
            (s.tomorrow_date.as_str(), s.review_waiting),
            ("2026-12-05", true)
        );
        // Not without its reminder, nor once it is done.
        let set = |db: &mut Db, patch: serde_json::Value| {
            crate::settings::update(db, patch.as_object().unwrap(), friday).unwrap();
        };
        set(
            &mut db,
            serde_json::json!({ "reviewTime": "", "dayStartHour": 6 }),
        );
        let s = shown(&mut db, friday);
        assert_eq!((s.day_start_hour, s.review_waiting), (6, false));
        set(&mut db, serde_json::json!({ "reviewTime": "15:00" }));
        assert!(shown(&mut db, friday).review_waiting);
        let week = review::review_week(
            "2026-12-04".parse().unwrap(),
            chrono::Weekday::Fri,
            chrono::Weekday::Mon,
        );
        let input = serde_json::json!({
            "weekStart": week.to_string(),
            "wentWell": "",
            "change": { "kind": "freeText", "text": "" },
            "nextTargetMinutes": null,
        });
        review::save(
            &mut db,
            serde_json::from_value(input).unwrap(),
            true,
            friday,
            &Utc,
        )
        .unwrap();
        assert!(!shown(&mut db, friday).review_waiting);
    }

    #[test]
    fn a_day_an_older_version_reopened_stays_open() {
        let mut db = Db::open_in_memory().unwrap();
        complete(&mut db, EVENING, &Utc).unwrap();
        let mut row = today_row(db.conn(), "2026-12-05").unwrap().unwrap();
        row.reopened_at = Some(EVENING + HOUR);
        repo::update(db.conn(), &mut row, EVENING + HOUR).unwrap();
        assert!(!shown(&mut db, EVENING + HOUR).done);
        complete(&mut db, EVENING + 2 * HOUR, &Utc).unwrap();
        assert!(shown(&mut db, EVENING + 2 * HOUR).done);
    }

    #[test]
    fn editing_the_checklist() {
        let mut db = Db::open_in_memory().unwrap();
        let s = shown(&mut db, EVENING);
        let first = s.items[0].meta.id.clone();
        set_checked(&mut db, &first, true, EVENING, &Utc).unwrap();
        let items = set_items(
            &mut db,
            vec![
                ItemText {
                    id: None,
                    text: "Water the plants".into(),
                },
                ItemText {
                    id: Some(first.clone()),
                    text: "Inbox zero".into(),
                },
                ItemText {
                    id: None,
                    text: "   ".into(),
                },
            ],
            EVENING,
        )
        .unwrap();
        assert_eq!(
            items.iter().map(|i| i.text.as_str()).collect::<Vec<_>>(),
            ["Water the plants", "Inbox zero"]
        );
        let s = shown(&mut db, EVENING);
        assert_eq!(s.checked, vec![first]);
        // Emptying the list does not bring the defaults back.
        set_items(&mut db, vec![], EVENING).unwrap();
        crate::assert_none(shown(&mut db, EVENING).items);
    }
}
