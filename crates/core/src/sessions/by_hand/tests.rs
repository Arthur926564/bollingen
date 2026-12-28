use chrono::{DateTime, Utc};
use chrono_tz::Europe::Zurich;

use super::*;
use crate::focus;
use crate::sessions::{
    self, delete, end, history, log, pause, restore, resume, start, tick, NewSession,
};

/// The sample session: 90 minutes from 14:00 on Tuesday 8 December 2026, in Zurich.
fn by_hand() -> SessionByHand {
    SessionByHand {
        intention: " Read the Pottier paper ".into(),
        date: "2026-12-08".into(),
        start_min: 14 * 60,
        no_timer_reason: " In the library, without my laptop ".into(),
        log: SessionLog {
            minutes: 90,
            quality: 4,
            accomplished: "Notes on sections 1 to 3".into(),
            distraction_notes: String::new(),
            next_step: None,
        },
    }
}

fn at(rfc3339: &str) -> i64 {
    DateTime::parse_from_rfc3339(rfc3339)
        .unwrap()
        .timestamp_millis()
}

/// That Tuesday at `hour_min`.
fn tuesday(hour_min: &str) -> i64 {
    at(&format!("2026-12-08T{hour_min}:00+01:00"))
}

fn db() -> Db {
    Db::open_in_memory().unwrap()
}

fn add(db: &mut Db, new: SessionByHand, now: i64) -> Result<Session> {
    add_by_hand(db, new, now, &Zurich)
}

fn message(refused: Result<impl std::fmt::Debug>) -> String {
    refused.unwrap_err().to_string()
}

/// A session the timer ran for, paused at each `(from, to)`, and ended: its id.
fn timed(db: &mut Db, from: i64, to: i64, paused: &[(i64, i64)]) -> String {
    let new = NewSession {
        intention: "Thesis".into(),
        planned_minutes: 60,
        ..NewSession::default()
    };
    let id = start(db, new, from, &Zurich).unwrap().session.meta.id;
    // The app was there all along: no gap to reconcile.
    let mut now = from;
    let mut live = |db: &mut Db, until: i64| {
        while now < until {
            now = until.min(now + 60_000);
            tick(db, now).unwrap();
        }
    };
    for &(a, b) in paused {
        live(db, a);
        pause(db, a).unwrap();
        live(db, b);
        resume(db, b).unwrap();
    }
    live(db, to);
    end(db, false, to).unwrap();
    id
}

#[test]
fn it_is_kept_as_a_logged_session_without_a_timer() {
    let mut db = db();
    let s = add(&mut db, by_hand(), tuesday("18:00")).unwrap();
    assert_eq!(repo::get::<Session>(db.conn(), &s.meta.id).unwrap(), s);
    assert_eq!(s.intention, "Read the Pottier paper");
    assert_eq!(
        s.no_timer_reason.as_deref(),
        Some("In the library, without my laptop")
    );
    assert_eq!(s.local_date, "2026-12-08");
    assert_eq!(
        (s.started_at, s.ended_at),
        (tuesday("14:00"), Some(tuesday("15:30")))
    );
    assert_eq!((s.logged_minutes, s.focused_ms), (Some(90), None));
    assert_eq!(s.logged_at, Some(tuesday("18:00")));
    assert!(s.is_by_hand());
    assert!(
        !history::is_adjusted(&s),
        "there is no timer to differ from"
    );
    crate::assert_none(sessions::awaiting_log(&db).unwrap());
    let total: i64 = crate::scoreboard::daily_minutes(db.conn())
        .unwrap()
        .values()
        .sum();
    assert_eq!(total, 90);
}

#[test]
fn it_says_what_got_done_and_why_no_timer_ran() {
    let mut db = db();
    let mut refused = |change: fn(&mut SessionByHand)| {
        // On Monday: none of these would end later than now, a reason of its own.
        let mut new = by_hand();
        new.date = "2026-12-07".into();
        change(&mut new);
        assert!(matches!(
            add(&mut db, new, tuesday("18:00")),
            Err(Error::Invalid(_))
        ));
    };
    refused(|s| s.intention = "  ".into());
    refused(|s| s.no_timer_reason = " \n".into());
    refused(|s| s.no_timer_reason = "x".repeat(REASON_MAX_CHARS + 1));
    refused(|s| s.log.accomplished = " ".into());
    refused(|s| s.log.minutes = 0);
    refused(|s| s.log.minutes = 721);
    refused(|s| s.log.quality = 0);
    refused(|s| s.start_min = -1);
    refused(|s| s.start_min = 1440);
    assert!(sessions::recent(&db, 9).unwrap().is_empty());
}

#[test]
fn only_today_and_yesterday() {
    let mut db = db();
    let on = |date: &str| SessionByHand {
        date: date.into(),
        ..by_hand()
    };
    // Wednesday at 01:30 is still Tuesday: the day starts at 04:00.
    let night = at("2026-12-09T01:30:00+01:00");
    assert!(add(&mut db, on("2026-12-09"), night).is_err());
    assert!(add(&mut db, on("2026-12-06"), night).is_err());
    assert!(add(&mut db, on("tuesday"), night).is_err());
    add(&mut db, on("2026-12-07"), night).unwrap();
    add(&mut db, on("2026-12-08"), night).unwrap();
}

#[test]
fn it_has_to_be_over() {
    let mut db = db();
    let early = add(&mut db, by_hand(), tuesday("15:29"));
    assert_eq!(
        message(early),
        "That would end on Tuesday at 15:30, which is still to come. Check the day and the time."
    );
    add(&mut db, by_hand(), tuesday("15:30")).unwrap();
}

#[test]
fn a_time_before_the_day_starts_is_that_night() {
    let one = |date: &str| SessionByHand {
        date: date.into(),
        start_min: 60,
        ..by_hand()
    };
    let mut db = db();
    // At 10:00 on Tuesday, "Monday 01:00" is last night, and "today 01:00" is still to come.
    let last_night = add(&mut db, one("2026-12-07"), tuesday("10:00")).unwrap();
    assert_eq!(last_night.started_at, tuesday("01:00"));
    assert_eq!(last_night.local_date, "2026-12-07");
    let to_come = message(add(&mut db, one("2026-12-08"), tuesday("10:00")));
    assert!(to_come.contains("on Wednesday at 02:30,"), "{to_come}");

    // With days that start at midnight, 01:00 is simply early that day.
    let midnight = settings::Settings {
        day_start_hour: 0,
        ..Default::default()
    };
    let mut db = Db::open_in_memory().unwrap();
    settings::save(&mut db, &midnight, tuesday("00:00")).unwrap();
    let early = add(&mut db, one("2026-12-08"), tuesday("10:00")).unwrap();
    assert_eq!(
        (early.started_at, early.local_date.as_str()),
        (tuesday("01:00"), "2026-12-08")
    );
}

#[test]
fn the_day_it_is_added_to_is_the_day_it_started_when_clocks_change() {
    let mut db = db();
    let night = |date: &str, start_min| SessionByHand {
        date: date.into(),
        start_min,
        ..by_hand()
    };
    // Zurich springs forward 02:00 → 03:00 on Sunday 2026-03-29, still Saturday's night.
    let sunday = at("2026-03-29T12:00:00+02:00");
    assert!(add(&mut db, night("2026-03-28", 150), sunday).is_err());
    let s = add(&mut db, night("2026-03-28", 180), sunday).unwrap();
    assert_eq!(s.started_at, at("2026-03-29T03:00:00+02:00"));
    let s = add(&mut db, night("2026-03-29", 9 * 60), sunday).unwrap();
    assert_eq!(s.started_at, at("2026-03-29T09:00:00+02:00"));
    // And back, 03:00 → 02:00, on 2026-10-25: the first of the two 02:30.
    let s = add(
        &mut db,
        night("2026-10-24", 150),
        at("2026-10-25T12:00:00+01:00"),
    )
    .unwrap();
    assert_eq!(s.started_at, at("2026-10-25T02:30:00+02:00"));
    for s in sessions::recent(&db, 9).unwrap() {
        assert_eq!(
            time::local_date(s.started_at, &Zurich, 4).to_string(),
            s.local_date
        );
    }
}

#[test]
fn the_same_minutes_never_count_twice() {
    let mut db = db();
    // Ends 20 seconds into 14:00: less than a minute in common is none.
    let before = tuesday("14:00") + 20_000;
    timed(&mut db, tuesday("13:00"), before, &[]);
    // A mis-start of 40 seconds, never deleted.
    let slip = tuesday("14:30");
    timed(&mut db, slip, slip + 40_000, &[]);
    timed(&mut db, tuesday("15:30"), tuesday("16:00"), &[]);
    let added = add(&mut db, by_hand(), tuesday("18:00")).unwrap();

    // Pressed twice.
    let twice = add(&mut db, by_hand(), tuesday("18:00"));
    assert_eq!(
        message(twice),
        "“Read the Pottier paper”, from 14:00 to 15:30, already has part of that time. \
         The same time can't belong to two sessions."
    );
    let mut longer = by_hand();
    longer.start_min = 15 * 60 + 30;
    longer.log.minutes = 31;
    assert!(message(add(&mut db, longer.clone(), tuesday("18:00"))).contains("“Thesis”"));
    // Inside a longer one, and around a shorter one.
    delete(&mut db, &added.meta.id, tuesday("18:01")).unwrap();
    longer.start_min = 13 * 60 + 10;
    longer.log.minutes = 5;
    assert!(add(&mut db, longer.clone(), tuesday("18:02")).is_err());
    longer.start_min = 12 * 60;
    longer.log.minutes = 300;
    assert!(add(&mut db, longer, tuesday("18:02")).is_err());
}

#[test]
fn a_session_left_paused_leaves_its_pause_free() {
    let mut db = db();
    // Paused at 11:00 when the laptop slept, resumed for a moment and ended at 17:00.
    let pause = (tuesday("11:00"), tuesday("17:00"));
    let id = timed(&mut db, tuesday("10:00"), pause.1, &[pause]);
    let added = add(&mut db, by_hand(), tuesday("18:00")).unwrap();
    let mut worked = by_hand();
    worked.start_min = 10 * 60 + 30;
    assert!(add(&mut db, worked, tuesday("18:00")).is_err());

    // So does undoing a delete of either.
    for id in [&id, &added.meta.id] {
        delete(&mut db, id, tuesday("18:01")).unwrap();
        restore(&mut db, id, tuesday("18:01")).unwrap();
    }
    assert_eq!(sessions::recent(&db, 9).unwrap().len(), 2);
}

#[test]
fn a_session_still_paused_leaves_its_pause_free() {
    let mut db = db();
    let new = NewSession {
        intention: "Thesis".into(),
        planned_minutes: 60,
        ..NewSession::default()
    };
    // The laptop slept from 10:01, which reads as a pause, and nobody resumed it yet.
    start(&mut db, new, tuesday("10:00"), &Zurich).unwrap();
    tick(&mut db, tuesday("10:01")).unwrap();
    tick(&mut db, tuesday("18:00")).unwrap();
    add(&mut db, by_hand(), tuesday("18:00")).unwrap();
}

#[test]
fn a_session_that_counts_nothing_leaves_its_time_free() {
    let mut db = db();
    // The timer was left running all day, then taken out of the sums (D56).
    let id = timed(&mut db, tuesday("09:00"), tuesday("17:00"), &[]);
    let counting = |minutes| SessionLog {
        minutes,
        ..by_hand().log
    };
    let now = tuesday("18:00");
    assert!(add(&mut db, by_hand(), now).is_err());
    log(&mut db, &id, counting(0), now).unwrap();
    let added = add(&mut db, by_hand(), now).unwrap();
    delete(&mut db, &id, now).unwrap();
    restore(&mut db, &id, now).unwrap();

    // It can't take back the time given to the other.
    log(&mut db, &id, counting(0), now).unwrap();
    let again = message(log(&mut db, &id, counting(60), now));
    assert!(again.starts_with("“Read the Pottier paper” has part of its time now."));
    delete(&mut db, &added.meta.id, now).unwrap();
    log(&mut db, &id, counting(60), now).unwrap();
}

#[test]
fn the_open_session_has_its_time_too() {
    let mut db = db();
    let new = NewSession {
        intention: "Thesis".into(),
        planned_minutes: 60,
        ..NewSession::default()
    };
    start(&mut db, new, tuesday("15:00"), &Zurich).unwrap();
    let refused = message(add(&mut db, by_hand(), tuesday("15:45")));
    assert!(
        refused.contains("“Thesis”, from 15:00 to now,"),
        "{refused}"
    );
    let mut before = by_hand();
    before.log.minutes = 60;
    add(&mut db, before, tuesday("15:45")).unwrap();
}

#[test]
fn undoing_a_delete_never_takes_back_time_given_to_another() {
    let mut db = db();
    let first = timed(&mut db, tuesday("14:00"), tuesday("15:00"), &[]);
    delete(&mut db, &first, tuesday("18:00")).unwrap();
    let added = add(&mut db, by_hand(), tuesday("18:00")).unwrap();
    assert_eq!(
        message(restore(&mut db, &first, tuesday("18:00"))),
        "“Read the Pottier paper” has part of its time now. \
         The same time can't belong to two sessions."
    );
    assert!(
        repo::get::<Session>(db.conn(), &first).is_err(),
        "refused, so still deleted"
    );
    delete(&mut db, &added.meta.id, tuesday("18:01")).unwrap();
    restore(&mut db, &first, tuesday("18:01")).unwrap();
    assert!(restore(&mut db, &added.meta.id, tuesday("18:01")).is_err());
}

#[test]
fn two_timed_sessions_a_clock_set_back_made_overlap_still_come_back() {
    let mut db = db();
    let first = timed(&mut db, tuesday("14:00"), tuesday("15:00"), &[]);
    timed(&mut db, tuesday("14:30"), tuesday("15:30"), &[]);
    delete(&mut db, &first, tuesday("16:00")).unwrap();
    restore(&mut db, &first, tuesday("16:00")).unwrap();
}

#[test]
fn a_timed_session_can_be_logged_even_if_a_clock_set_back_put_it_over_one_by_hand() {
    let mut db = db();
    add(&mut db, by_hand(), tuesday("16:00")).unwrap();
    let id = timed(&mut db, tuesday("14:10"), tuesday("15:00"), &[]);
    let entry = SessionLog {
        minutes: 50,
        ..by_hand().log
    };
    log(&mut db, &id, entry, tuesday("15:00")).unwrap();
}

#[test]
fn a_correction_keeps_the_mark_and_never_adds_time() {
    let mut db = db();
    let s = add(&mut db, by_hand(), tuesday("18:00")).unwrap();
    let id = &s.meta.id;
    let form = sessions::ended(&db, id).unwrap();
    assert_eq!((form.max_minutes, form.asks_next_step), (90, false));
    let correct = |minutes, accomplished: &str| SessionLog {
        minutes,
        accomplished: accomplished.into(),
        ..by_hand().log
    };
    assert!(log(&mut db, id, correct(91, "Notes"), tuesday("18:01")).is_err());
    assert!(log(&mut db, id, correct(60, " "), tuesday("18:01")).is_err());
    let s = log(&mut db, id, correct(60, "Notes"), tuesday("18:01")).unwrap();
    assert_eq!((s.logged_minutes, s.focused_ms), (Some(60), None));
    assert!(s.is_by_hand());
}

#[test]
fn a_later_one_means_the_work_moved_on() {
    let mut db = db();
    let id = timed(&mut db, tuesday("10:00"), tuesday("11:00"), &[]);
    let mut entry = by_hand().log;
    entry.minutes = 60;
    entry.next_step = Some("the base case".into());
    log(&mut db, &id, entry, tuesday("11:00")).unwrap();
    let context = |db: &Db| focus::context(db, tuesday("18:00"), &Zurich).unwrap();
    assert!(context(&db).pick_up.is_some());
    assert_eq!(context(&db).today, "2026-12-08");
    let mut earlier = by_hand();
    earlier.start_min = 8 * 60;
    add(&mut db, earlier, tuesday("18:00")).unwrap();
    assert!(
        context(&db).pick_up.is_some(),
        "an earlier one changes nothing"
    );
    add(&mut db, by_hand(), tuesday("18:00")).unwrap();
    assert!(context(&db).pick_up.is_none());
}

#[test]
fn it_says_nothing_about_how_long_timed_sessions_run() {
    let mut db = db();
    let context = |db: &Db| focus::context(db, tuesday("18:00"), &Utc).unwrap();
    for i in 0..40 {
        let mut new = by_hand();
        new.start_min = 8 * 60 + i * 5;
        new.log.minutes = 5;
        add_by_hand(&mut db, new, tuesday("18:00"), &Utc).unwrap();
    }
    assert_eq!(context(&db).length_history, None);
    // However many there are, they don't push out the timed ones.
    for i in 0..6 {
        let from = tuesday("01:00") + i * 600_000;
        timed(&mut db, from, from + 300_000, &[]);
    }
    assert_eq!(context(&db).length_history.map(|h| h.count), Some(6));
}
