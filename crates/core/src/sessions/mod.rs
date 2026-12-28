//! Deep sessions: `running ⇄ paused → completed | abandoned`.
//!
//! Ending a session and logging it are separate steps. Only logged minutes ever count.

mod by_hand;
pub mod clock;
pub mod history;
mod look_back;

use chrono::TimeZone;
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

use crate::db::Db;
use crate::repo::{self, entity, sql_enum, Meta};
use crate::{settings, time, Error, Result};

pub use by_hand::{add_by_hand, SessionByHand, REASON_MAX_CHARS};
pub use look_back::{look_back, LookBack};

sql_enum! {
    #[ts(export)]
    pub enum SessionStatus {
        Running = "running",
        Paused = "paused",
        Completed = "completed",
        Abandoned = "abandoned",
    }
}

entity! {
    #[ts(export)]
    pub struct Session in "sessions" {
        pub intention: String,
        pub location: String,
        pub rules: String,
        pub planned_minutes: i64,
        pub local_date: String,
        pub started_at: i64,
        pub ended_at: Option<i64>,
        pub status: SessionStatus,
        pub last_seen_at: i64,
        /// Set when the app auto-paused because it lost track of time.
        pub interrupted: bool,
        pub end_notified_at: Option<i64>,
        /// Measured focus, fixed when the session ends. None if no timer ran.
        pub focused_ms: Option<i64>,
        pub logged_at: Option<i64>,
        pub logged_minutes: Option<i64>,
        pub quality: Option<i64>,
        pub accomplished: String,
        pub distraction_notes: String,
        /// The planner block this session was started from.
        pub plan_block_key: Option<String>,
        /// Where you stopped and what comes next, written when logging.
        pub next_step: String,
        /// Why no timer ran: only a session added by hand has it.
        pub no_timer_reason: Option<String>,
    }
}

impl Session {
    /// Added by hand, not measured by the timer.
    #[must_use]
    pub fn is_by_hand(&self) -> bool {
        self.no_timer_reason.is_some()
    }
}

entity! {
    #[ts(export)]
    pub struct Pause in "session_pauses" {
        pub session_id: String,
        pub paused_at: i64,
        pub resumed_at: Option<i64>,
        /// Where you stopped, written while paused.
        pub next_step: String,
    }
}

entity! {
    #[ts(export)]
    pub struct Distraction in "distractions" {
        pub session_id: Option<String>,
        pub occurred_at: i64,
        pub local_date: String,
        pub note: String,
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct NewSession {
    pub intention: String,
    pub location: String,
    pub rules: String,
    pub planned_minutes: i64,
    #[serde(default)]
    #[ts(optional)]
    pub plan_block_key: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct SessionLog {
    pub minutes: i64,
    pub quality: i64,
    pub accomplished: String,
    pub distraction_notes: String,
    /// Where you stopped and what comes next.
    #[serde(default)]
    #[ts(optional)]
    pub next_step: Option<String>,
}

/// Longest a pause note or next step may be.
pub const NEXT_STEP_MAX_CHARS: usize = 280;

fn next_step_text(text: &str) -> Result<String> {
    let text = text.trim();
    if text.chars().count() > NEXT_STEP_MAX_CHARS {
        return Err(Error::invalid(
            "Keep where you stopped to a sentence or two.",
        ));
    }
    Ok(text.to_owned())
}

/// The open session as of a given instant.
#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct OpenSession {
    pub session: Session,
    pub focused_ms: i64,
    pub as_of: i64,
    pub distraction_count: i64,
    /// The latest note on a pause of this session: where you stopped.
    pub pause_note: Option<String>,
    /// The open pause's own note, while paused: what the paused screen edits.
    pub open_pause_note: Option<String>,
    /// When the open pause began: tells one pause from the next.
    pub paused_at: Option<i64>,
}

/// An ended session with what the UI needs to log or review it.
#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct EndedSession {
    pub session: Session,
    pub distraction_count: i64,
    pub max_minutes: i64,
    /// The note on the pause that was open when the session ended, if any.
    pub pause_note: Option<String>,
    /// Whether the log opens with the next-step field: ended early, or the timer stayed under
    /// the plan, or a note on where you stopped is waiting.
    pub asks_next_step: bool,
}

fn open_row(conn: &Connection) -> Result<Option<Session>> {
    repo::find_one(conn, "ended_at IS NULL", &[])
}

fn pauses(conn: &Connection, session_id: &str) -> Result<Vec<Pause>> {
    repo::find(conn, "session_id = ?1 ORDER BY paused_at", &[&session_id])
}

fn measure(conn: &Connection, session: &Session, until: i64) -> Result<i64> {
    Ok(focused(session, &pauses(conn, &session.meta.id)?, until))
}

/// Focused time of `session` until `until`, given its pauses.
fn focused(session: &Session, pauses: &[Pause], until: i64) -> i64 {
    let spans: Vec<_> = pauses.iter().map(|p| (p.paused_at, p.resumed_at)).collect();
    clock::focused_ms(session.started_at, until, &spans)
}

fn distraction_count(conn: &Connection, session_id: &str) -> Result<i64> {
    Ok(conn.query_row(
        "SELECT count(*) FROM distractions WHERE session_id = ?1 AND deleted_at IS NULL",
        [session_id],
        |r| r.get(0),
    )?)
}

fn view(conn: &Connection, session: Session, now: i64) -> Result<OpenSession> {
    let pauses = pauses(conn, &session.meta.id)?;
    view_with(conn, session, &pauses, now)
}

/// `view` with the session's pauses already read.
fn view_with(
    conn: &Connection,
    session: Session,
    pauses: &[Pause],
    now: i64,
) -> Result<OpenSession> {
    let note = |n: &String| (!n.is_empty()).then(|| n.clone());
    let open_pause = pauses.iter().rev().find(|p| p.resumed_at.is_none());
    Ok(OpenSession {
        pause_note: pauses.iter().rev().find_map(|p| note(&p.next_step)),
        open_pause_note: open_pause.and_then(|p| note(&p.next_step)),
        paused_at: open_pause.map(|p| p.paused_at),
        focused_ms: focused(&session, pauses, now),
        distraction_count: distraction_count(conn, &session.meta.id)?,
        as_of: now,
        session,
    })
}

/// Read the open session without changing anything.
///
/// # Errors
///
/// `Storage` if the database can't be read.
pub fn current(db: &Db, now: i64) -> Result<Option<OpenSession>> {
    open_row(db.conn())?
        .map(|s| view(db.conn(), s, now))
        .transpose()
}

fn pause_at(conn: &Connection, session: &mut Session, at: i64, now: i64) -> Result<()> {
    repo::insert(
        conn,
        &Pause {
            meta: Meta::new(now),
            session_id: session.meta.id.clone(),
            paused_at: at,
            resumed_at: None,
            next_step: String::new(),
        },
    )?;
    session.status = SessionStatus::Paused;
    repo::update(conn, session, now)
}

/// If a running session has gone silent, pause it back at the last sign of life.
fn reconcile(conn: &Connection, session: &mut Session, now: i64) -> Result<bool> {
    if session.status != SessionStatus::Running || !clock::is_stale(session.last_seen_at, now) {
        return Ok(false);
    }
    session.interrupted = true;
    pause_at(conn, session, session.last_seen_at, now)?;
    Ok(true)
}

/// Load the open session, reconciled, and apply `change` to it atomically.
fn with_open<T>(
    db: &mut Db,
    now: i64,
    change: impl FnOnce(&Connection, Session) -> Result<T>,
) -> Result<T> {
    db.transaction(|conn| {
        let mut session = open_row(conn)?.ok_or_else(|| Error::conflict("No session is open."))?;
        reconcile(conn, &mut session, now)?;
        change(conn, session)
    })
}

/// # Errors
///
/// `Invalid` without an intention or with a length outside 1–720 minutes; `Conflict` if a
/// session is already open; `Storage` if the database fails.
pub fn start<Tz: TimeZone>(db: &mut Db, new: NewSession, now: i64, tz: &Tz) -> Result<OpenSession> {
    let intention = new.intention.trim().to_owned();
    if intention.is_empty() {
        return Err(Error::invalid("Write down what you will produce first."));
    }
    if !(1..=720).contains(&new.planned_minutes) {
        return Err(Error::invalid("Plan between 1 and 720 minutes."));
    }
    db.transaction(|conn| {
        if open_row(conn)?.is_some() {
            return Err(Error::conflict("A session is already open. End it first."));
        }
        let day_start = settings::load(conn)?.day_start_hour;
        let session = Session {
            meta: Meta::new(now),
            intention,
            location: new.location.trim().to_owned(),
            rules: new.rules.trim().to_owned(),
            planned_minutes: new.planned_minutes,
            local_date: time::local_date(now, tz, day_start).to_string(),
            started_at: now,
            ended_at: None,
            status: SessionStatus::Running,
            last_seen_at: now,
            interrupted: false,
            end_notified_at: None,
            focused_ms: None,
            logged_at: None,
            logged_minutes: None,
            quality: None,
            accomplished: String::new(),
            distraction_notes: String::new(),
            plan_block_key: new.plan_block_key,
            next_step: String::new(),
            no_timer_reason: None,
        };
        repo::insert(conn, &session)?;
        view(conn, session, now)
    })
}

/// # Errors
///
/// `Conflict` if no session is open; `Storage` if the database fails.
pub fn pause(db: &mut Db, now: i64) -> Result<OpenSession> {
    with_open(db, now, |conn, mut session| {
        if session.status == SessionStatus::Running {
            pause_at(conn, &mut session, now, now)?;
        }
        view(conn, session, now)
    })
}

/// # Errors
///
/// `Conflict` if no session is open; `Storage` if the database fails.
pub fn resume(db: &mut Db, now: i64) -> Result<OpenSession> {
    with_open(db, now, |conn, mut session| {
        if session.status == SessionStatus::Paused {
            for mut p in pauses(conn, &session.meta.id)? {
                if p.resumed_at.is_none() {
                    p.resumed_at = Some(now.max(p.paused_at));
                    repo::update(conn, &mut p, now)?;
                }
            }
            session.status = SessionStatus::Running;
            session.interrupted = false;
            session.last_seen_at = now;
            repo::update(conn, &mut session, now)?;
        }
        view(conn, session, now)
    })
}

/// Note where you stopped on the session's latest pause: the open one, or the one just
/// resumed (a resume from the tray or a shortcut can land before the paused screen saves).
/// An empty note clears it.
///
/// # Errors
///
/// `Conflict` if no session is open, or it has no pause to note; `Invalid` for a note that is
/// too long; `Storage` if the database fails.
pub fn set_pause_note(db: &mut Db, text: &str, now: i64) -> Result<OpenSession> {
    let text = next_step_text(text)?;
    with_open(db, now, |conn, session| {
        let mut open = pauses(conn, &session.meta.id)?
            .pop()
            .ok_or_else(|| Error::conflict("Pause the session to note where you stopped."))?;
        if open.next_step != text {
            open.next_step = text;
            repo::update(conn, &mut open, now)?;
        }
        view(conn, session, now)
    })
}

/// Note where you stopped on session `id`, wherever it is now: open (see `set_pause_note`), or
/// ended and not yet logged, when the note goes on the pause that was open at the end. The
/// paused screen saves as it goes away, which can land after an end from the tray or a shortcut.
///
/// # Errors
///
/// `NotFound` for an unknown session; `Conflict` if it is logged already, or ended while
/// running; `Invalid` for a note that is too long; `Storage` if the database fails.
pub fn note_where_stopped(db: &mut Db, id: &str, text: &str, now: i64) -> Result<()> {
    let session: Session = repo::get(db.conn(), id)?;
    let Some(ended_at) = session.ended_at else {
        return set_pause_note(db, text, now).map(|_| ());
    };
    if session.logged_at.is_some() {
        return Err(Error::conflict("This session is already logged."));
    }
    let text = next_step_text(text)?;
    db.transaction(|conn| {
        let mut last = pauses(conn, id)?
            .into_iter()
            .find(|p| p.resumed_at == Some(ended_at))
            .ok_or_else(|| Error::conflict("The session ended while running."))?;
        if last.next_step != text {
            last.next_step = text;
            repo::update(conn, &mut last, now)?;
        }
        Ok(())
    })
}

/// # Errors
///
/// `Conflict` if no session is open; `Storage` if the database fails.
pub fn toggle_pause(db: &mut Db, now: i64) -> Result<OpenSession> {
    match current(db, now)? {
        // A silent "running" session is reconciled to paused by `resume`, which then resumes it.
        Some(o)
            if o.session.status == SessionStatus::Running
                && !clock::is_stale(o.session.last_seen_at, now) =>
        {
            pause(db, now)
        }
        _ => resume(db, now),
    }
}

/// Close the open session. `abandoned` records that you gave up on it.
///
/// # Errors
///
/// `Conflict` if no session is open; `Storage` if the database fails.
pub fn end(db: &mut Db, abandoned: bool, now: i64) -> Result<EndedSession> {
    with_open(db, now, |conn, mut session| {
        let ended_at = now.max(session.started_at);
        for mut p in pauses(conn, &session.meta.id)? {
            if p.resumed_at.is_none() {
                p.resumed_at = Some(ended_at.max(p.paused_at));
                repo::update(conn, &mut p, now)?;
            }
        }
        session.focused_ms = Some(measure(conn, &session, ended_at)?);
        session.ended_at = Some(ended_at);
        session.status = if abandoned {
            SessionStatus::Abandoned
        } else {
            SessionStatus::Completed
        };
        repo::update(conn, &mut session, now)?;
        ended_view(conn, session)
    })
}

fn ended_view(conn: &Connection, session: Session) -> Result<EndedSession> {
    // `end` closes the open pause at the end time; an earlier pause's note is stale.
    let pause_note = match session.ended_at {
        Some(ended_at) => pauses(conn, &session.meta.id)?
            .into_iter()
            .find(|p| p.resumed_at == Some(ended_at) && !p.next_step.is_empty())
            .map(|p| p.next_step),
        None => None,
    };
    let timer_under_plan =
        history::timer_minutes(&session).is_some_and(|timer| timer < session.planned_minutes);
    Ok(EndedSession {
        asks_next_step: session.status == SessionStatus::Abandoned
            || timer_under_plan
            || pause_note.is_some(),
        pause_note,
        distraction_count: distraction_count(conn, &session.meta.id)?,
        max_minutes: clock::loggable_minutes(
            session.started_at,
            session.ended_at.unwrap_or(session.started_at),
        ),
        session,
    })
}

/// Write, or later correct, the log of an ended session. What the timer measured never changes, nor
/// the day it was first logged.
///
/// # Errors
///
/// `NotFound` for an unknown session; `Conflict` if it hasn't ended; `Invalid` for minutes
/// beyond its length, a quality outside 1–5, or one added by hand without what got done;
/// `Storage` if the database fails.
pub fn log(db: &mut Db, id: &str, entry: SessionLog, now: i64) -> Result<Session> {
    db.transaction(|conn| {
        let mut session: Session = repo::get(conn, id)?;
        write_log(&mut session, entry, now)?;
        repo::update(conn, &mut session, now)?;
        Ok(session)
    })
}

/// Check `entry` against its session and write it there. Doesn't store it.
fn write_log(session: &mut Session, entry: SessionLog, now: i64) -> Result<()> {
    let Some(ended_at) = session.ended_at else {
        return Err(Error::conflict("End the session before logging it."));
    };
    let max = clock::loggable_minutes(session.started_at, ended_at);
    if !(0..=max).contains(&entry.minutes) {
        return Err(Error::invalid(format!(
            "Minutes must be between 0 and {max}, the length of the session."
        )));
    }
    if !(1..=5).contains(&entry.quality) {
        return Err(Error::invalid("Rate the quality from 1 to 5."));
    }
    let accomplished = entry.accomplished.trim().to_owned();
    if session.is_by_hand() && accomplished.is_empty() {
        return Err(Error::invalid(
            "Write down what got done: no timer measured this session.",
        ));
    }
    session.logged_minutes = Some(entry.minutes);
    session.quality = Some(entry.quality);
    session.accomplished = accomplished;
    session.distraction_notes = entry.distraction_notes.trim().to_owned();
    session.next_step = next_step_text(entry.next_step.as_deref().unwrap_or_default())?;
    session.logged_at = session.logged_at.or(Some(now));
    Ok(())
}

/// One ended session, with what its log form needs, to correct it.
///
/// # Errors
///
/// `NotFound` for an unknown session; `Conflict` if it hasn't ended; `Storage` if the database
/// can't be read.
pub fn ended(db: &Db, id: &str) -> Result<EndedSession> {
    let session: Session = repo::get(db.conn(), id)?;
    if session.ended_at.is_none() {
        return Err(Error::conflict("End the session before logging it."));
    }
    ended_view(db.conn(), session)
}

/// Ended sessions still waiting for their log, the one that just ended first: it is the one you
/// expect to log, or to delete.
///
/// # Errors
///
/// `Storage` if the database can't be read.
pub fn awaiting_log(db: &Db) -> Result<Vec<EndedSession>> {
    repo::find::<Session>(
        db.conn(),
        "ended_at IS NOT NULL AND logged_at IS NULL ORDER BY started_at DESC",
        &[],
    )?
    .into_iter()
    .map(|s| ended_view(db.conn(), s))
    .collect()
}

/// Most recent ended sessions, newest first.
///
/// # Errors
///
/// `Storage` if the database can't be read.
pub fn recent(db: &Db, limit: i64) -> Result<Vec<Session>> {
    repo::find(
        db.conn(),
        "ended_at IS NOT NULL ORDER BY started_at DESC LIMIT ?1",
        &[&limit],
    )
}

/// Take back an ended session, logged or not, with the urges noted during it: the weekly review
/// counts urges by their day, so left behind they would still count.
///
/// # Errors
///
/// `NotFound` for an unknown session; `Conflict` if it hasn't ended; `Storage` if the database
/// fails.
pub fn delete(db: &mut Db, id: &str, now: i64) -> Result<()> {
    db.transaction(|conn| {
        let session: Session = repo::get(conn, id)?;
        if session.ended_at.is_none() {
            return Err(Error::conflict("End the session before deleting it."));
        }
        for urge in repo::find::<Distraction>(conn, "session_id = ?1", &[&id])? {
            repo::soft_delete::<Distraction>(conn, &urge.meta.id, now)?;
        }
        repo::soft_delete::<Session>(conn, id, now)
    })
}

/// Undo `delete`: the session as it was, with the urges that went with it. One that isn't deleted
/// is left alone.
///
/// # Errors
///
/// `NotFound` for an unknown session; `Conflict` if its time was given to one added by hand
/// since; `Storage` if the database fails.
pub fn restore(db: &mut Db, id: &str, now: i64) -> Result<()> {
    db.transaction(|conn| {
        let deleted = repo::find_deleted::<Session>(conn, "id = ?1", &[&id])?.pop();
        // `NotFound` if there never was one.
        if !repo::restore::<Session>(conn, id, now)? {
            return Ok(());
        }
        if let Some(s) = &deleted {
            if let Some(other) = by_hand::same_time(conn, s, now)? {
                return Err(Error::conflict(format!(
                    "“{}” has part of its time now. The same minutes can't count twice.",
                    other.intention
                )));
            }
        }
        // Deleted in one go, they carry the same moment.
        let at = deleted.and_then(|s| s.meta.deleted_at);
        let with_it = "session_id = ?1 AND deleted_at = ?2";
        for urge in repo::find_deleted::<Distraction>(conn, with_it, &[&id, &at])? {
            repo::restore::<Distraction>(conn, &urge.meta.id, now)?;
        }
        Ok(())
    })
}

/// Tally one urge, attached to the open session if there is one.
///
/// # Errors
///
/// `Storage` if the database fails.
pub fn record_distraction<Tz: TimeZone>(
    db: &mut Db,
    note: &str,
    now: i64,
    tz: &Tz,
) -> Result<Distraction> {
    db.transaction(|conn| {
        let session = open_row(conn)?;
        let day_start = settings::load(conn)?.day_start_hour;
        let distraction = Distraction {
            meta: Meta::new(now),
            session_id: session.map(|s| s.meta.id),
            occurred_at: now,
            local_date: time::local_date(now, tz, day_start).to_string(),
            note: note.trim().to_owned(),
        };
        repo::insert(conn, &distraction)?;
        Ok(distraction)
    })
}

#[derive(Debug)]
pub struct Tick {
    pub open: Option<OpenSession>,
    /// The planned duration was reached just now (reported once per session).
    pub target_reached: bool,
    /// The session was just auto-paused because the app had lost track of time.
    pub interrupted: bool,
}

/// Periodic upkeep, also run at startup: heartbeat, crash/sleep recovery, planned end.
///
/// # Errors
///
/// `Storage` if the database fails.
pub fn tick(db: &mut Db, now: i64) -> Result<Tick> {
    db.transaction(|conn| {
        let mut tick = Tick {
            open: None,
            target_reached: false,
            interrupted: false,
        };
        let Some(mut session) = open_row(conn)? else {
            return Ok(tick);
        };
        tick.interrupted = reconcile(conn, &mut session, now)?;
        let pauses = pauses(conn, &session.meta.id)?;
        if session.status == SessionStatus::Running {
            let planned = clock::minutes_ms(session.planned_minutes);
            tick.target_reached =
                session.end_notified_at.is_none() && focused(&session, &pauses, now) >= planned;
            if tick.target_reached {
                session.end_notified_at = Some(now);
            }
            // A clock set back (NTP fixing a wrong hardware clock) puts `now` before the last
            // heartbeat: record one at once, or no crash would be noticed until it catches up.
            let heartbeat_due = now.saturating_sub(session.last_seen_at) >= clock::HEARTBEAT_MS
                || now < session.last_seen_at;
            if tick.target_reached || heartbeat_due {
                session.last_seen_at = now;
                repo::update(conn, &mut session, now)?;
            }
        }
        tick.open = Some(view_with(conn, session, &pauses, now)?);
        Ok(tick)
    })
}

#[cfg(test)]
mod shared_rules_tests;
#[cfg(test)]
mod tests;
