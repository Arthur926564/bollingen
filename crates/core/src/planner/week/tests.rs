use chrono::Utc;

use super::super::recurring::Repeat;
use super::*;
use crate::{calendar, planner, settings};

/// Saturday 2026-12-05 00:00 UTC, in the week of Monday 30 November.
const MIDNIGHT: i64 = 1_796_428_800_000;
const SAT: &str = "2026-12-05";
const SUN: &str = "2026-12-06";

fn at(min: i64) -> i64 {
    MIDNIGHT + min * 60_000
}

/// Saturday, 10:00.
const NOW: i64 = MIDNIGHT + 600 * 60_000;

fn d(kind: BlockKind, title: &str, start: i64, end: i64) -> Draft {
    Draft {
        id: None,
        key: None,
        kind,
        title: title.into(),
        start_min: start,
        end_min: end,
        recurring_id: None,
        event_id: None,
    }
}

/// Saturday has "Thesis" 9:00–11:00, repeated every day from then on.
fn thesis_every_day() -> Db {
    let mut db = Db::open_in_memory().unwrap();
    let block = d(BlockKind::Deep, "Thesis", 540, 660);
    planner::save(&mut db, SAT, vec![block], NOW, &Utc).unwrap();
    let saturday = planner::load(&db, Some(SAT), None, NOW, &Utc).unwrap();
    let every_day = Repeat {
        weekdays: (1..=7).collect(),
        ends_on: None,
    };
    recurring::create(&mut db, SAT, &saturday.blocks[0].id, every_day, NOW, &Utc).unwrap();
    db
}

fn week(db: &Db, date: &str, now: i64) -> WeekPlan {
    load_week(db, Some(date), now, &Utc).unwrap()
}

fn titles(day: &WeekDay) -> Vec<&str> {
    day.blocks.iter().map(|b| b.title.as_str()).collect()
}

fn revisions_stored(db: &Db) -> i64 {
    db.conn()
        .query_row("SELECT count(*) FROM plan_revisions", [], |r| r.get(0))
        .unwrap()
}

/// What tells one block from another, apart from the ids that storing it gives.
fn shape(b: &Draft) -> (BlockKind, &str, i64, i64, Option<&str>, Option<&str>) {
    (
        b.kind,
        &b.title,
        b.start_min,
        b.end_min,
        b.recurring_id.as_deref(),
        b.event_id.as_deref(),
    )
}

#[test]
fn a_day_never_opened_shows_what_opening_it_gives_and_nothing_is_stored() {
    let mut db = thesis_every_day();
    // Monday the 7th also has a lecture over the thesis block.
    let file = "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:a\r\n\
        DTSTART:20261207T101500\r\nDTEND:20261207T120000\r\nSUMMARY: Algorithms \r\n\
        END:VEVENT\r\nEND:VCALENDAR\r\n";
    calendar::import(&mut db, file, "a.ics", None, NOW, &Utc).unwrap();
    let stored = revisions_stored(&db);

    let next = week(&db, "2026-12-09", NOW);
    assert_eq!(revisions_stored(&db), stored, "looking stores nothing");
    assert_eq!(next.days.len(), 7);
    assert_eq!(titles(&next.days[0]), ["Thesis", "Algorithms"]);
    assert_eq!(next.days[0].deep_minutes, 120, "a lecture is not deep work");
    assert_eq!(next.deep_minutes, 7 * 120);

    for day in &next.days {
        planner::prepare(&mut db, Some(&day.date), NOW, &Utc).unwrap();
        let opened = planner::load(&db, Some(&day.date), None, NOW, &Utc).unwrap();
        let opened: Vec<Draft> = opened.blocks.iter().map(Draft::from).collect();
        assert_eq!(
            day.blocks.iter().map(shape).collect::<Vec<_>>(),
            opened.iter().map(shape).collect::<Vec<_>>(),
            "{}",
            day.date
        );
    }
    let again = week(&db, "2026-12-09", NOW);
    assert!(again.days[0].blocks.iter().all(|b| b.id.is_some()));
}

#[test]
fn a_day_you_emptied_stays_empty() {
    let mut db = thesis_every_day();
    planner::prepare(&mut db, Some(SUN), NOW, &Utc).unwrap();
    planner::save(&mut db, SUN, vec![], NOW, &Utc).unwrap();
    assert!(week(&db, SUN, NOW).days[6].blocks.is_empty());
}

#[test]
fn past_days_show_only_what_was_planned() {
    let db = thesis_every_day();
    // Tuesday the 15th: the rule applied to Monday, which was never opened.
    let tuesday = at(10 * 1440 + 600);
    let w = week(&db, "2026-12-15", tuesday);
    assert_eq!((w.today.as_str(), w.now_min), ("2026-12-15", 600));
    let monday = &w.days[0];
    assert!(monday.past && monday.blocks.is_empty());
    assert!(!w.days[1].past);
    assert_eq!(titles(&w.days[1]), ["Thesis"]);
    // And the Saturday it was drawn on, a week and a half later.
    assert_eq!(titles(&week(&db, SAT, tuesday).days[5]), ["Thesis"]);
}

#[test]
fn after_a_replan_the_latest_plan_shows() {
    let mut db = Db::open_in_memory().unwrap();
    let morning = vec![
        d(BlockKind::Deep, "Thesis", 540, 660),
        d(BlockKind::Deep, "Proofs", 780, 900),
    ];
    planner::save(&mut db, SAT, morning, at(500), &Utc).unwrap();
    planner::replan(&mut db, NOW, &Utc).unwrap();
    let redrawn: Vec<Draft> = planner::load(&db, Some(SAT), None, NOW, &Utc)
        .unwrap()
        .blocks
        .iter()
        .map(Draft::from)
        .filter(|b| b.title != "Proofs")
        .collect();
    planner::save(&mut db, SAT, redrawn, NOW, &Utc).unwrap();
    let saturday = &week(&db, SAT, NOW).days[5];
    assert_eq!(titles(saturday), ["Thesis", "Thesis"], "split at 10:00");
    assert_eq!(saturday.deep_minutes, 120);
}

#[test]
fn the_week_follows_the_first_day_and_the_hour_the_day_begins() {
    let mut db = Db::open_in_memory().unwrap();
    let first = |w: &WeekPlan| w.days[0].date.clone();
    assert_eq!(
        first(&load_week(&db, None, NOW, &Utc).unwrap()),
        "2026-11-30"
    );
    let sunday = serde_json::json!({ "weekStartsOn": 7 });
    settings::update(&mut db, sunday.as_object().unwrap(), NOW).unwrap();
    // 01:00 on Sunday still belongs to Saturday, the last day of its week.
    let late = load_week(&db, None, at(1440 + 60), &Utc).unwrap();
    assert_eq!((late.today.as_str(), late.now_min), (SAT, 1500));
    assert_eq!(first(&late), "2026-11-29");
    assert!(!late.days[6].past);
    // At 10:00 it is Sunday, the first day of the next.
    let sunday = load_week(&db, None, at(1440 + 600), &Utc).unwrap();
    assert_eq!(first(&sunday), SUN);
}

#[test]
fn the_target_shows_only_if_you_set_one_and_the_week_isnt_over() {
    let mut db = Db::open_in_memory().unwrap();
    assert_eq!(week(&db, SAT, NOW).target_minutes, None);
    scoreboard::set_target(&mut db, 900, None, NOW, &Utc).unwrap();
    assert_eq!(week(&db, SAT, NOW).target_minutes, Some(900));
    assert_eq!(week(&db, "2026-12-09", NOW).target_minutes, Some(900));
    let monday = at(2 * 1440 + 600);
    assert_eq!(week(&db, SAT, monday).target_minutes, None, "over");
}

#[test]
fn a_date_that_isnt_one_is_refused() {
    let db = Db::open_in_memory().unwrap();
    assert!(load_week(&db, Some("next week"), NOW, &Utc).is_err());
}
