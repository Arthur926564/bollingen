//! Pure time arithmetic for a session.

/// A running session not heard from for this long was not really running:
/// the app was closed or the machine asleep.
pub const STALE_AFTER_MS: i64 = 120_000;
/// How often a running session records that it is still alive.
pub const HEARTBEAT_MS: i64 = 15_000;

/// Wall time between `start` and `until` minus the paused intervals.
/// An open pause (`None`) extends to `until`. Pauses are assumed not to overlap.
/// Saturating throughout: stored or imported timestamps are not trusted to be sane.
pub fn focused_ms(start: i64, until: i64, pauses: &[(i64, Option<i64>)]) -> i64 {
    let total = until.saturating_sub(start).max(0);
    let paused: i64 = pauses
        .iter()
        .map(|&(from, to)| {
            to.unwrap_or(until)
                .min(until)
                .saturating_sub(from.max(start))
                .max(0)
        })
        .fold(0, i64::saturating_add);
    total.saturating_sub(paused).max(0)
}

#[must_use]
pub fn is_stale(last_seen: i64, now: i64) -> bool {
    now.saturating_sub(last_seen) > STALE_AFTER_MS
}

/// Minutes as milliseconds, saturating (a planned length comes from stored data).
#[must_use]
pub fn minutes_ms(minutes: i64) -> i64 {
    minutes.saturating_mul(60_000)
}

/// Time left as the timer shows it, "MM:SS" or "H:MM:SS": rounded up, so it reaches 00:00
/// exactly when time is up. Overtime (negative) is prefixed with "+". The page's
/// `formatClock` is the same rule (shared cases: `testdata/shared-rules.json`).
#[must_use]
pub fn format_remaining(ms: i64) -> String {
    let shown = if ms > 0 { ms.saturating_add(999) } else { ms };
    let secs = shown.unsigned_abs() / 1000;
    let (h, m, s) = (secs / 3600, secs / 60 % 60, secs % 60);
    let sign = if ms < 0 { "+" } else { "" };
    if h > 0 {
        format!("{sign}{h}:{m:02}:{s:02}")
    } else {
        format!("{sign}{m:02}:{s:02}")
    }
}

/// Whole minutes, rounded down: never credit time that was not worked.
#[must_use]
pub fn whole_minutes(ms: i64) -> i64 {
    ms.max(0) / 60_000
}

/// The most minutes a log may claim: the full span of the session, rounded up.
#[must_use]
pub fn loggable_minutes(start: i64, end: i64) -> i64 {
    end.saturating_sub(start).max(0).saturating_add(59_999) / 60_000
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pauses_are_not_focus() {
        assert_eq!(focused_ms(0, 100, &[]), 100);
        assert_eq!(focused_ms(0, 100, &[(10, Some(30)), (50, Some(60))]), 70);
        assert_eq!(focused_ms(0, 100, &[(80, None)]), 80);
    }

    #[test]
    fn odd_clocks_never_produce_negative_or_inflated_time() {
        assert_eq!(focused_ms(100, 50, &[]), 0);
        assert_eq!(focused_ms(0, 100, &[(90, Some(500))]), 90);
        assert_eq!(focused_ms(100, 200, &[(0, Some(150))]), 50);
        assert_eq!(focused_ms(0, 100, &[(60, Some(40))]), 100);
    }

    #[test]
    fn minute_rounding() {
        assert_eq!(whole_minutes(119_999), 1);
        assert_eq!(loggable_minutes(0, 60_001), 2);
        assert_eq!(loggable_minutes(0, 60_000), 1);
        assert!(!is_stale(0, STALE_AFTER_MS));
        assert!(is_stale(0, STALE_AFTER_MS + 1));
    }
}
