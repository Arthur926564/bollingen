//! Guided weekly review: last week's numbers, best and worst sessions, distraction patterns,
//! a reflection, next week's target and next week's deep blocks.

use chrono::{Datelike, Days, NaiveDate, TimeZone, Timelike, Weekday};
use serde::{Deserialize, Serialize};
use ts_rs::TS;

use crate::db::Db;
use crate::planner::{self, BlockKind};
use crate::repo::{self, entity, sql_enum, Meta};
use crate::scoreboard::{self, score};
use crate::sessions::{history, Distraction, Session, SessionStatus};
use crate::time::week_start;
use crate::{Error, Result};

entity! {
    #[ts(export)]
    pub struct WeeklyReview in "weekly_reviews" {
        pub week_start: String,
        pub logged_minutes: i64,
        pub target_minutes: i64,
        pub went_well: String,
        pub to_change: String,
        pub next_target_minutes: Option<i64>,
        pub completed_at: Option<i64>,
        /// Next week's plan: "if `plan_if`, then `plan_then`".
        pub plan_if: String,
        pub plan_then: String,
        /// Whether the previous review's plan happened, answered in this review.
        pub previous_plan_outcome: Option<PlanOutcome>,
    }
}

sql_enum! {
    #[ts(export)]
    pub enum PlanOutcome {
        Yes = "yes",
        Partly = "partly",
        No = "no",
    }
}

/// Longest an if-then plan may be, per part.
pub const PLAN_MAX_CHARS: usize = 280;

/// Whether a part of a plan says nothing: only spaces and full stops, as the page reads it
/// (`planSentence` drops them).
#[must_use]
pub fn is_blank(part: &str) -> bool {
    part.chars().all(|c| c == '.' || c.is_whitespace())
}

/// What the review says to change next week: free text, or an if-then plan, never both
/// (plan 3.4).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(tag = "kind", rename_all = "camelCase")]
#[ts(export)]
pub enum ReviewChange {
    FreeText {
        text: String,
    },
    #[serde(rename_all = "camelCase")]
    Plan {
        plan_if: String,
        plan_then: String,
    },
}

impl ReviewChange {
    /// How a stored review wrote it. Reviews from before the plans wrote free text only: one
    /// with text and no plan is free text; anything else, a plan (empty for a new review).
    #[must_use]
    pub fn of(r: &WeeklyReview) -> Self {
        if !r.to_change.is_empty() && !r.has_plan() {
            ReviewChange::FreeText {
                text: r.to_change.clone(),
            }
        } else {
            ReviewChange::Plan {
                plan_if: r.plan_if.clone(),
                plan_then: r.plan_then.clone(),
            }
        }
    }
}

/// One day of the review's planned-against-logged table.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct PlannedRow {
    pub date: String,
    /// Deep minutes in the day's first plan; None: the day was never planned.
    pub planned: Option<i64>,
    /// Zero for the days ahead.
    pub logged: i64,
    pub is_future: bool,
}

/// Deep time planned in the planner next to logged time, per day, with totals.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct PlannedVsLogged {
    pub rows: Vec<PlannedRow>,
    /// Planned for the days so far.
    pub planned: i64,
    pub logged: i64,
    /// Planned for the days ahead: kept out of `planned`, so a review before the week ends
    /// shows no gap the week hasn't had the chance to close.
    pub ahead: i64,
    /// Whether any day was planned in the planner at all.
    pub any_plan: bool,
}

/// `days` with each one's first-plan deep minutes, `planned` (aligned with `days`).
#[must_use]
pub fn planned_vs_logged(days: &[scoreboard::Day], planned: &[Option<i64>]) -> PlannedVsLogged {
    let rows: Vec<PlannedRow> = days
        .iter()
        .enumerate()
        .map(|(i, d)| PlannedRow {
            date: d.date.clone(),
            planned: planned.get(i).copied().flatten(),
            logged: if d.is_future { 0 } else { d.minutes },
            is_future: d.is_future,
        })
        .collect();
    let sum = |future: bool| -> i64 {
        rows.iter()
            .filter(|r| r.is_future == future)
            .filter_map(|r| r.planned)
            .sum()
    };
    PlannedVsLogged {
        planned: sum(false),
        ahead: sum(true),
        logged: rows.iter().map(|r| r.logged).sum(),
        any_plan: rows.iter().any(|r| r.planned.is_some()),
        rows,
    }
}

impl WeeklyReview {
    #[must_use]
    pub fn has_plan(&self) -> bool {
        !self.plan_if.is_empty() || !self.plan_then.is_empty()
    }
}

/// The plan to keep in view on `today`: written in the review of the week before, so it covers
/// the 7 days after its week. Reviews are completed ones; drafts never count.
#[must_use]
pub fn active_plan(reviews: &[WeeklyReview], today: NaiveDate) -> Option<&WeeklyReview> {
    reviews
        .iter()
        .filter(|r| r.completed_at.is_some() && r.has_plan())
        .filter_map(|r| Some((r.week_start.parse::<NaiveDate>().ok()?, r)))
        .filter(|(week, _)| *week + Days::new(7) <= today && today < *week + Days::new(14))
        .max_by_key(|(week, _)| *week)
        .map(|(_, r)| r)
}

/// The plan the review of `week` asks about: the latest completed review with a plan whose
/// week began 1 to 13 days earlier (so a changed first day of the week still finds it).
#[must_use]
pub fn previous_plan(reviews: &[WeeklyReview], week: NaiveDate) -> Option<&WeeklyReview> {
    reviews
        .iter()
        .filter(|r| r.completed_at.is_some() && r.has_plan())
        .filter_map(|r| Some((r.week_start.parse::<NaiveDate>().ok()?, r)))
        .filter(|(start, _)| *start < week && *start + Days::new(13) >= week)
        .max_by_key(|(start, _)| *start)
        .map(|(_, r)| r)
}

/// The week a review on `today` is about: this week from the review day on, else last week.
#[must_use]
pub fn review_week(today: NaiveDate, review_weekday: Weekday, first_day: Weekday) -> NaiveDate {
    let start = week_start(today, first_day);
    let offset = |d: Weekday| (d.num_days_from_monday() + 7 - first_day.num_days_from_monday()) % 7;
    if offset(today.weekday()) >= offset(review_weekday) {
        start
    } else {
        start - Days::new(7)
    }
}

/// Best: highest quality, then most minutes. Worst: the reverse, and never the best one.
#[must_use]
pub fn best_and_worst(sessions: &[Session]) -> (Option<&Session>, Option<&Session>) {
    let logged: Vec<&Session> = sessions.iter().filter(|s| s.logged_at.is_some()).collect();
    let rank = |s: &&Session| (s.quality.unwrap_or(0), s.logged_minutes.unwrap_or(0));
    let best = logged.iter().copied().max_by_key(rank);
    let worst = logged
        .iter()
        .copied()
        .filter(|s| best.is_some_and(|b| b.meta.id != s.meta.id))
        .min_by_key(rank);
    (best, worst)
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct DistractionPattern {
    pub total: i64,
    /// Index 0 is the first day of the week.
    pub by_day: Vec<i64>,
    /// Local hour of day, 0–23.
    pub by_hour: Vec<i64>,
    pub sessions_with_urges: i64,
    pub per_deep_hour: Option<f64>,
}

pub fn distraction_pattern<Tz: TimeZone>(
    distractions: &[Distraction],
    week: NaiveDate,
    logged_minutes: i64,
    tz: &Tz,
) -> DistractionPattern {
    let mut p = DistractionPattern {
        by_day: vec![0; 7],
        by_hour: vec![0; 24],
        ..Default::default()
    };
    let mut sessions = std::collections::BTreeSet::new();
    for d in distractions {
        let Ok(date) = d.local_date.parse::<NaiveDate>() else {
            continue;
        };
        let Some(day) = usize::try_from((date - week).num_days())
            .ok()
            .filter(|d| *d < 7)
        else {
            continue;
        };
        p.total += 1;
        p.by_day[day] += 1;
        if let Some(t) = chrono::DateTime::from_timestamp_millis(d.occurred_at) {
            p.by_hour[t.with_timezone(tz).hour() as usize] += 1;
        }
        if let Some(s) = &d.session_id {
            sessions.insert(s.clone());
        }
    }
    p.sessions_with_urges = crate::time::count(sessions.len());
    p.per_deep_hour = (logged_minutes > 0).then(|| p.total as f64 * 60.0 / logged_minutes as f64);
    p
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct DeepBlock {
    pub id: String,
    pub title: String,
    pub start_min: i64,
    pub end_min: i64,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct PlannedDay {
    pub date: String,
    pub deep_blocks: Vec<DeepBlock>,
    /// Lectures, TA hours and other fixed time: the deep blocks fit around these.
    pub commitments: Vec<DeepBlock>,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct ReviewData {
    pub week: scoreboard::Week,
    pub sessions: Vec<Session>,
    pub best: Option<Session>,
    pub worst: Option<Session>,
    pub abandoned: i64,
    pub unlogged: i64,
    /// Logged sessions whose counted minutes differ from the timer's.
    pub adjusted: i64,
    /// Counted minutes that no timer measured: those of sessions added by hand.
    pub by_hand_minutes: i64,
    /// Deep time planned in the planner next to logged time.
    pub planned: PlannedVsLogged,
    /// What the stored review says to change, and how; None before it is first saved.
    pub change: Option<ReviewChange>,
    pub distractions: DistractionPattern,
    /// Distraction notes written in session logs.
    pub distraction_notes: Vec<String>,
    pub next_week_start: String,
    pub next_week_target: i64,
    pub next_week: Vec<PlannedDay>,
    pub review: Option<WeeklyReview>,
    pub history: Vec<WeeklyReview>,
    pub review_weekday: u8,
    /// The previous review whose plan this one asks about.
    pub previous_plan: Option<WeeklyReview>,
}

fn week_sessions(db: &Db, start: NaiveDate) -> Result<Vec<Session>> {
    let (from, to) = (start.to_string(), (start + Days::new(6)).to_string());
    repo::find(
        db.conn(),
        "ended_at IS NOT NULL AND local_date BETWEEN ?1 AND ?2 ORDER BY started_at",
        &[&from, &to],
    )
}

fn review_for(db: &Db, start: &str) -> Result<Option<WeeklyReview>> {
    repo::find_one(db.conn(), "week_start = ?1", &[&start])
}

/// The week under review, from the settings' review day.
fn week_under_review(
    s: &crate::settings::Settings,
    today: NaiveDate,
    first_day: Weekday,
) -> NaiveDate {
    let review_day = crate::time::weekday_from_number(s.review_weekday).unwrap_or(Weekday::Fri);
    review_week(today, review_day, first_day)
}

/// Plans next week's days from their rules, as `load` shows them. Commands call it before
/// `load`, which only reads (plan 3.3). Whether it wrote.
///
/// # Errors
///
/// `Storage` if the database fails.
pub fn prepare<Tz: TimeZone>(db: &mut Db, now: i64, tz: &Tz) -> Result<bool> {
    db.transaction(|conn| {
        let s = crate::settings::load(conn)?;
        let c = planner::clock_from(&s, now, tz);
        let next = week_under_review(&s, c.today, c.first_day) + Days::new(7);
        planner::fill_days(conn, &c, &score::days_of_week(next), now)
    })
}

/// The review of the week under review. Only reads: see `prepare`.
///
/// # Errors
///
/// `Storage` if the database can't be read.
pub fn load<Tz: TimeZone>(db: &Db, now: i64, tz: &Tz) -> Result<ReviewData> {
    let conn = db.conn();
    let s = crate::settings::load(conn)?;
    let ctx = scoreboard::context_from(&s, now, tz);
    let start = week_under_review(&s, ctx.today, ctx.first_day);
    let next = start + Days::new(7);
    let daily = scoreboard::daily_minutes(conn)?;
    let targets = scoreboard::targets(conn)?;
    let week = scoreboard::week(start, ctx.today, &daily, &targets);
    let history: Vec<WeeklyReview> = repo::find(
        db.conn(),
        "completed_at IS NOT NULL ORDER BY week_start DESC",
        &[],
    )?;
    let sessions = week_sessions(db, start)?;
    let (best, worst) = best_and_worst(&sessions);
    let (best, worst) = (best.cloned(), worst.cloned());
    let (from, to) = (start.to_string(), (start + Days::new(6)).to_string());
    let distractions: Vec<Distraction> =
        repo::find(conn, "local_date BETWEEN ?1 AND ?2", &[&from, &to])?;
    let mut next_week = Vec::new();
    for d in score::days_of_week(next) {
        let plan = planner::load(db, Some(&d.to_string()), None, now, tz)?;
        let of_kind = |kind: BlockKind| {
            plan.blocks
                .iter()
                .filter(|b| b.kind == kind)
                .map(|b| DeepBlock {
                    id: b.id.clone(),
                    title: b.title.clone(),
                    start_min: b.start_min,
                    end_min: b.end_min,
                })
                .collect()
        };
        next_week.push(PlannedDay {
            date: d.to_string(),
            deep_blocks: of_kind(BlockKind::Deep),
            commitments: of_kind(BlockKind::Commitment),
        });
    }
    let review = review_for(db, &start.to_string())?;
    let by_hand_minutes = sessions
        .iter()
        .filter(|s| s.is_by_hand())
        .filter_map(|s| s.logged_minutes)
        .sum::<i64>();
    // Urges are noted while a timer runs: hours added by hand would only dilute the rate.
    let timed = week.total_minutes - by_hand_minutes;
    Ok(ReviewData {
        distractions: distraction_pattern(&distractions, start, timed, tz),
        distraction_notes: sessions
            .iter()
            .filter(|s| !s.distraction_notes.is_empty())
            .map(|s| s.distraction_notes.clone())
            .collect(),
        abandoned: sessions
            .iter()
            .filter(|s| s.status == SessionStatus::Abandoned)
            .count()
            .try_into()
            .unwrap_or(i64::MAX),
        unlogged: crate::time::count(sessions.iter().filter(|s| s.logged_at.is_none()).count()),
        adjusted: crate::time::count(sessions.iter().filter(|s| history::is_adjusted(s)).count()),
        by_hand_minutes,
        planned: {
            let planned = planner::first_plan_deep_minutes(db.conn(), start, start + Days::new(6))?;
            let by_day: Vec<Option<i64>> = score::days_of_week(start)
                .iter()
                .map(|d| planned.get(d).copied())
                .collect();
            planned_vs_logged(&week.days, &by_day)
        },
        next_week_start: next.to_string(),
        next_week_target: score::target_for(next, &targets),
        change: review.as_ref().map(ReviewChange::of),
        review,
        history: history.clone(),
        previous_plan: previous_plan(&history, start).cloned(),
        review_weekday: s.review_weekday,
        best,
        worst,
        sessions,
        week,
        next_week,
    })
}

#[derive(Debug, Clone, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct ReviewInput {
    pub week_start: String,
    pub went_well: String,
    pub change: ReviewChange,
    pub next_target_minutes: Option<i64>,
    #[serde(default)]
    #[ts(optional)]
    pub previous_plan_outcome: Option<PlanOutcome>,
}

/// Save the review as a draft, or complete it (which also sets next week's target).
///
/// # Errors
///
/// `Invalid` for a bad week, a target outside 0.5–100 hours, or a plan part longer than a
/// sentence; `Storage` if the database fails.
pub fn save<Tz: TimeZone>(
    db: &mut Db,
    input: ReviewInput,
    complete: bool,
    now: i64,
    tz: &Tz,
) -> Result<WeeklyReview> {
    let start: NaiveDate = input
        .week_start
        .parse()
        .map_err(|_| Error::invalid("Invalid week."))?;
    if let Some(m) = input.next_target_minutes {
        if !(30..=6000).contains(&m) {
            return Err(Error::invalid(
                "Set a weekly target between 0.5 and 100 hours.",
            ));
        }
    }
    let part = |s: &str| -> Result<String> {
        let s = s.trim();
        if s.chars().count() > PLAN_MAX_CHARS {
            return Err(Error::invalid(
                "Keep each part of the plan to one sentence.",
            ));
        }
        Ok(s.to_owned())
    };
    // Only the mode given is kept: a plan given up for free text doesn't quietly stay.
    let (to_change, plan_if, plan_then) = match &input.change {
        ReviewChange::FreeText { text } => (text.trim().to_owned(), String::new(), String::new()),
        ReviewChange::Plan { plan_if, plan_then } => {
            (String::new(), part(plan_if)?, part(plan_then)?)
        }
    };
    db.transaction(|conn| {
        let daily = scoreboard::daily_minutes(conn)?;
        let targets = scoreboard::targets(conn)?;
        let target = score::target_for(start, &targets);
        let next = start + Days::new(7);
        let existing: Option<WeeklyReview> =
            repo::find_one(conn, "week_start = ?1", &[&input.week_start])?;
        let exists = existing.is_some();
        let mut r = existing.unwrap_or_else(|| WeeklyReview {
            meta: Meta::new(now),
            week_start: start.to_string(),
            logged_minutes: 0,
            target_minutes: target,
            went_well: String::new(),
            to_change: String::new(),
            next_target_minutes: None,
            completed_at: None,
            plan_if: String::new(),
            plan_then: String::new(),
            previous_plan_outcome: None,
        });
        // Snapshot the numbers as they stood when the review was written.
        r.logged_minutes = score::week_total(&daily, start);
        r.target_minutes = target;
        r.went_well = input.went_well.trim().to_owned();
        r.to_change = to_change;
        // A draft whose target is the one already in force says nothing about it: kept, it would
        // come back over one set on the Scoreboard before the review is completed.
        let draft = !complete && r.completed_at.is_none();
        r.next_target_minutes = input
            .next_target_minutes
            .filter(|m| !(draft && *m == score::target_for(next, &targets)));
        r.plan_if = plan_if;
        r.plan_then = plan_then;
        r.previous_plan_outcome = input.previous_plan_outcome;
        if complete {
            r.completed_at = Some(now);
        }
        if exists {
            repo::update(conn, &mut r, now)?;
        } else {
            repo::insert(conn, &r)?;
        }
        if let (true, Some(m)) = (complete, input.next_target_minutes) {
            scoreboard::put_target(conn, m, Some(next), now, tz)?;
        }
        Ok(r)
    })
}

/// # Errors
///
/// `Storage` if the database can't be read.
pub fn done_for_week(db: &Db, start: NaiveDate) -> Result<bool> {
    Ok(review_for(db, &start.to_string())?.is_some_and(|r| r.completed_at.is_some()))
}

#[cfg(test)]
mod tests {
    use chrono::Utc;

    use super::*;
    use crate::sessions::{self, NewSession, SessionLog};

    fn day(date: &str, minutes: i64, is_future: bool) -> scoreboard::Day {
        scoreboard::Day {
            date: date.into(),
            minutes,
            level: 0,
            is_future,
        }
    }

    #[test]
    fn planned_pairs_each_day_with_what_was_logged_and_totals_the_days_so_far() {
        let days = [
            day("2026-12-07", 90, false),
            day("2026-12-08", 0, false),
            day("2026-12-09", 30, true),
        ];
        let t = planned_vs_logged(&days, &[Some(120), None, Some(60)]);
        let rows: Vec<_> = t.rows.iter().map(|r| (r.planned, r.logged)).collect();
        assert_eq!(
            rows,
            [(Some(120), 90), (None, 0), (Some(60), 0)],
            "the future logs nothing"
        );
        assert_eq!(
            (t.planned, t.logged, t.ahead, t.any_plan),
            (120, 90, 60, true)
        );
        let none = planned_vs_logged(&[day("2026-12-07", 45, false)], &[None]);
        assert_eq!((none.planned, none.logged, none.any_plan), (0, 45, false));
    }

    #[test]
    fn a_review_keeps_only_the_change_it_was_given() {
        let mut db = Db::open_in_memory().unwrap();
        let input = |change: ReviewChange| ReviewInput {
            week_start: "2026-11-30".into(),
            went_well: String::new(),
            change,
            next_target_minutes: None,
            previous_plan_outcome: None,
        };
        let plan = ReviewChange::Plan {
            plan_if: "it's 14:00".into(),
            plan_then: "I close chat".into(),
        };
        let r = save(&mut db, input(plan.clone()), false, T0, &Utc).unwrap();
        assert_eq!(ReviewChange::of(&r), plan);
        // Given up for free text: the plan doesn't quietly stay.
        let text = ReviewChange::FreeText {
            text: "Phone away".into(),
        };
        let r = save(&mut db, input(text.clone()), false, T0, &Utc).unwrap();
        assert_eq!((r.plan_if.as_str(), r.plan_then.as_str()), ("", ""));
        assert_eq!(ReviewChange::of(&r), text);
        assert_eq!(load(&db, T0, &Utc).unwrap().change, Some(text));
    }

    #[test]
    fn a_part_of_a_plan_with_only_spaces_and_full_stops_is_blank() {
        assert!(is_blank("") && is_blank("  . ") && is_blank("..."));
        assert!(!is_blank(" note it. "));
    }

    fn d(s: &str) -> NaiveDate {
        s.parse().unwrap()
    }

    #[test]
    fn which_week_is_reviewed() {
        // 2026-12-04 is a Friday; weeks start on Monday 11-30.
        let fri = Weekday::Fri;
        assert_eq!(
            review_week(d("2026-12-04"), fri, Weekday::Mon),
            d("2026-11-30")
        );
        assert_eq!(
            review_week(d("2026-12-06"), fri, Weekday::Mon),
            d("2026-11-30")
        );
        assert_eq!(
            review_week(d("2026-12-03"), fri, Weekday::Mon),
            d("2026-11-23")
        );
        // Review on Sunday with Sunday-first weeks: the week that starts that day.
        assert_eq!(
            review_week(d("2026-12-06"), Weekday::Sun, Weekday::Sun),
            d("2026-12-06")
        );
        // Review on Monday with Monday weeks: Monday reviews the week just begun… unless
        // that is not what you want; then pick Sunday as the review day.
        assert_eq!(
            review_week(d("2026-12-07"), Weekday::Mon, Weekday::Mon),
            d("2026-12-07")
        );
    }

    const T0: i64 = 1_796_464_800_000; // 2026-12-05 10:00 UTC, Saturday

    fn work(db: &mut Db, at: i64, minutes: i64, quality: i64) -> String {
        sessions::start(
            db,
            NewSession {
                intention: format!("q{quality}m{minutes}"),
                planned_minutes: 60,
                ..Default::default()
            },
            at,
            &Utc,
        )
        .unwrap();
        let id = sessions::end(db, false, at + minutes * 60_000)
            .unwrap()
            .session
            .meta
            .id;
        sessions::log(
            db,
            &id,
            SessionLog {
                minutes,
                quality,
                accomplished: String::new(),
                distraction_notes: if quality < 3 {
                    "phone".into()
                } else {
                    String::new()
                },
                next_step: None,
            },
            at + minutes * 60_000,
        )
        .unwrap();
        id
    }

    #[test]
    fn best_worst_and_patterns() {
        let mut db = Db::open_in_memory().unwrap();
        db.conn()
            .execute(
                "INSERT INTO settings VALUES ('s', 1, 1, NULL, 'reviewWeekday', '6')",
                [],
            )
            .unwrap();
        let a = work(&mut db, T0 - 4 * 86_400_000, 90, 5);
        work(&mut db, T0 - 3 * 86_400_000, 30, 5);
        let c = work(&mut db, T0 - 2 * 86_400_000, 60, 2);
        sessions::start(
            &mut db,
            NewSession {
                intention: "x".into(),
                planned_minutes: 30,
                ..Default::default()
            },
            T0,
            &Utc,
        )
        .unwrap();
        sessions::record_distraction(&mut db, "", T0 + 60_000, &Utc).unwrap();
        sessions::record_distraction(&mut db, "", T0 + 120_000, &Utc).unwrap();
        sessions::end(&mut db, true, T0 + 600_000).unwrap();

        let r = load(&db, T0 + 3_600_000, &Utc).unwrap();
        assert_eq!(r.week.start, "2026-11-30");
        assert_eq!(r.week.total_minutes, 180);
        assert_eq!(r.best.unwrap().meta.id, a);
        assert_eq!(r.worst.unwrap().meta.id, c);
        assert_eq!((r.abandoned, r.unlogged), (1, 1));
        assert_eq!(r.distractions.total, 2);
        assert_eq!(r.distractions.by_day[5], 2);
        assert_eq!(r.distractions.by_hour[10], 2);
        assert_eq!(r.distractions.sessions_with_urges, 1);
        assert_eq!(r.distraction_notes, vec!["phone".to_string()]);
        assert_eq!(r.next_week_start, "2026-12-07");
        assert_eq!(r.next_week.len(), 7);

        // A session taken back no longer counts, nor do its urges.
        let ended_early = &r.sessions[3].meta.id;
        sessions::delete(&mut db, ended_early, T0 + 3_600_000).unwrap();
        let r = load(&db, T0 + 3_600_000, &Utc).unwrap();
        assert_eq!((r.abandoned, r.sessions.len()), (0, 3));
        assert_eq!(
            (r.distractions.total, r.distractions.sessions_with_urges),
            (0, 0)
        );
    }

    #[test]
    fn hours_added_by_hand_are_counted_apart_and_dilute_no_rate() {
        let mut db = Db::open_in_memory().unwrap();
        work(&mut db, T0 - 4 * 86_400_000, 60, 5);
        sessions::record_distraction(&mut db, "", T0 - 60_000, &Utc).unwrap();
        let rate = |db: &Db| {
            let r = load(db, T0, &Utc).unwrap();
            (
                r.week.total_minutes,
                r.by_hand_minutes,
                r.distractions.per_deep_hour,
            )
        };
        // The review day is Friday; on this Saturday it is about this week.
        assert_eq!(rate(&db), (60, 0, Some(1.0)));
        let by_hand = sessions::SessionByHand {
            intention: "Read".into(),
            date: "2026-12-04".into(),
            start_min: 9 * 60,
            no_timer_reason: "In the library".into(),
            log: SessionLog {
                minutes: 120,
                quality: 4,
                accomplished: "Two papers".into(),
                distraction_notes: String::new(),
                next_step: None,
            },
        };
        sessions::add_by_hand(&mut db, by_hand, T0, &Utc).unwrap();
        assert_eq!(rate(&db), (180, 120, Some(1.0)));
    }

    #[test]
    fn adjusted_minutes_and_the_morning_plan() {
        let mut db = Db::open_in_memory().unwrap();
        work(&mut db, T0 - 4 * 86_400_000, 90, 5);
        let id = work(&mut db, T0 - 3 * 86_400_000, 30, 4);
        // `work` ends without heartbeats; give both sessions a timer equal to their log.
        db.conn()
            .execute(
                "UPDATE sessions SET focused_ms = logged_minutes * 60000",
                [],
            )
            .unwrap();
        // Count 20 minutes for a session the timer measured at 30.
        sessions::log(
            &mut db,
            &id,
            SessionLog {
                minutes: 20,
                quality: 4,
                accomplished: String::new(),
                distraction_notes: String::new(),
                next_step: None,
            },
            T0,
        )
        .unwrap();
        let deep = |start, end| planner::Draft {
            id: None,
            key: None,
            kind: BlockKind::Deep,
            title: "Proofs".into(),
            start_min: start,
            end_min: end,
            recurring_id: None,
            event_id: None,
        };
        planner::save(
            &mut db,
            "2026-12-05",
            vec![deep(660, 780), deep(840, 870)],
            T0,
            &Utc,
        )
        .unwrap();

        let r = load(&db, T0 + 3_600_000, &Utc).unwrap();
        assert_eq!(r.adjusted, 1);
        assert_eq!(
            r.planned.rows.iter().map(|d| d.planned).collect::<Vec<_>>(),
            vec![None, None, None, None, None, Some(150), None],
            "Saturday's first plan; days never planned are None"
        );
    }

    #[test]
    fn completing_sets_next_weeks_target_and_keeps_history() {
        let mut db = Db::open_in_memory().unwrap();
        let input = ReviewInput {
            week_start: "2026-11-30".into(),
            went_well: "Mornings".into(),
            change: ReviewChange::FreeText {
                text: "Phone out of the room".into(),
            },
            next_target_minutes: Some(720),
            previous_plan_outcome: None,
        };
        save(&mut db, input.clone(), false, T0, &Utc).unwrap();
        assert!(!done_for_week(&db, d("2026-11-30")).unwrap());
        save(&mut db, input, true, T0 + 1000, &Utc).unwrap();
        assert!(done_for_week(&db, d("2026-11-30")).unwrap());
        let targets = scoreboard::targets(db.conn()).unwrap();
        assert_eq!(score::target_for(d("2026-12-07"), &targets), 720);
        assert_eq!(
            score::target_for(d("2026-11-30"), &targets),
            score::DEFAULT_TARGET_MINUTES
        );
        let r = load(&db, T0, &Utc).unwrap();
        assert_eq!(r.history.len(), 1);
        assert_eq!(r.review.unwrap().to_change, "Phone out of the room");
    }

    #[test]
    fn a_draft_keeps_only_a_target_you_changed() {
        let mut db = Db::open_in_memory().unwrap();
        let input = |target| ReviewInput {
            week_start: "2026-11-30".into(),
            went_well: String::new(),
            change: ReviewChange::FreeText {
                text: String::new(),
            },
            next_target_minutes: Some(target),
            previous_plan_outcome: None,
        };
        let draft = |db: &mut Db, target| {
            let r = save(db, input(target), false, T0, &Utc).unwrap();
            r.next_target_minutes
        };
        assert_eq!(draft(&mut db, score::DEFAULT_TARGET_MINUTES), None);
        assert_eq!(draft(&mut db, 720), Some(720));
        scoreboard::set_target(&mut db, 900, None, T0, &Utc).unwrap();
        let shown = load(&db, T0, &Utc).unwrap();
        assert_eq!(shown.next_week_target, 900);
        let kept = shown.review.unwrap().next_target_minutes;
        assert_eq!(kept, None, "the 720 typed before it is older");
        assert_eq!(draft(&mut db, 900), None);
        // A completed one keeps what it chose, for the record.
        save(&mut db, input(900), true, T0, &Utc).unwrap();
        assert_eq!(draft(&mut db, 900), Some(900));
    }

    #[test]
    fn a_target_that_cant_be_stored_leaves_no_completed_review() {
        let mut db = Db::open_in_memory().unwrap();
        db.conn()
            .execute_batch(
                "CREATE TRIGGER full BEFORE INSERT ON week_targets
                 BEGIN SELECT RAISE(ABORT, 'disk full'); END;",
            )
            .unwrap();
        let input = ReviewInput {
            week_start: "2026-11-30".into(),
            went_well: "Mornings".into(),
            change: ReviewChange::FreeText {
                text: String::new(),
            },
            next_target_minutes: Some(720),
            previous_plan_outcome: None,
        };
        save(&mut db, input, true, T0, &Utc).unwrap_err();
        assert!(review_for(&db, "2026-11-30").unwrap().is_none());
    }

    fn reviewed(week: &str, plan: (&str, &str), completed: bool) -> WeeklyReview {
        WeeklyReview {
            meta: Meta::new(0),
            week_start: week.into(),
            logged_minutes: 0,
            target_minutes: 600,
            went_well: String::new(),
            to_change: String::new(),
            next_target_minutes: None,
            completed_at: completed.then_some(1),
            plan_if: plan.0.into(),
            plan_then: plan.1.into(),
            previous_plan_outcome: None,
        }
    }

    const PLAN: (&str, &str) = ("it's 14:00 and I want chat", "I note the urge");

    #[test]
    fn the_active_plan_covers_the_week_after_its_review() {
        let reviews = vec![reviewed("2026-11-30", PLAN, true)];
        let on = |day: &str| active_plan(&reviews, d(day)).map(|r| r.week_start.as_str());
        assert_eq!(
            on("2026-12-04"),
            None,
            "not during the reviewed week itself"
        );
        assert_eq!(on("2026-12-07"), Some("2026-11-30"));
        assert_eq!(on("2026-12-13"), Some("2026-11-30"));
        assert_eq!(on("2026-12-14"), None, "gone after a week");

        let skipped = vec![
            reviewed("2026-11-30", PLAN, true),
            reviewed("2026-12-07", PLAN, false),
        ];
        assert_eq!(
            active_plan(&skipped, d("2026-12-15")),
            None,
            "a draft never counts, and the old plan has expired"
        );
        let empty = vec![reviewed("2026-11-30", ("", ""), true)];
        assert_eq!(active_plan(&empty, d("2026-12-08")), None);
        let one_part = vec![reviewed("2026-11-30", ("", "I start at 9"), true)];
        assert!(active_plan(&one_part, d("2026-12-08")).is_some());
    }

    #[test]
    fn the_next_review_asks_about_the_previous_plan() {
        let reviews = vec![
            reviewed("2026-11-23", ("older", "plan"), true),
            reviewed("2026-11-30", PLAN, true),
        ];
        let asked = |week: &str| previous_plan(&reviews, d(week)).map(|r| r.week_start.as_str());
        assert_eq!(asked("2026-12-07"), Some("2026-11-30"));
        assert_eq!(asked("2026-11-30"), Some("2026-11-23"));
        // Weeks now start on Sunday: 2026-12-06 is still within reach.
        assert_eq!(asked("2026-12-06"), Some("2026-11-30"));
        // Two weeks without a review: nothing to ask about.
        assert_eq!(asked("2026-12-21"), None);
        assert_eq!(previous_plan(&reviews[..0], d("2026-12-07")), None);
    }

    #[test]
    fn the_plan_is_saved_trimmed_and_kept_short() {
        let mut db = Db::open_in_memory().unwrap();
        let input = |plan_if: &str| ReviewInput {
            week_start: "2026-11-30".into(),
            went_well: String::new(),
            change: ReviewChange::Plan {
                plan_if: plan_if.into(),
                plan_then: " I note the urge ".into(),
            },
            next_target_minutes: None,
            previous_plan_outcome: Some(PlanOutcome::No),
        };
        let r = save(&mut db, input(" it's 14:00 "), true, T0, &Utc).unwrap();
        assert_eq!(
            (r.plan_if.as_str(), r.plan_then.as_str()),
            ("it's 14:00", "I note the urge")
        );
        assert_eq!(r.previous_plan_outcome, Some(PlanOutcome::No));
        let long = "x".repeat(PLAN_MAX_CHARS + 1);
        assert_eq!(
            save(&mut db, input(&long), true, T0, &Utc)
                .unwrap_err()
                .kind(),
            crate::ErrorKind::Invalid
        );
        let stored: WeeklyReview = repo::find_one(db.conn(), "", &[]).unwrap().unwrap();
        assert_eq!(
            stored.plan_if, "it's 14:00",
            "a refused save changes nothing"
        );
    }
}
