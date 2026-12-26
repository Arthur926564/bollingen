use chrono::Utc;

use super::*;

const MIN: i64 = 60_000;
const T0: i64 = 1_800_000_000_000;

fn new(minutes: i64) -> NewSession {
    NewSession {
        intention: "Draft section 2".into(),
        planned_minutes: minutes,
        ..NewSession::default()
    }
}

fn entry(minutes: i64) -> SessionLog {
    SessionLog {
        minutes,
        quality: 4,
        accomplished: "done".into(),
        distraction_notes: String::new(),
        next_step: None,
    }
}

/// Tick every 15 s from `from` to `to`, as the running app would.
fn live(db: &mut Db, from: i64, to: i64) {
    let mut t = from;
    while t <= to {
        tick(db, t).unwrap();
        t += clock::HEARTBEAT_MS;
    }
}

fn db() -> Db {
    Db::open_in_memory().unwrap()
}

#[test]
fn paused_time_is_not_counted() {
    let mut db = db();
    start(&mut db, new(50), T0, &Utc).unwrap();
    live(&mut db, T0, T0 + 10 * MIN);
    pause(&mut db, T0 + 10 * MIN).unwrap();
    live(&mut db, T0 + 10 * MIN, T0 + 25 * MIN);
    resume(&mut db, T0 + 25 * MIN).unwrap();
    live(&mut db, T0 + 25 * MIN, T0 + 30 * MIN);
    let ended = end(&mut db, false, T0 + 30 * MIN).unwrap();
    assert_eq!(ended.session.focused_ms, Some(15 * MIN));
    assert_eq!(ended.session.status, SessionStatus::Completed);
    assert_eq!(ended.max_minutes, 30);
    assert!(current(&db, T0 + 31 * MIN).unwrap().is_none());
}

#[test]
fn only_one_session_may_be_open_even_bypassing_the_service() {
    let mut db = db();
    let first = start(&mut db, new(50), T0, &Utc).unwrap().session;
    assert!(matches!(
        start(&mut db, new(50), T0 + 1, &Utc),
        Err(Error::Conflict(_))
    ));
    let mut twin = first.clone();
    twin.meta = Meta::new(T0 + 2);
    assert!(repo::insert(db.conn(), &twin).is_err(), "unique index");
    end(&mut db, false, T0 + 3).unwrap();
    start(&mut db, new(50), T0 + 4, &Utc).unwrap();
}

#[test]
fn input_is_validated() {
    let mut db = db();
    let mut blank = new(50);
    blank.intention = "  ".into();
    assert!(start(&mut db, blank, T0, &Utc).is_err());
    assert!(start(&mut db, new(0), T0, &Utc).is_err());
    assert!(pause(&mut db, T0).is_err());
}

#[test]
fn logging_requires_an_ended_session_and_honest_numbers() {
    let mut db = db();
    let id = start(&mut db, new(50), T0, &Utc).unwrap().session.meta.id;
    assert!(log(&mut db, &id, entry(1), T0).is_err());
    live(&mut db, T0, T0 + 20 * MIN);
    end(&mut db, false, T0 + 20 * MIN).unwrap();
    assert_eq!(awaiting_log(&db).unwrap().len(), 1);
    assert!(log(&mut db, &id, entry(21), T0 + 21 * MIN).is_err());
    let mut bad = entry(10);
    bad.quality = 6;
    assert!(log(&mut db, &id, bad, T0 + 21 * MIN).is_err());
    let saved = log(&mut db, &id, entry(18), T0 + 21 * MIN).unwrap();
    assert_eq!(saved.logged_minutes, Some(18));
    crate::assert_none(awaiting_log(&db).unwrap());
}

#[test]
fn a_log_can_be_corrected_but_not_what_the_timer_measured() {
    let mut db = db();
    let id = start(&mut db, new(50), T0, &Utc).unwrap().session.meta.id;
    assert!(matches!(ended(&db, &id), Err(Error::Conflict(_))));
    live(&mut db, T0, T0 + 20 * MIN);
    end(&mut db, false, T0 + 20 * MIN).unwrap();
    log(&mut db, &id, entry(2), T0 + 21 * MIN).unwrap();

    let form = ended(&db, &id).unwrap();
    assert_eq!(
        (form.max_minutes, form.session.logged_minutes),
        (20, Some(2))
    );
    let later = T0 + 9 * 24 * 60 * MIN;
    assert!(
        log(&mut db, &id, entry(21), later).is_err(),
        "still no longer than it was"
    );
    let mut right = entry(20);
    right.accomplished = "Section 2, not 3".into();
    let saved = log(&mut db, &id, right, later).unwrap();
    assert_eq!(saved.logged_minutes, Some(20));
    assert_eq!(saved.accomplished, "Section 2, not 3");
    assert_eq!(saved.focused_ms, Some(20 * MIN));
    assert_eq!(
        saved.logged_at,
        Some(T0 + 21 * MIN),
        "when it was first logged"
    );
    assert!(matches!(ended(&db, "nothing"), Err(Error::NotFound(_))));
}

#[test]
fn abandoned_sessions_keep_their_real_time() {
    let mut db = db();
    start(&mut db, new(90), T0, &Utc).unwrap();
    live(&mut db, T0, T0 + 7 * MIN);
    let ended = end(&mut db, true, T0 + 7 * MIN).unwrap();
    assert_eq!(ended.session.status, SessionStatus::Abandoned);
    assert_eq!(ended.session.focused_ms, Some(7 * MIN));
    assert!(ended.session.logged_minutes.is_none(), "nothing counts yet");
}

#[test]
fn a_crash_does_not_inflate_focus() {
    let mut db = db();
    start(&mut db, new(50), T0, &Utc).unwrap();
    live(&mut db, T0, T0 + 5 * MIN);
    // The app dies and comes back three hours later.
    let back = T0 + 180 * MIN;
    let t = tick(&mut db, back).unwrap();
    assert!(t.interrupted && !t.target_reached);
    let open = t.open.unwrap();
    assert_eq!(open.session.status, SessionStatus::Paused);
    assert!(open.session.interrupted);
    assert_eq!(open.focused_ms, 5 * MIN);
    let resumed = resume(&mut db, back + MIN).unwrap();
    assert_eq!(resumed.focused_ms, 5 * MIN);
    assert!(!resumed.session.interrupted);
}

#[test]
fn ending_right_after_sleep_reconciles_first() {
    let mut db = db();
    start(&mut db, new(50), T0, &Utc).unwrap();
    live(&mut db, T0, T0 + 5 * MIN);
    let ended = end(&mut db, false, T0 + 100 * MIN).unwrap();
    assert_eq!(ended.session.focused_ms, Some(5 * MIN));
    assert_eq!(
        ended.max_minutes, 100,
        "offline work can still be claimed in the log"
    );
}

#[test]
fn toggling_a_stale_session_resumes_it() {
    let mut db = db();
    start(&mut db, new(50), T0, &Utc).unwrap();
    let o = toggle_pause(&mut db, T0 + 60 * MIN).unwrap();
    assert_eq!(o.session.status, SessionStatus::Running);
    assert_eq!(o.focused_ms, 0);
    assert_eq!(
        toggle_pause(&mut db, T0 + 61 * MIN).unwrap().session.status,
        SessionStatus::Paused
    );
}

#[test]
fn planned_end_is_reported_once() {
    let mut db = db();
    start(&mut db, new(2), T0, &Utc).unwrap();
    let mut hits = 0;
    for s in 0..300 {
        hits += i32::from(tick(&mut db, T0 + s * 1000).unwrap().target_reached);
    }
    assert_eq!(hits, 1);
}

#[test]
fn distractions_attach_to_the_open_session() {
    let mut db = db();
    assert!(record_distraction(&mut db, "", T0, &Utc)
        .unwrap()
        .session_id
        .is_none());
    start(&mut db, new(50), T0, &Utc).unwrap();
    record_distraction(&mut db, "news", T0 + 1, &Utc).unwrap();
    record_distraction(&mut db, "", T0 + 2, &Utc).unwrap();
    assert_eq!(current(&db, T0 + 3).unwrap().unwrap().distraction_count, 2);
}

#[test]
fn sessions_count_towards_the_day_they_started() {
    let mut db = db();
    // 02:30 UTC with the default 04:00 day start belongs to the previous day.
    let at = chrono::DateTime::parse_from_rfc3339("2026-12-05T02:30:00Z")
        .unwrap()
        .timestamp_millis();
    let o = start(&mut db, new(50), at, &Utc).unwrap();
    assert_eq!(o.session.local_date, "2026-12-04");
}

#[test]
fn a_pause_can_note_where_you_stopped() {
    let mut db = db();
    start(&mut db, new(50), T0, &Utc).unwrap();
    assert!(
        matches!(
            set_pause_note(&mut db, "x", T0 + MIN),
            Err(Error::Conflict(_))
        ),
        "only once paused"
    );
    pause(&mut db, T0 + MIN).unwrap();
    let o = set_pause_note(&mut db, "  lemma 4; next, the base case ", T0 + 2 * MIN).unwrap();
    assert_eq!(
        o.pause_note.as_deref(),
        Some("lemma 4; next, the base case")
    );
    let o = set_pause_note(&mut db, "lemma 4, base case done", T0 + 3 * MIN).unwrap();
    assert_eq!(
        o.pause_note.as_deref(),
        Some("lemma 4, base case done"),
        "overwritten"
    );
    assert_eq!(
        set_pause_note(&mut db, &"x".repeat(NEXT_STEP_MAX_CHARS + 1), T0 + 3 * MIN)
            .unwrap_err()
            .kind(),
        crate::ErrorKind::Invalid
    );

    assert_eq!(
        o.open_pause_note.as_deref(),
        Some("lemma 4, base case done")
    );

    // After resuming and pausing again without a note, the latest note still shows, but the
    // new pause has none of its own.
    let o = resume(&mut db, T0 + 4 * MIN).unwrap();
    assert_eq!(o.open_pause_note, None);
    // A save that lands just after a resume still notes that pause.
    let o = set_pause_note(&mut db, "lemma 4, base case done", T0 + 4 * MIN).unwrap();
    assert_eq!(o.session.status, SessionStatus::Running);
    let o = pause(&mut db, T0 + 5 * MIN).unwrap();
    assert_eq!(o.pause_note.as_deref(), Some("lemma 4, base case done"));
    assert_eq!(o.open_pause_note, None);
    // An empty note clears only the open pause's.
    let o = set_pause_note(&mut db, "", T0 + 6 * MIN).unwrap();
    assert_eq!(o.pause_note.as_deref(), Some("lemma 4, base case done"));
}

#[test]
fn the_log_offers_only_the_note_of_the_pause_open_at_the_end() {
    let mut db = db();
    start(&mut db, new(50), T0, &Utc).unwrap();
    pause(&mut db, T0 + MIN).unwrap();
    set_pause_note(&mut db, "stale", T0 + MIN).unwrap();
    resume(&mut db, T0 + 2 * MIN).unwrap();
    let ended = end(&mut db, true, T0 + 3 * MIN).unwrap();
    assert_eq!(ended.pause_note, None, "an earlier pause's note is stale");

    start(&mut db, new(50), T0 + 10 * MIN, &Utc).unwrap();
    pause(&mut db, T0 + 11 * MIN).unwrap();
    set_pause_note(&mut db, "next: the base case", T0 + 12 * MIN).unwrap();
    let ended = end(&mut db, true, T0 + 13 * MIN).unwrap();
    assert_eq!(ended.pause_note.as_deref(), Some("next: the base case"));
    let awaiting = awaiting_log(&db).unwrap();
    assert_eq!(
        awaiting[0].pause_note.as_deref(),
        Some("next: the base case")
    );
}

#[test]
fn a_crash_recovered_pause_takes_a_note() {
    let mut db = db();
    start(&mut db, new(50), T0, &Utc).unwrap();
    live(&mut db, T0, T0 + 5 * MIN);
    // Silent for an hour: the note first pauses it at the last heartbeat, then lands there.
    let o = set_pause_note(&mut db, "after the crash: section 3", T0 + 65 * MIN).unwrap();
    assert!(o.session.interrupted);
    assert_eq!(o.session.status, SessionStatus::Paused);
    assert_eq!(o.pause_note.as_deref(), Some("after the crash: section 3"));
}

#[test]
fn the_log_keeps_a_next_step() {
    let mut db = db();
    let id = start(&mut db, new(50), T0, &Utc).unwrap().session.meta.id;
    end(&mut db, false, T0 + 10 * MIN).unwrap();
    let mut e = entry(5);
    e.next_step = Some("  Start on the discussion ".into());
    assert_eq!(
        log(&mut db, &id, e, T0 + 11 * MIN).unwrap().next_step,
        "Start on the discussion"
    );
    let mut e = entry(5);
    e.next_step = Some("x".repeat(NEXT_STEP_MAX_CHARS + 1));
    assert!(log(&mut db, &id, e, T0 + 12 * MIN).is_err());
    // A log without the field writes an empty next step, as the form sends it when empty.
    assert_eq!(
        log(&mut db, &id, entry(5), T0 + 13 * MIN)
            .unwrap()
            .next_step,
        ""
    );
}

#[test]
fn a_note_saved_just_after_an_end_lands_on_the_last_pause() {
    let mut db = db();
    let id = start(&mut db, new(50), T0, &Utc).unwrap().session.meta.id;
    pause(&mut db, T0 + MIN).unwrap();
    // Ended from the tray while the paused screen was still holding the note.
    let ended = end(&mut db, false, T0 + 2 * MIN).unwrap();
    assert_eq!(ended.pause_note, None);
    note_where_stopped(&mut db, &id, "next: section 3", T0 + 2 * MIN).unwrap();
    let awaiting = awaiting_log(&db).unwrap();
    assert_eq!(awaiting[0].pause_note.as_deref(), Some("next: section 3"));
    assert!(awaiting[0].asks_next_step);

    // Once logged, it is the log's next step that counts.
    log(&mut db, &id, entry(1), T0 + 3 * MIN).unwrap();
    assert!(note_where_stopped(&mut db, &id, "late", T0 + 4 * MIN).is_err());
}

#[test]
fn note_where_stopped_on_the_open_session_is_a_pause_note() {
    let mut db = db();
    let id = start(&mut db, new(50), T0, &Utc).unwrap().session.meta.id;
    let o = pause(&mut db, T0 + MIN).unwrap();
    assert_eq!(o.paused_at, Some(T0 + MIN));
    note_where_stopped(&mut db, &id, "section 3", T0 + 2 * MIN).unwrap();
    let o = current(&db, T0 + 2 * MIN).unwrap().unwrap();
    assert_eq!(o.open_pause_note.as_deref(), Some("section 3"));
    // A session ended while running has no pause to take a late note.
    resume(&mut db, T0 + 3 * MIN).unwrap();
    assert_eq!(current(&db, T0 + 3 * MIN).unwrap().unwrap().paused_at, None);
    end(&mut db, false, T0 + 4 * MIN).unwrap();
    assert!(note_where_stopped(&mut db, &id, "x", T0 + 5 * MIN).is_err());
}

#[test]
fn the_log_asks_for_a_next_step_when_the_session_stopped_short() {
    let mut db = db();
    let asks = |db: &mut Db, planned: i64, ran: i64, abandoned: bool, t: i64| {
        start(db, new(planned), t, &Utc).unwrap();
        live(db, t, t + ran * MIN);
        end(db, abandoned, t + ran * MIN).unwrap().asks_next_step
    };
    assert!(asks(&mut db, 30, 20, false, T0), "under the plan");
    assert!(
        !asks(&mut db, 30, 30, false, T0 + 100 * MIN),
        "the full plan"
    );
    assert!(
        !asks(&mut db, 30, 40, false, T0 + 200 * MIN),
        "past the plan"
    );
    assert!(asks(&mut db, 30, 40, true, T0 + 300 * MIN), "ended early");
}

#[test]
fn a_clock_set_back_records_a_heartbeat_at_once() {
    let mut db = db();
    start(&mut db, new(50), T0, &Utc).unwrap();
    live(&mut db, T0, T0 + 10 * MIN);
    // NTP moves the clock back an hour.
    let back = T0 + 10 * MIN - 60 * MIN;
    let t = tick(&mut db, back).unwrap();
    assert_eq!(t.open.unwrap().session.last_seen_at, back);
    // So a crash two minutes later is noticed by the new clock, not an hour later.
    let later = current(&db, back + 3 * MIN).unwrap().unwrap();
    assert!(clock::is_stale(later.session.last_seen_at, back + 3 * MIN));
}

#[test]
fn absurd_stored_numbers_never_overflow() {
    let mut db = db();
    let id = start(&mut db, new(50), T0, &Utc).unwrap().session.meta.id;
    db.conn()
        .execute(
            "UPDATE sessions SET planned_minutes = ?1 WHERE id = ?2",
            rusqlite::params![i64::MAX / 2, id],
        )
        .unwrap();
    let t = tick(&mut db, T0 + MIN).unwrap();
    assert!(!t.target_reached);
    assert_eq!(clock::focused_ms(i64::MIN, i64::MAX, &[]), i64::MAX);
    assert_eq!(
        clock::loggable_minutes(i64::MIN, i64::MAX),
        i64::MAX / 60_000
    );
}

/// A session of ten minutes from `at`, with one urge, ended and not logged.
fn ended_with_an_urge(db: &mut Db, at: i64) -> String {
    let id = start(db, new(50), at, &Utc).unwrap().session.meta.id;
    record_distraction(db, "", at + MIN, &Utc).unwrap();
    end(db, false, at + 10 * MIN).unwrap();
    id
}

fn urges(db: &Db) -> usize {
    repo::find::<Distraction>(db.conn(), "", &[]).unwrap().len()
}

#[test]
fn a_deleted_session_takes_its_urges_and_comes_back_with_them() {
    let mut db = db();
    let other = ended_with_an_urge(&mut db, T0);
    let id = ended_with_an_urge(&mut db, T0 + 20 * MIN);
    // An urge of this session that was already gone stays gone.
    let start_again = T0 + 21 * MIN;
    let gone = repo::find::<Distraction>(
        db.conn(),
        "session_id = ?1 AND occurred_at = ?2",
        &[&id, &start_again],
    )
    .unwrap()
    .remove(0);
    let mut kept = gone.clone();
    kept.meta = Meta::new(T0 + 22 * MIN);
    repo::insert(db.conn(), &kept).unwrap();
    repo::soft_delete::<Distraction>(db.conn(), &gone.meta.id, T0 + 40 * MIN).unwrap();
    log(&mut db, &id, entry(9), T0 + 41 * MIN).unwrap();
    let before = ended(&db, &id).unwrap();
    assert_eq!((before.distraction_count, urges(&db)), (1, 2));

    delete(&mut db, &id, T0 + 50 * MIN).unwrap();
    let left: Vec<String> = recent(&db, 9)
        .unwrap()
        .into_iter()
        .map(|s| s.meta.id)
        .collect();
    assert_eq!((left, urges(&db)), (vec![other], 1));
    assert!(matches!(
        delete(&mut db, &id, T0 + 51 * MIN),
        Err(Error::NotFound(_))
    ));

    // While another session runs, and with the clock set back since.
    start(&mut db, new(25), T0 + 52 * MIN, &Utc).unwrap();
    restore(&mut db, &id, T0 + 45 * MIN).unwrap();
    let after = ended(&db, &id).unwrap();
    assert_eq!((after.distraction_count, urges(&db)), (1, 2));
    assert_eq!(after.session.logged_minutes, Some(9));
    assert_eq!(after.session.meta.updated_at, T0 + 50 * MIN);
    // Twice changes nothing.
    restore(&mut db, &id, T0 + 60 * MIN).unwrap();
    assert_eq!(ended(&db, &id).unwrap().session, after.session);
    assert!(matches!(
        restore(&mut db, "nothing", T0),
        Err(Error::NotFound(_))
    ));
}

#[test]
fn the_session_that_just_ended_is_the_first_to_log() {
    let mut db = db();
    let older = ended_with_an_urge(&mut db, T0);
    let just_ended = ended_with_an_urge(&mut db, T0 + 20 * MIN);
    let waiting: Vec<String> = awaiting_log(&db)
        .unwrap()
        .into_iter()
        .map(|e| e.session.meta.id)
        .collect();
    assert_eq!(waiting, vec![just_ended, older]);
}

#[test]
fn an_open_session_is_not_deleted() {
    let mut db = db();
    let id = start(&mut db, new(50), T0, &Utc).unwrap().session.meta.id;
    assert!(matches!(
        delete(&mut db, &id, T0 + MIN),
        Err(Error::Conflict(_))
    ));
    pause(&mut db, T0 + MIN).unwrap();
    assert!(delete(&mut db, &id, T0 + 2 * MIN).is_err());
    assert!(current(&db, T0 + 2 * MIN).unwrap().is_some());
}

#[test]
fn deleting_a_mis_start_brings_back_where_the_work_stopped() {
    let mut db = db();
    let id = start(&mut db, new(50), T0, &Utc).unwrap().session.meta.id;
    end(&mut db, false, T0 + 10 * MIN).unwrap();
    let mut stopped = entry(10);
    stopped.next_step = Some("the base case".into());
    log(&mut db, &id, stopped, T0 + 11 * MIN).unwrap();
    let mis_start = ended_with_an_urge(&mut db, T0 + 20 * MIN);
    let step = |db: &Db| {
        let today = time::local_date(T0 + 40 * MIN, &Utc, 0);
        history::pick_up(&recent(db, 9).unwrap(), today).map(|p| p.next_step)
    };
    assert_eq!(step(&db), None);
    delete(&mut db, &mis_start, T0 + 40 * MIN).unwrap();
    assert_eq!(step(&db).as_deref(), Some("the base case"));
}
