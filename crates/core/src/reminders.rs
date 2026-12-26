//! When to send the only two scheduled notifications: shutdown time and weekly review.

use chrono::{Datelike, NaiveDate, TimeZone};

use crate::db::Db;
use crate::{planner, review, settings, Result};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Reminder {
    Shutdown,
    WeeklyReview,
}

#[derive(Debug, Clone, Default)]
pub struct Sent {
    pub shutdown: Option<NaiveDate>,
    pub review: Option<NaiveDate>,
}

pub struct Facts {
    pub today: NaiveDate,
    /// Minutes since local midnight of `today` (may exceed 1440 before the day starts).
    pub now_min: i64,
    pub shutdown_min: Option<u32>,
    pub shutdown_done: bool,
    pub review_weekday: u8,
    pub review_min: Option<u32>,
    pub review_done: bool,
}

/// Reminders due now. Each fires at most once per day, never after the thing is done, and none
/// after the shutdown: the app is closed until the next day (D61).
#[must_use]
pub fn due(f: &Facts, sent: &Sent) -> Vec<Reminder> {
    let mut out = Vec::new();
    if f.shutdown_done {
        return out;
    }
    if let Some(at) = f.shutdown_min {
        if f.now_min >= i64::from(at) && sent.shutdown != Some(f.today) {
            out.push(Reminder::Shutdown);
        }
    }
    if let Some(at) = f.review_min {
        let is_day = f.today.weekday().number_from_monday() == u32::from(f.review_weekday);
        if is_day && f.now_min >= i64::from(at) && !f.review_done && sent.review != Some(f.today) {
            out.push(Reminder::WeeklyReview);
        }
    }
    out
}

/// Reminders due now; records them in `sent` so each fires once a day. `s` and
/// `shutdown_done` (`shutdown::done_now`): read once a tick by the caller.
///
/// # Errors
///
/// `Storage` if the database can't be read.
pub fn check<Tz: TimeZone>(
    db: &Db,
    s: &settings::Settings,
    shutdown_done: bool,
    now: i64,
    tz: &Tz,
    sent: &mut Sent,
) -> Result<Vec<Reminder>> {
    let c = planner::clock_from(s, now, tz);
    let review_day =
        crate::time::weekday_from_number(s.review_weekday).unwrap_or(chrono::Weekday::Fri);
    // A time before the day starts is late that night (00:30 with a day from 04:00): `now_min`
    // counts on past midnight until then.
    let at = |hhmm: &str| {
        settings::parse_hhmm(hhmm).map(|m| {
            if m < s.day_start_hour * 60 {
                m + 24 * 60
            } else {
                m
            }
        })
    };
    let mut facts = Facts {
        today: c.today,
        now_min: c.now_min,
        shutdown_min: at(&s.shutdown_time),
        shutdown_done,
        review_weekday: s.review_weekday,
        review_min: at(&s.review_time),
        review_done: false,
    };
    let mut out = due(&facts, sent);
    // Whether the review is done matters only once its reminder would go: read it then, not
    // every second of the week.
    if out.contains(&Reminder::WeeklyReview) {
        facts.review_done =
            review::done_for_week(db, review::review_week(c.today, review_day, c.first_day))?;
        out = due(&facts, sent);
    }
    for r in &out {
        match r {
            Reminder::Shutdown => sent.shutdown = Some(c.today),
            Reminder::WeeklyReview => sent.review = Some(c.today),
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::shutdown;

    fn facts(now_min: i64) -> Facts {
        Facts {
            today: "2026-12-04".parse().unwrap(), // a Friday
            now_min,
            shutdown_min: Some(1050),
            shutdown_done: false,
            review_weekday: 5,
            review_min: Some(900),
            review_done: false,
        }
    }

    #[test]
    fn fires_once_after_the_time() {
        let none = Sent::default();
        crate::assert_none(due(&facts(800), &none));
        assert_eq!(due(&facts(950), &none), vec![Reminder::WeeklyReview]);
        assert_eq!(
            due(&facts(1100), &none),
            vec![Reminder::Shutdown, Reminder::WeeklyReview]
        );
        let sent = Sent {
            shutdown: Some(facts(0).today),
            review: Some(facts(0).today),
        };
        crate::assert_none(due(&facts(1100), &sent));
    }

    #[test]
    fn nothing_calls_you_back_after_the_shutdown() {
        let mut f = facts(1100);
        assert_eq!(due(&f, &Sent::default()).len(), 2);
        f.shutdown_done = true;
        crate::assert_none(due(&f, &Sent::default()));
    }

    #[test]
    fn check_reads_settings_and_state() {
        use chrono::Utc;
        let mut db = Db::open_in_memory().unwrap();
        // Friday 2026-12-04 18:00 UTC: after both default times (17:30, Fri 15:00).
        let now = 1_796_407_200_000;
        // As a tick calls it: the settings and today's shutdown read first.
        let run = |db: &Db, now: i64, sent: &mut Sent| {
            let s = settings::load(db.conn()).unwrap();
            let done = shutdown::done_now(db.conn(), &s, now, &Utc).unwrap();
            check(db, &s, done, now, &Utc, sent).unwrap()
        };
        let mut sent = Sent::default();
        assert_eq!(
            run(&db, now, &mut sent),
            vec![Reminder::Shutdown, Reminder::WeeklyReview]
        );
        crate::assert_none(run(&db, now + 60_000, &mut sent));
        shutdown::complete(&mut db, now, &Utc).unwrap();
        assert!(run(&db, now, &mut Sent::default())
            .iter()
            .all(|r| *r != Reminder::Shutdown));
        // A completed review silences its reminder (read only when the reminder would go).
        let week = review::review_week(
            chrono::NaiveDate::from_ymd_opt(2026, 12, 4).unwrap(),
            chrono::Weekday::Fri,
            chrono::Weekday::Mon,
        );
        let input = review::ReviewInput {
            week_start: week.to_string(),
            went_well: String::new(),
            change: review::ReviewChange::FreeText {
                text: String::new(),
            },
            next_target_minutes: None,
            previous_plan_outcome: None,
        };
        review::save(&mut db, input, true, now, &Utc).unwrap();
        crate::assert_none(run(&db, now, &mut Sent::default()));
    }

    #[test]
    fn a_time_before_the_day_starts_is_late_that_night() {
        use chrono::Utc;
        let db = Db::open_in_memory().unwrap();
        let mut s = settings::load(db.conn()).unwrap();
        s.shutdown_time = "00:30".into();
        s.review_time = "03:59".into();
        s.review_weekday = 5;
        // Hours after the midnight that starts Friday 2026-12-04.
        let at = |s: &settings::Settings, h: f64, sent: &mut Sent| {
            #[expect(clippy::cast_possible_truncation, reason = "a few hours")]
            let now = 1_796_342_400_000 + (h * 3_600_000.0) as i64;
            check(&db, s, false, now, &Utc, sent).unwrap()
        };
        let sent = &mut Sent::default();
        crate::assert_none(at(&s, 8.0, sent));
        crate::assert_none(at(&s, 24.0, sent));
        assert_eq!(at(&s, 24.5, sent), [Reminder::Shutdown]);
        crate::assert_none(at(&s, 25.0, sent));
        assert_eq!(at(&s, 27.99, sent), [Reminder::WeeklyReview], "Friday's");
        crate::assert_none(at(&s, 28.0, sent));
        assert_eq!(at(&s, 48.5, sent), [Reminder::Shutdown], "the next night");
        // From the day's start on, and with a day from midnight, it is a time of that day.
        s.shutdown_time = "04:00".into();
        assert_eq!(at(&s, 4.0, &mut Sent::default()), [Reminder::Shutdown]);
        s.shutdown_time = "00:30".into();
        s.day_start_hour = 0;
        assert_eq!(at(&s, 0.5, &mut Sent::default()), [Reminder::Shutdown]);
    }

    #[test]
    fn respects_done_off_and_the_review_day() {
        let mut f = facts(1100);
        f.shutdown_done = true;
        f.review_done = true;
        crate::assert_none(due(&f, &Sent::default()));
        let mut f = facts(1100);
        f.shutdown_min = None;
        f.review_weekday = 1;
        crate::assert_none(due(&f, &Sent::default()));
    }
}
