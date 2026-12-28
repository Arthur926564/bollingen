//! A session you forgot to time, added by hand (D62): today's or yesterday's, marked for good.

use chrono::{Days, NaiveDate, NaiveTime, TimeDelta, TimeZone};
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

use super::{clock, pauses, write_log, Session, SessionLog, SessionStatus};
use crate::db::Db;
use crate::repo::{self, Meta};
use crate::{settings, time, Error, Result};

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct SessionByHand {
    pub intention: String,
    /// The day it counts for: today or yesterday.
    pub date: String,
    /// When it began, as minutes after midnight on the clock. A time before the day starts is
    /// the night after `date`.
    pub start_min: i64,
    pub no_timer_reason: String,
    /// Its minutes are the session's length.
    pub log: SessionLog,
}

/// Longest the reason may be.
pub const REASON_MAX_CHARS: usize = 280;

/// Add a session no timer measured. `focused_ms` stays empty, and the reason marks it.
///
/// # Errors
///
/// `Invalid` without an intention, a reason or what got done, for a day other than today and
/// yesterday, or a time that isn't one or isn't over; `Conflict` if another session has part of
/// that time; `Storage` if the database fails.
pub fn add_by_hand<Tz: TimeZone>(
    db: &mut Db,
    new: SessionByHand,
    now: i64,
    tz: &Tz,
) -> Result<Session> {
    let intention = new.intention.trim().to_owned();
    if intention.is_empty() {
        return Err(Error::invalid("Write down what you worked on."));
    }
    let reason = new.no_timer_reason.trim().to_owned();
    if reason.is_empty() {
        return Err(Error::invalid("Say why the timer didn't run."));
    }
    if reason.chars().count() > REASON_MAX_CHARS {
        return Err(Error::invalid(
            "Keep why the timer didn't run to a sentence or two.",
        ));
    }
    let minutes = new.log.minutes;
    if !(1..=720).contains(&minutes) {
        return Err(Error::invalid("Add between 1 and 720 minutes."));
    }
    db.transaction(|conn| {
        let day_start = settings::load(conn)?.day_start_hour;
        let today = time::local_date(now, tz, day_start);
        let date = new.date.parse::<NaiveDate>().ok();
        let Some(date) = date.filter(|d| *d == today || Some(*d) == today.pred_opt()) else {
            return Err(Error::invalid(
                "Only today's and yesterday's work can be added.",
            ));
        };
        let started_at = instant(date, new.start_min, day_start, tz)?;
        let ended_at = started_at + clock::minutes_ms(minutes);
        if ended_at > now {
            return Err(Error::invalid(format!(
                "That would end at {}, which is still to come. Check the day and the time.",
                hour(ended_at, tz)
            )));
        }
        let mut session = Session {
            meta: Meta::new(now),
            intention,
            location: String::new(),
            rules: String::new(),
            planned_minutes: minutes,
            local_date: date.to_string(),
            started_at,
            ended_at: Some(ended_at),
            status: SessionStatus::Completed,
            last_seen_at: ended_at,
            interrupted: false,
            end_notified_at: None,
            focused_ms: None,
            logged_at: None,
            logged_minutes: None,
            quality: None,
            accomplished: String::new(),
            distraction_notes: String::new(),
            plan_block_key: None,
            next_step: String::new(),
            no_timer_reason: Some(reason),
        };
        write_log(&mut session, new.log, now)?;
        if let Some(other) = same_time(conn, &session, now)? {
            let until = other.ended_at.map_or("now".into(), |at| hour(at, tz));
            return Err(Error::conflict(format!(
                "“{}”, from {} to {until}, already has part of that time. The same minutes can't count twice.",
                other.intention,
                hour(other.started_at, tz),
            )));
        }
        repo::insert(conn, &session)?;
        Ok(session)
    })
}

/// The instant a clock shows `min` minutes after midnight during the app's day `date`: before
/// the day starts, that is the next morning.
fn instant<Tz: TimeZone>(date: NaiveDate, min: i64, day_start: u32, tz: &Tz) -> Result<i64> {
    if !(0..1440).contains(&min) {
        return Err(Error::invalid("Use a time like 14:00."));
    }
    let night = min < i64::from(day_start) * 60;
    let local = (date + Days::new(u64::from(night))).and_time(NaiveTime::MIN);
    tz.from_local_datetime(&(local + TimeDelta::minutes(min)))
        .earliest()
        .map(|t| t.timestamp_millis())
        .ok_or_else(|| Error::invalid("The clocks went forward then: that time didn't exist."))
}

fn hour<Tz: TimeZone>(at: i64, tz: &Tz) -> String {
    let utc = chrono::DateTime::from_timestamp_millis(at).unwrap_or_default();
    utc.with_timezone(tz)
        .naive_local()
        .format("%H:%M")
        .to_string()
}

/// Another session with a minute or more of the same work time as `session`, if either was added
/// by hand: those minutes would count twice. Pauses are free, or a session left paused overnight
/// would leave no room for a whole evening. Two timed sessions never run at once; a clock set
/// back can make it look so, and that is no reason to refuse one.
pub(super) fn same_time(conn: &Connection, session: &Session, now: i64) -> Result<Option<Session>> {
    let end = session.ended_at.unwrap_or(now);
    let others = repo::find::<Session>(
        conn,
        "id <> ?1 AND started_at < ?2 AND (ended_at IS NULL OR ended_at > ?3) ORDER BY started_at",
        &[&session.meta.id, &end, &session.started_at],
    )?;
    let paused = pauses(conn, &session.meta.id)?;
    for other in others {
        if !session.is_by_hand() && !other.is_by_hand() {
            continue;
        }
        // One of the two is by hand, so has no pauses: these don't overlap.
        let paused: Vec<_> = pauses(conn, &other.meta.id)?
            .iter()
            .chain(&paused)
            .map(|p| (p.paused_at, p.resumed_at))
            .collect();
        let shared = clock::focused_ms(
            session.started_at.max(other.started_at),
            end.min(other.ended_at.unwrap_or(now)),
            &paused,
        );
        if clock::whole_minutes(shared) >= 1 {
            return Ok(Some(other));
        }
    }
    Ok(None)
}

#[cfg(test)]
mod tests;
