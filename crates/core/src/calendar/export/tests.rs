use chrono::Utc;
use chrono_tz::Europe::Zurich;

use super::*;
use crate::calendar;
use crate::planner::{self, recurring, recurring::Repeat};

/// Saturday 2026-12-05 00:00 UTC, in the week of Monday 30 November.
const MIDNIGHT: i64 = 1_796_428_800_000;
const HOUR: i64 = 3_600_000;
const NOW: i64 = MIDNIGHT + 10 * HOUR;
const SAT: &str = "2026-12-05";
const SUN: &str = "2026-12-06";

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

fn planned(blocks: Vec<Draft>) -> Db {
    let mut db = Db::open_in_memory().unwrap();
    planner::save(&mut db, SAT, blocks, NOW, &Utc).unwrap();
    db
}

/// The file's lines that start with one of `keys`, unfolded.
fn lines(file: &WeekFile, keys: &[&str]) -> Vec<String> {
    file.text
        .replace("\r\n ", "")
        .lines()
        .filter(|l| keys.iter().any(|k| l.starts_with(k)))
        .map(str::to_owned)
        .collect()
}

fn titles(file: &WeekFile) -> Vec<String> {
    lines(file, &["SUMMARY:"])
}

#[test]
fn a_week_is_every_block_you_planned_that_isnt_over() {
    let mut db = planned(vec![
        d(BlockKind::Break, "Breakfast", 480, 540),
        d(BlockKind::Deep, "Thesis; related, work", 570, 660),
        d(BlockKind::Shallow, "", 690, 720),
    ]);
    // Sunday has a lecture from an imported calendar, and one typed in by hand.
    let ics = "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:a\r\n\
        DTSTART:20261206T101500\r\nDTEND:20261206T120000\r\nSUMMARY:Algorithms\r\n\
        END:VEVENT\r\nEND:VCALENDAR\r\n";
    calendar::import(&mut db, ics, "a.ics", None, NOW, &Utc).unwrap();
    let ta = d(BlockKind::Commitment, "TA hours", 840, 900);
    planner::add_block(&mut db, SUN, ta, NOW, &Utc).unwrap();

    let file = week(&db, None, false, NOW, &Utc).unwrap();
    assert_eq!(file.name, "bollingen-week-of-2026-11-30.ics");
    assert_eq!(file.blocks, 3, "not the breakfast, over at 9:00");
    assert_eq!(
        titles(&file),
        [
            "SUMMARY:Thesis\\; related\\, work",
            "SUMMARY:Shallow work",
            "SUMMARY:TA hours"
        ]
    );
    assert_eq!(
        lines(&file, &["DTSTART", "DTEND", "DTSTAMP"])[..3],
        [
            "DTEND:20261205T110000Z",
            "DTSTAMP:20261205T100000Z",
            "DTSTART:20261205T093000Z"
        ]
    );

    let hidden = week(&db, None, true, NOW, &Utc).unwrap();
    assert_eq!(
        titles(&hidden),
        [
            "SUMMARY:Deep work",
            "SUMMARY:Shallow work",
            "SUMMARY:Commitment"
        ]
    );
    assert!(!hidden.text.contains("Thesis"));
}

#[test]
fn every_event_has_a_uid_of_its_own() {
    // One block split by a re-plan, and a weekly rule's copies on days never opened.
    let mut db = planned(vec![d(BlockKind::Deep, "Thesis", 540, 720)]);
    let block = planner::load(&db, Some(SAT), None, NOW, &Utc)
        .unwrap()
        .blocks[0]
        .id
        .clone();
    let every_day = Repeat {
        weekdays: (1..=7).collect(),
        ends_on: None,
    };
    recurring::create(&mut db, SAT, &block, every_day, NOW, &Utc).unwrap();
    planner::replan(&mut db, NOW - 1, &Utc).unwrap();
    let this = week(&db, None, false, NOW - HOUR, &Utc).unwrap();
    let next = week(&db, Some("2026-12-07"), false, NOW, &Utc).unwrap();
    assert_eq!((this.blocks, next.blocks), (3, 7));
    let mut uids = lines(&this, &["UID:"]);
    uids.extend(lines(&next, &["UID:"]));
    uids.sort();
    uids.dedup();
    assert_eq!(uids.len(), 10);
}

#[test]
fn times_are_instants_after_midnight_and_across_a_clock_change() {
    let mut db = Db::open_in_memory().unwrap();
    // Zurich goes from 02:00 to 03:00 on Sunday 2027-03-28, in Saturday's night.
    let sat = "2027-03-27";
    let noon = Zurich.with_ymd_and_hms(2027, 3, 27, 12, 0, 0).unwrap();
    let now = noon.timestamp_millis();
    let blocks = vec![
        d(BlockKind::Deep, "Evening", 1380, 1500),
        // From 01:30 to 02:30, which that night is 03:30.
        d(BlockKind::Deep, "Night", 1530, 1590),
    ];
    planner::save(&mut db, sat, blocks, now, &Zurich).unwrap();
    let file = week(&db, Some(sat), false, now, &Zurich).unwrap();
    assert_eq!(titles(&file), ["SUMMARY:Evening", "SUMMARY:Night"]);
    assert_eq!(
        lines(&file, &["DTSTART", "DTEND"]),
        [
            "DTEND:20270328T000000Z",
            "DTSTART:20270327T220000Z",
            "DTEND:20270328T013000Z",
            "DTSTART:20270328T003000Z"
        ]
    );
}

#[test]
fn bollingen_reads_its_own_file_back() {
    let long = "Écrire le chapitre sur les systèmes répartis, puis relire «Paxos made simple» encore une fois";
    let db = planned(vec![d(BlockKind::Deep, long, 660, 750)]);
    let file = week(&db, None, false, NOW, &Utc).unwrap();
    assert!(file.text.lines().all(|l| l.len() <= 75), "{}", file.text);
    let mut other = Db::open_in_memory().unwrap();
    let read = calendar::preview(&other, &file.text, &file.name, None, NOW, &Utc).unwrap();
    assert_eq!((read.name.as_str(), read.total), ("Bollingen", 1));
    calendar::import(&mut other, &file.text, &file.name, None, NOW, &Utc).unwrap();
    planner::prepare(&mut other, Some(SAT), NOW, &Utc).unwrap();
    let there = planner::load(&other, Some(SAT), None, NOW, &Utc).unwrap();
    let b = &there.blocks[0];
    assert_eq!((b.title.as_str(), b.start_min, b.end_min), (long, 660, 750));
}

#[test]
fn nothing_left_to_export_is_said() {
    let db = planned(vec![d(BlockKind::Deep, "Thesis", 480, 540)]);
    let e = week(&db, None, false, NOW, &Utc).unwrap_err();
    assert!(e.to_string().contains("nothing to export"), "{e}");
    assert!(week(&db, Some("soon"), false, NOW, &Utc).is_err());
}
