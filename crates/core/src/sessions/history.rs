//! Pure facts about past sessions: what the timer measured next to what you counted, and how
//! long sessions planned at the start form really ran.

use serde::Serialize;
use ts_rs::TS;

use super::{clock, Session};

/// Sessions needed before planned-vs-timer is shown: fewer is noise.
pub const LENGTH_HISTORY_MIN: usize = 5;
/// How many recent sessions planned-vs-timer looks at.
pub const LENGTH_HISTORY_LAST: usize = 10;

/// The timer's whole minutes, as the log form offers them by default.
pub fn timer_minutes(s: &Session) -> Option<i64> {
    s.focused_ms.map(clock::whole_minutes)
}

/// Counted minus timer minutes: positive when you counted more than the timer measured. None
/// until the session is logged.
pub fn adjustment(s: &Session) -> Option<i64> {
    Some(s.logged_minutes? - timer_minutes(s)?)
}

/// Whether the minutes you counted differ from the timer's.
pub fn is_adjusted(s: &Session) -> bool {
    adjustment(s).is_some_and(|a| a != 0)
}

/// The median; for an even count, the mean of the middle two, rounded down.
pub fn median(values: &mut [i64]) -> Option<i64> {
    if values.is_empty() {
        return None;
    }
    values.sort_unstable();
    let mid = values.len() / 2;
    Some(if values.len() % 2 == 1 {
        values[mid]
    } else {
        (values[mid - 1] + values[mid]).div_euclid(2)
    })
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct LengthHistory {
    pub count: u32,
    pub planned_median: i64,
    pub timer_median: i64,
}

/// Planned length against the timer, over the last `last` qualifying sessions of `recent`
/// (newest first), once there are at least `min`. Qualifying: ended, planned at the start form
/// (a session started from a block is planned as what was left of the block, not as an
/// estimate), and at least a minute on the timer (a mis-start says nothing). Sessions ended
/// early count: they are part of how long sessions really go.
pub fn length_history(recent: &[Session], min: usize, last: usize) -> Option<LengthHistory> {
    let picked: Vec<(i64, i64)> = recent
        .iter()
        .filter(|s| s.ended_at.is_some() && s.plan_block_key.is_none())
        .filter_map(|s| Some((s.planned_minutes, timer_minutes(s).filter(|m| *m >= 1)?)))
        .take(last)
        .collect();
    if picked.len() < min.max(1) {
        return None;
    }
    let (mut planned, mut timer): (Vec<i64>, Vec<i64>) = picked.into_iter().unzip();
    Some(LengthHistory {
        count: planned.len() as u32,
        planned_median: median(&mut planned)?,
        timer_median: median(&mut timer)?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::repo::Meta;
    use crate::sessions::SessionStatus;

    const MIN: i64 = 60_000;

    fn session(planned: i64, focused_ms: Option<i64>, logged: Option<i64>) -> Session {
        Session {
            meta: Meta::new(0),
            intention: "Work".into(),
            location: String::new(),
            rules: String::new(),
            planned_minutes: planned,
            local_date: "2026-12-01".into(),
            started_at: 0,
            ended_at: Some(1),
            status: SessionStatus::Completed,
            last_seen_at: 1,
            interrupted: false,
            end_notified_at: None,
            focused_ms,
            logged_at: logged.map(|_| 1),
            logged_minutes: logged,
            quality: logged.map(|_| 4),
            accomplished: String::new(),
            distraction_notes: String::new(),
            plan_block_key: None,
            next_step: String::new(),
        }
    }

    #[test]
    fn adjustment_compares_counted_with_the_timer() {
        assert_eq!(
            adjustment(&session(90, Some(62 * MIN + 59_999), None)),
            None
        );
        assert_eq!(
            adjustment(&session(90, Some(62 * MIN + 59_999), Some(62))),
            Some(0)
        );
        assert_eq!(adjustment(&session(90, Some(62 * MIN), Some(75))), Some(13));
        assert_eq!(adjustment(&session(90, Some(62 * MIN), Some(0))), Some(-62));
        assert_eq!(adjustment(&session(90, None, Some(30))), None);
        assert!(is_adjusted(&session(90, Some(62 * MIN), Some(75))));
        assert!(!is_adjusted(&session(90, Some(62 * MIN), Some(62))));
        assert!(!is_adjusted(&session(90, Some(62 * MIN), None)));
    }

    #[test]
    fn medians() {
        assert_eq!(median(&mut []), None);
        assert_eq!(median(&mut [7]), Some(7));
        assert_eq!(median(&mut [9, 1, 5]), Some(5));
        assert_eq!(median(&mut [1, 2, 4, 9]), Some(3));
        assert_eq!(median(&mut [60, 90]), Some(75));
    }

    fn ran(planned: i64, timer: i64) -> Session {
        session(planned, Some(timer * MIN), Some(timer))
    }

    #[test]
    fn length_history_needs_enough_sessions() {
        let four = vec![ran(90, 60); 4];
        assert_eq!(length_history(&four, 5, 10), None);
        let five = vec![ran(90, 60); 5];
        assert_eq!(
            length_history(&five, 5, 10),
            Some(LengthHistory {
                count: 5,
                planned_median: 90,
                timer_median: 60
            })
        );
    }

    #[test]
    fn length_history_takes_the_newest_ten() {
        let mut recent = vec![ran(90, 68); 10];
        recent.extend(vec![ran(25, 25); 2]); // older
        let h = length_history(&recent, 5, 10).unwrap();
        assert_eq!((h.count, h.planned_median, h.timer_median), (10, 90, 68));
    }

    #[test]
    fn length_history_leaves_out_blocks_mis_starts_and_open_sessions() {
        let mut block = ran(30, 30);
        block.plan_block_key = Some("k".into());
        let misstart = session(90, Some(30_000), Some(0));
        let mut open = ran(90, 10);
        open.ended_at = None;
        let mut ended_early = ran(90, 20);
        ended_early.status = SessionStatus::Abandoned;
        let mut recent = vec![block, misstart, open, ended_early];
        recent.extend(vec![ran(90, 70); 4]);
        let h = length_history(&recent, 5, 10).unwrap();
        assert_eq!(
            h.count, 5,
            "the session ended early counts, the others don't"
        );
        assert_eq!((h.planned_median, h.timer_median), (90, 70));
    }

    #[test]
    fn unlogged_sessions_still_have_a_timer() {
        let recent = vec![session(90, Some(50 * MIN), None); 5];
        assert_eq!(length_history(&recent, 5, 10).unwrap().timer_median, 50);
    }
}
