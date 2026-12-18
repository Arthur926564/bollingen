//! The rules the page runs too, against the cases it tests (plan 3.4). The timer ticks in the
//! page and the tray alike, so both languages need them; one file of cases keeps them equal:
//! `src/lib/sharedRules.test.ts` reads it as well.

use serde_json::Value;

use super::clock;
use super::history::same_work;

fn cases(rule: &str) -> Vec<Value> {
    let text = include_str!("../../../../testdata/shared-rules.json");
    let all: Value = serde_json::from_str(text).unwrap();
    let list = all[rule].as_array().unwrap().clone();
    assert!(!list.is_empty(), "{rule}: no cases");
    list
}

#[test]
fn timer_minutes() {
    for case in cases("timerMinutes") {
        let focused = case[0].as_i64();
        let expected = case[1].as_i64();
        // `history::timer_minutes`, on the session's `focused_ms`.
        assert_eq!(focused.map(clock::whole_minutes), expected, "{case}");
    }
}

#[test]
fn same_work_cases() {
    for case in cases("sameWork") {
        let (a, b) = (case[0].as_str().unwrap(), case[1].as_str().unwrap());
        assert_eq!(same_work(a, b), case[2].as_bool().unwrap(), "{case}");
    }
}

#[test]
fn format_remaining() {
    for case in cases("formatRemaining") {
        let ms = case[0].as_i64().unwrap();
        assert_eq!(
            clock::format_remaining(ms),
            case[1].as_str().unwrap(),
            "{case}"
        );
    }
}
