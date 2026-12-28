//! Reads are reads (plan 3.3): every load a page or the ticker runs works on a database that
//! refuses writes. What a page shows that must first be written (a day planned from its
//! rules, the first checklist) is `prepare`'s job, which the commands run first.

use chrono::Utc;

use crate::db::Db;
use crate::planner::recurring::{self, Repeat};
use crate::planner::{self, BlockKind, Draft};
use crate::{
    blocking, calendar, focus, reminders, review, scoreboard, sessions, settings, shutdown,
};

/// Saturday 2026-12-05, 10:00 UTC.
const NOW: i64 = 1_796_428_800_000 + 10 * 3_600_000;
const TODAY: &str = "2026-12-05";
const TOMORROW: &str = "2026-12-06";

/// A block on today's plan that repeats every day: every later day is unplanned, with a
/// rule to plan it from. The checklist has never been read.
fn unprepared() -> Db {
    let mut db = Db::open_in_memory().unwrap();
    let block = Draft {
        id: None,
        key: None,
        kind: BlockKind::Deep,
        title: "Thesis".into(),
        start_min: 9 * 60,
        end_min: 11 * 60,
        recurring_id: None,
        event_id: None,
    };
    planner::save(&mut db, TODAY, vec![block], NOW, &Utc).unwrap();
    let id = planner::load(&db, Some(TODAY), None, NOW, &Utc)
        .unwrap()
        .blocks[0]
        .id
        .clone();
    let every_day = Repeat {
        weekdays: (1..=7).collect(),
        ends_on: None,
    };
    recurring::create(&mut db, TODAY, &id, every_day, NOW, &Utc).unwrap();
    db
}

#[test]
fn every_load_works_on_a_database_that_refuses_writes() {
    let mut db = unprepared();
    db.conn().execute_batch("PRAGMA query_only = ON").unwrap();
    let s = settings::load(db.conn()).unwrap();
    for day in [Some("2026-12-01"), Some(TODAY), Some(TOMORROW), None] {
        planner::load(&db, day, None, NOW, &Utc).unwrap();
        planner::week::load_week(&db, day, NOW, &Utc).unwrap();
        calendar::export::week(&db, day, false, NOW, &Utc).unwrap();
    }
    review::load(&db, NOW, &Utc).unwrap();
    let ritual = shutdown::state(&db, NOW, &Utc).unwrap();
    assert!(
        ritual.items.is_empty() && ritual.tomorrow.is_empty(),
        "unprepared"
    );
    let done = shutdown::done_now(db.conn(), &s, NOW, &Utc).unwrap();
    focus::context(&db, NOW, &Utc).unwrap();
    scoreboard::load(&db, NOW, &Utc).unwrap();
    scoreboard::goal_history(&db).unwrap();
    let open = sessions::current(&db, NOW).unwrap();
    sessions::awaiting_log(&db).unwrap();
    sessions::recent(&db, 20).unwrap();
    sessions::look_back(&db, "thesis").unwrap();
    blocking::list(&db).unwrap();
    blocking::evaluate(&db, &s, open.as_ref(), done, NOW, &Utc).unwrap();
    calendar::list(&db, NOW, &Utc).unwrap();
    recurring::list(&db).unwrap();
    let mut sent = reminders::Sent::default();
    reminders::check(&db, &s, done, NOW, &Utc, &mut sent).unwrap();

    // And the guard holds: the same database refuses a write.
    assert!(shutdown::prepare(&mut db, NOW, &Utc).is_err());
}

#[test]
fn prepare_writes_what_the_loads_then_show_and_only_once() {
    let mut db = unprepared();
    assert!(planner::load(&db, Some(TOMORROW), None, NOW, &Utc)
        .unwrap()
        .blocks
        .is_empty());
    assert!(planner::prepare(&mut db, Some(TOMORROW), NOW, &Utc).unwrap());
    assert!(
        !planner::prepare(&mut db, Some(TOMORROW), NOW, &Utc).unwrap(),
        "once"
    );
    let tomorrow = planner::load(&db, Some(TOMORROW), None, NOW, &Utc).unwrap();
    assert_eq!(tomorrow.blocks[0].title, "Thesis");
    // Never the past.
    assert!(!planner::prepare(&mut db, Some("2026-12-01"), NOW, &Utc).unwrap());

    assert!(
        shutdown::prepare(&mut db, NOW, &Utc).unwrap(),
        "the first checklist"
    );
    assert!(!shutdown::prepare(&mut db, NOW, &Utc).unwrap());
    assert!(
        !shutdown::state(&db, NOW, &Utc).unwrap().items.is_empty(),
        "the checklist was seeded"
    );

    assert!(review::prepare(&mut db, NOW, &Utc).unwrap());
    assert!(!review::prepare(&mut db, NOW, &Utc).unwrap());
    let next_week = review::load(&db, NOW, &Utc).unwrap().next_week;
    assert!(
        next_week.iter().all(|d| d.deep_blocks.len() == 1),
        "{next_week:?}"
    );
}
