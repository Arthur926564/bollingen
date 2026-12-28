//! Context lines for the Focus screen's start form: quiet facts drawn from your record.

use std::collections::BTreeSet;

use chrono::{Datelike, NaiveDate, TimeZone};
use rusqlite::Connection;
use serde::Serialize;
use ts_rs::TS;

use crate::db::Db;
use crate::repo;
use crate::review::{self, WeeklyReview};
use crate::scoreboard;
use crate::sessions::history::{self, LengthHistory, PickUp};
use crate::sessions::Session;
use crate::time::week_start;
use crate::Result;

/// Days without any session after which coming back is worth a word.
pub const AWAY_DAYS: i32 = 7;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct WelcomeBack {
    /// False: you have been away (no session for `AWAY_DAYS` days or more). True: you came back
    /// this week after such a gap.
    pub returned: bool,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct FocusContext {
    /// The day now, by the app's day start: a session added by hand names its day.
    pub today: String,
    pub welcome_back: Option<WelcomeBack>,
    /// Planned against timer lengths of recent sessions planned here.
    pub length_history: Option<LengthHistory>,
    /// This week's if-then plan, from last week's review.
    pub plan: Option<ActivePlan>,
    /// Where the last session stopped.
    pub pick_up: Option<PickUp>,
    /// Which of the above the start form shows, in this order (plan 3.4).
    pub lines: Vec<ContextLine>,
}

/// One quiet line above the start form. The page words it; which ones show is decided here.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub enum ContextLine {
    PickUp,
    Plan,
    Lengths,
    WelcomeBack,
}

/// At most this many lines above the start form, so it stays a form.
pub const MAX_CONTEXT_LINES: usize = 3;

/// The lines to show, most useful first.
fn lines(ctx: &FocusContext) -> Vec<ContextLine> {
    [
        (ctx.pick_up.is_some(), ContextLine::PickUp),
        (ctx.plan.is_some(), ContextLine::Plan),
        (ctx.length_history.is_some(), ContextLine::Lengths),
        (ctx.welcome_back.is_some(), ContextLine::WelcomeBack),
    ]
    .into_iter()
    .filter_map(|(shown, line)| shown.then_some(line))
    .take(MAX_CONTEXT_LINES)
    .collect()
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct ActivePlan {
    pub plan_if: String,
    pub plan_then: String,
}

/// Whether to welcome you back. Any session counts, whatever its status: coming back is coming
/// back, logged or not.
#[must_use]
pub fn welcome_back(
    session_days: &BTreeSet<NaiveDate>,
    today: NaiveDate,
    first_day: chrono::Weekday,
) -> Option<WelcomeBack> {
    let last = *session_days.range(..=today).next_back()?;
    let gap = |from: NaiveDate, to: NaiveDate| to.num_days_from_ce() - from.num_days_from_ce() - 1;
    if gap(last, today) >= AWAY_DAYS {
        return Some(WelcomeBack { returned: false });
    }
    // The first session of this week, and the one before it.
    let week = week_start(today, first_day);
    let first_this_week = *session_days.range(week..=today).next()?;
    let before = session_days.range(..first_this_week).next_back()?;
    (gap(*before, first_this_week) >= AWAY_DAYS).then_some(WelcomeBack { returned: true })
}

/// The local days on which any session started.
///
/// # Errors
///
/// `Storage` if the database can't be read.
pub fn session_days(conn: &Connection) -> Result<BTreeSet<NaiveDate>> {
    let mut stmt =
        conn.prepare("SELECT DISTINCT local_date FROM sessions WHERE deleted_at IS NULL")?;
    let rows = stmt.query_map([], |r| r.get::<_, String>(0))?;
    let mut out = BTreeSet::new();
    for row in rows {
        if let Ok(date) = row?.parse() {
            out.insert(date);
        }
    }
    Ok(out)
}

/// The session days `welcome_back` can look at: those from `AWAY_DAYS` + 1 before this week
/// up to today, and the latest one before them. Any earlier day is that far away whatever it
/// is, so the answer is the same as with every day, from two index lookups instead of a scan.
fn session_days_near(
    conn: &Connection,
    today: NaiveDate,
    first_day: chrono::Weekday,
) -> Result<BTreeSet<NaiveDate>> {
    let from =
        week_start(today, first_day) - chrono::Days::new(u64::from(AWAY_DAYS.unsigned_abs()) + 1);
    let (from, to) = (from.to_string(), today.to_string());
    let mut stmt = conn.prepare(
        "SELECT DISTINCT local_date FROM sessions
         WHERE local_date >= ?1 AND local_date <= ?2 AND deleted_at IS NULL",
    )?;
    let near = stmt.query_map([&from, &to], |r| r.get::<_, String>(0))?;
    let before: Option<String> = conn.query_row(
        "SELECT max(local_date) FROM sessions WHERE local_date < ?1 AND deleted_at IS NULL",
        [&from],
        |r| r.get(0),
    )?;
    let mut out = BTreeSet::new();
    for day in near.chain(before.map(Ok)) {
        if let Ok(date) = day?.parse() {
            out.insert(date);
        }
    }
    Ok(out)
}

/// # Errors
///
/// `Storage` if the database can't be read.
pub fn context<Tz: TimeZone>(db: &Db, now: i64, tz: &Tz) -> Result<FocusContext> {
    let conn = db.conn();
    let scoreboard::Context { today, first_day } = scoreboard::context(conn, now, tz)?;
    let days = session_days_near(conn, today, first_day)?;
    let mut ctx = FocusContext {
        today: today.to_string(),
        welcome_back: welcome_back(&days, today, first_day).filter(|w| !w.returned),
        length_history: history::length_history(
            &repo::find::<Session>(
                conn,
                "ended_at IS NOT NULL AND plan_block_key IS NULL AND no_timer_reason IS NULL
                 ORDER BY started_at DESC LIMIT 30",
                &[],
            )?,
            history::LENGTH_HISTORY_MIN,
            history::LENGTH_HISTORY_LAST,
        ),
        pick_up: history::pick_up(
            &repo::find::<Session>(
                conn,
                "ended_at IS NOT NULL ORDER BY started_at DESC LIMIT 1",
                &[],
            )?,
            today,
        ),
        plan: review::active_plan(
            &repo::find::<WeeklyReview>(conn, "completed_at IS NOT NULL", &[])?,
            today,
        )
        // A plan with nothing to say (both parts blank) is no plan.
        .filter(|r| !review::is_blank(&r.plan_if) || !review::is_blank(&r.plan_then))
        .map(|r| ActivePlan {
            plan_if: r.plan_if.clone(),
            plan_then: r.plan_then.clone(),
        }),
        lines: vec![],
    };
    ctx.lines = lines(&ctx);
    Ok(ctx)
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::Weekday;

    fn d(s: &str) -> NaiveDate {
        s.parse().unwrap()
    }

    fn days(list: &[&str]) -> BTreeSet<NaiveDate> {
        list.iter().map(|s| d(s)).collect()
    }

    fn shown(ctx: FocusContext) -> Vec<ContextLine> {
        lines(&ctx)
    }

    fn empty() -> FocusContext {
        FocusContext {
            today: "2026-12-08".into(),
            welcome_back: None,
            length_history: None,
            plan: None,
            pick_up: None,
            lines: vec![],
        }
    }

    #[test]
    fn the_start_form_shows_the_most_useful_lines_first_and_at_most_three() {
        use ContextLine::{Lengths, PickUp as Pick, Plan, WelcomeBack as Welcome};
        crate::assert_none(shown(empty()));
        let all = FocusContext {
            welcome_back: Some(WelcomeBack { returned: false }),
            length_history: Some(LengthHistory {
                count: 5,
                planned_median: 50,
                timer_median: 50,
            }),
            plan: Some(ActivePlan {
                plan_if: "it's 14:00".into(),
                plan_then: "note the urge".into(),
            }),
            pick_up: Some(PickUp {
                local_date: "2026-12-01".into(),
                intention: "Thesis".into(),
                next_step: "the base case".into(),
            }),
            ..empty()
        };
        assert_eq!(shown(all.clone()), [Pick, Plan, Lengths]);
        let no_pick_up = FocusContext {
            pick_up: None,
            ..all.clone()
        };
        assert_eq!(shown(no_pick_up), [Plan, Lengths, Welcome]);
        let welcome = FocusContext {
            welcome_back: all.welcome_back,
            ..empty()
        };
        assert_eq!(shown(welcome), [Welcome]);
    }

    const AWAY: Option<WelcomeBack> = Some(WelcomeBack { returned: false });
    const RETURNED: Option<WelcomeBack> = Some(WelcomeBack { returned: true });

    #[test]
    fn away_after_seven_empty_days() {
        // Last session Tue 12-01; 6 empty days (12-02..12-07) by Tue 12-08.
        let s = days(&["2026-11-20", "2026-12-01"]);
        assert_eq!(welcome_back(&s, d("2026-12-08"), Weekday::Mon), None);
        // 7 empty days by Wed 12-09.
        assert_eq!(welcome_back(&s, d("2026-12-09"), Weekday::Mon), AWAY);
    }

    #[test]
    fn never_any_session_is_not_a_return() {
        assert_eq!(
            welcome_back(&days(&[]), d("2026-12-09"), Weekday::Mon),
            None
        );
    }

    #[test]
    fn returned_this_week_after_a_gap() {
        // Back on Wed 12-09 after 12-01: 7 empty days in between.
        let s = days(&["2026-12-01", "2026-12-09"]);
        assert_eq!(welcome_back(&s, d("2026-12-09"), Weekday::Mon), RETURNED);
        assert_eq!(welcome_back(&s, d("2026-12-13"), Weekday::Mon), RETURNED);
        // The next week it is ordinary again.
        assert_eq!(welcome_back(&s, d("2026-12-14"), Weekday::Mon), None);
        // A shorter gap is not a return.
        let s = days(&["2026-12-02", "2026-12-09"]);
        assert_eq!(welcome_back(&s, d("2026-12-09"), Weekday::Mon), None);
    }

    #[test]
    fn return_is_judged_by_the_first_session_of_the_week() {
        // Back Mon 12-07 after 11-20, then again Fri 12-11: still the week you came back.
        let s = days(&["2026-11-20", "2026-12-07", "2026-12-11"]);
        assert_eq!(welcome_back(&s, d("2026-12-11"), Weekday::Mon), RETURNED);
        // With weeks starting Sunday the same data still holds 12-07 as the week's first.
        assert_eq!(welcome_back(&s, d("2026-12-11"), Weekday::Sun), RETURNED);
    }

    #[test]
    fn a_session_today_is_activity() {
        let s = days(&["2026-11-01", "2026-12-09"]);
        assert_eq!(
            welcome_back(&s, d("2026-12-09"), Weekday::Mon),
            RETURNED,
            "an open session started today counts"
        );
    }

    /// The bounded read gives the same answer as every session day, for every day of a few
    /// months with gaps of all lengths, and either first day of the week.
    #[test]
    fn welcome_back_reads_only_the_days_it_needs_and_answers_the_same() {
        let mut db = Db::open_in_memory().unwrap();
        let start = d("2026-01-01");
        // Session days with gaps of 0 to 12 days between them.
        let mut day = start;
        for gap in [0, 1, 6, 7, 8, 2, 12, 0, 3, 9, 1, 7, 5, 11, 0, 4] {
            day = day + chrono::Days::new(gap + 1);
            let at = day
                .and_hms_opt(12, 0, 0)
                .unwrap()
                .and_utc()
                .timestamp_millis();
            let new = crate::sessions::NewSession {
                intention: "x".into(),
                planned_minutes: 30,
                ..Default::default()
            };
            crate::sessions::start(&mut db, new, at, &chrono::Utc).unwrap();
            crate::sessions::end(&mut db, true, at + 60_000).unwrap();
        }
        let all = session_days(db.conn()).unwrap();
        for first_day in [Weekday::Mon, Weekday::Sun] {
            for offset in 0..140 {
                let today = start + chrono::Days::new(offset);
                assert_eq!(
                    welcome_back(
                        &session_days_near(db.conn(), today, first_day).unwrap(),
                        today,
                        first_day
                    ),
                    welcome_back(&all, today, first_day),
                    "{today} {first_day}"
                );
            }
        }
    }
}
