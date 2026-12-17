//! Pure scoring: totals, targets, streak and heatmap from logged minutes per day.

use std::collections::BTreeMap;

use chrono::{Days, NaiveDate, Weekday};
use serde::Serialize;
use ts_rs::TS;

use crate::time::week_start;

pub type DailyMinutes = BTreeMap<NaiveDate, i64>;

pub const DEFAULT_TARGET_MINUTES: i64 = 600;
pub const HEATMAP_WEEKS: u64 = 12;

/// Target for the week starting `week`: its own row, else the latest earlier one, else default.
pub fn target_for(week: NaiveDate, targets: &BTreeMap<NaiveDate, i64>) -> i64 {
    targets
        .range(..=week)
        .next_back()
        .map_or(DEFAULT_TARGET_MINUTES, |(_, m)| *m)
}

pub fn days_of_week(week: NaiveDate) -> [NaiveDate; 7] {
    std::array::from_fn(|i| week + Days::new(i as u64))
}

pub fn week_total(daily: &DailyMinutes, week: NaiveDate) -> i64 {
    daily.range(week..week + Days::new(7)).map(|(_, m)| m).sum()
}

/// Consecutive weeks that met their target, ending with the current week if it is already
/// met, otherwise with the week before (an unfinished week does not break the streak).
pub fn week_streak(
    daily: &DailyMinutes,
    targets: &BTreeMap<NaiveDate, i64>,
    today: NaiveDate,
    first_day: Weekday,
) -> u32 {
    let mut week = week_start(today, first_day);
    let met = |w: NaiveDate| week_total(daily, w) >= target_for(w, targets);
    if !met(week) {
        week = week - Days::new(7);
    }
    let Some(first_logged) = daily.keys().next().copied() else {
        return 0;
    };
    let mut streak = 0;
    while week + Days::new(6) >= first_logged && met(week) {
        streak += 1;
        week = week - Days::new(7);
    }
    streak
}

/// Weeks on target in the last `HEATMAP_WEEKS`, and runs of consecutive met weeks.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct WeeksOnTarget {
    /// Met weeks in the window.
    pub met: u32,
    /// Weeks in the window that count: finished weeks from the first logged one on, plus the
    /// current week once it is met.
    pub of: u32,
    /// Consecutive met weeks ending with the current week if met, else with the last one.
    pub current_run: u32,
    /// The longest run ever.
    pub longest_run: u32,
}

/// Weeks on target, counted so that an unfinished week never counts against you and a missed
/// week costs one week in the window rather than the whole record.
pub fn weeks_on_target(
    daily: &DailyMinutes,
    targets: &BTreeMap<NaiveDate, i64>,
    today: NaiveDate,
    first_day: Weekday,
) -> WeeksOnTarget {
    let Some(first_logged) = daily.keys().next().copied() else {
        return WeeksOnTarget::default();
    };
    let met = |w: NaiveDate| week_total(daily, w) >= target_for(w, targets);
    let current = week_start(today, first_day);
    let last = if met(current) {
        current
    } else {
        current - Days::new(7)
    };
    let window = heatmap_start(today, first_day);
    let mut out = WeeksOnTarget::default();
    let mut week = week_start(first_logged, first_day);
    while week <= last {
        let hit = met(week);
        if hit {
            out.current_run += 1;
            out.longest_run = out.longest_run.max(out.current_run);
        } else {
            out.current_run = 0;
        }
        if week >= window {
            out.of += 1;
            out.met += u32::from(hit);
        }
        week = week + Days::new(7);
    }
    out
}

/// Heatmap intensity 0–4 relative to an even share of the weekly target over five days.
pub fn level(minutes: i64, weekly_target: i64) -> u8 {
    if minutes <= 0 {
        return 0;
    }
    let share = (weekly_target as f64 / 5.0).max(1.0);
    match minutes as f64 / share {
        r if r < 0.25 => 1,
        r if r < 0.5 => 2,
        r if r < 1.0 => 3,
        _ => 4,
    }
}

/// The first day shown on a heatmap of `HEATMAP_WEEKS` weeks ending with today's week.
pub fn heatmap_start(today: NaiveDate, first_day: Weekday) -> NaiveDate {
    week_start(today, first_day) - Days::new(7 * (HEATMAP_WEEKS - 1))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn d(s: &str) -> NaiveDate {
        s.parse().unwrap()
    }

    fn daily(entries: &[(&str, i64)]) -> DailyMinutes {
        entries.iter().map(|(k, v)| (d(k), *v)).collect()
    }

    #[test]
    fn targets_carry_forward_without_rewriting_the_past() {
        let mut t = BTreeMap::new();
        assert_eq!(target_for(d("2026-11-30"), &t), DEFAULT_TARGET_MINUTES);
        t.insert(d("2026-11-16"), 480);
        t.insert(d("2026-11-30"), 720);
        assert_eq!(target_for(d("2026-11-09"), &t), DEFAULT_TARGET_MINUTES);
        assert_eq!(target_for(d("2026-11-23"), &t), 480);
        assert_eq!(target_for(d("2026-11-30"), &t), 720);
        assert_eq!(target_for(d("2026-12-07"), &t), 720);
    }

    #[test]
    fn week_total_respects_boundaries() {
        let m = daily(&[
            ("2026-11-29", 60),
            ("2026-11-30", 90),
            ("2026-12-06", 30),
            ("2026-12-07", 999),
        ]);
        assert_eq!(week_total(&m, d("2026-11-30")), 120);
        // Same data with weeks starting on Sunday.
        assert_eq!(week_total(&m, d("2026-11-29")), 150);
    }

    #[test]
    fn streak_counts_met_weeks_and_tolerates_the_current_one() {
        let mut t = BTreeMap::new();
        t.insert(d("2026-01-05"), 100);
        let m = daily(&[
            ("2026-11-10", 100), // week of 11-09: met
            ("2026-11-17", 50),
            ("2026-11-18", 50),  // week of 11-16: met
            ("2026-11-24", 100), // week of 11-23: met
            ("2026-12-01", 40),  // current week (11-30), not yet met
        ]);
        let today = d("2026-12-05");
        assert_eq!(week_streak(&m, &t, today, Weekday::Mon), 3);

        let mut m2 = m.clone();
        m2.insert(d("2026-12-02"), 60);
        assert_eq!(
            week_streak(&m2, &t, today, Weekday::Mon),
            4,
            "current week counts once met"
        );

        m2.remove(&d("2026-11-24"));
        assert_eq!(
            week_streak(&m2, &t, today, Weekday::Mon),
            1,
            "a missed week breaks it"
        );
        assert_eq!(
            week_streak(&DailyMinutes::new(), &t, today, Weekday::Mon),
            0
        );
    }

    fn wot(m: &DailyMinutes, t: &BTreeMap<NaiveDate, i64>, today: &str) -> WeeksOnTarget {
        weeks_on_target(m, t, d(today), Weekday::Mon)
    }

    fn target(minutes: i64) -> BTreeMap<NaiveDate, i64> {
        [(d("2026-01-05"), minutes)].into_iter().collect()
    }

    #[test]
    fn weeks_on_target_keeps_the_streak_rules_for_the_current_run() {
        let t = target(100);
        let m = daily(&[
            ("2026-11-10", 100), // week of 11-09: met
            ("2026-11-17", 50),
            ("2026-11-18", 50),  // week of 11-16: met
            ("2026-11-24", 100), // week of 11-23: met
            ("2026-12-01", 40),  // current week (11-30), not yet met
        ]);
        let w = wot(&m, &t, "2026-12-05");
        assert_eq!(w.current_run, 3);
        assert_eq!(
            (w.met, w.of),
            (3, 3),
            "the unmet current week is not counted"
        );

        let mut m2 = m.clone();
        m2.insert(d("2026-12-02"), 60);
        let w = wot(&m2, &t, "2026-12-05");
        assert_eq!(
            (w.current_run, w.met, w.of),
            (4, 4, 4),
            "met current week counts"
        );

        m2.remove(&d("2026-11-24"));
        let w = wot(&m2, &t, "2026-12-05");
        assert_eq!(w.current_run, 1, "a missed week restarts the run");
        assert_eq!(w.longest_run, 2, "the longest run is kept");
        assert_eq!(
            (w.met, w.of),
            (3, 4),
            "a miss costs one week, not the record"
        );
    }

    #[test]
    fn weeks_on_target_with_no_data_or_only_this_week() {
        let t = target(100);
        assert_eq!(
            wot(&DailyMinutes::new(), &t, "2026-12-05"),
            WeeksOnTarget::default()
        );
        let w = wot(&daily(&[("2026-12-01", 40)]), &t, "2026-12-05");
        assert_eq!(
            w,
            WeeksOnTarget::default(),
            "an unmet first week shows 0 of 0"
        );
        let w = wot(&daily(&[("2026-12-01", 100)]), &t, "2026-12-05");
        assert_eq!((w.met, w.of, w.current_run, w.longest_run), (1, 1, 1, 1));
    }

    #[test]
    fn weeks_on_target_window_is_twelve_weeks_but_runs_are_all_time() {
        let t = target(100);
        // 20 met weeks in a row, ending last week.
        let mut m = DailyMinutes::new();
        let mut day = d("2026-07-14");
        while day < d("2026-11-30") {
            m.insert(day, 100);
            day = day + Days::new(7);
        }
        let w = wot(&m, &t, "2026-12-02");
        assert_eq!(
            (w.met, w.of),
            (11, 11),
            "the current unmet week is left out"
        );
        assert_eq!(w.current_run, 20);
        assert_eq!(w.longest_run, 20);
        // A miss long ago leaves the window untouched but shortens the run.
        m.remove(&d("2026-07-21"));
        let w = wot(&m, &t, "2026-12-02");
        assert_eq!(
            (w.met, w.of, w.current_run, w.longest_run),
            (11, 11, 18, 18)
        );
    }

    #[test]
    fn weeks_on_target_regroups_weeks_by_first_day() {
        let t = target(100);
        // 60 on Sunday + 60 on Monday: one week on target only if both fall in the same week.
        let m = daily(&[("2026-11-29", 60), ("2026-11-30", 60)]);
        let mon = weeks_on_target(&m, &t, d("2026-12-09"), Weekday::Mon);
        let sun = weeks_on_target(&m, &t, d("2026-12-09"), Weekday::Sun);
        assert_eq!((mon.met, mon.of), (0, 2));
        assert_eq!((sun.met, sun.of), (1, 1));
    }

    #[test]
    fn weeks_on_target_across_a_year_and_a_dst_change() {
        let t = target(100);
        // Weeks of 2026-10-19 (DST ends 10-25 in Europe), 2026-12-28 and 2027-01-04.
        let m = daily(&[
            ("2026-10-25", 100),
            ("2026-12-31", 100),
            ("2027-01-04", 100),
        ]);
        let w = wot(&m, &t, "2027-01-11");
        assert_eq!(w.current_run, 2);
        assert_eq!(w.longest_run, 2);
        assert_eq!(
            (w.met, w.of),
            (2, 11),
            "the window starts 10-26: the DST week has left it, 11 finished weeks remain"
        );
    }

    #[test]
    fn levels() {
        assert_eq!(level(0, 600), 0);
        assert_eq!(level(1, 600), 1);
        assert_eq!(level(30, 600), 2);
        assert_eq!(level(119, 600), 3);
        assert_eq!(level(120, 600), 4);
        assert_eq!(level(5, 0), 4, "a zero target cannot divide by zero");
    }

    #[test]
    fn heatmap_spans_twelve_weeks() {
        let start = heatmap_start(d("2026-12-05"), Weekday::Mon);
        assert_eq!(start, d("2026-09-14"));
        assert_eq!(days_of_week(start)[6], d("2026-09-20"));
    }
}
