//! A week of the plan as an .ics file, to copy once into another calendar (D68).

use chrono::{DateTime, NaiveDate, NaiveTime, TimeDelta, TimeZone, Utc};
use icalendar::{Component, EventLike};

use crate::db::Db;
use crate::planner::week::load_week;
use crate::planner::{parse_date, BlockKind, Draft};
use crate::{Error, Result};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WeekFile {
    pub name: String,
    pub text: String,
    pub blocks: usize,
}

/// What another calendar calls a block without a title, or with its title left out.
fn kind_name(kind: BlockKind) -> &'static str {
    match kind {
        BlockKind::Deep => "Deep work",
        BlockKind::Shallow => "Shallow work",
        BlockKind::Break => "Break",
        BlockKind::Admin => "Admin",
        BlockKind::Commitment => "Commitment",
    }
}

/// When the wall clock shows `min` minutes after `day`'s midnight. A time that a clock change
/// skips is an hour later.
fn instant<Tz: TimeZone>(day: NaiveDate, min: i64, tz: &Tz) -> Option<DateTime<Utc>> {
    let local = day.and_time(NaiveTime::MIN) + TimeDelta::minutes(min);
    let at = |t| tz.from_local_datetime(&t).earliest();
    let instant = at(local).or_else(|| at(local + TimeDelta::hours(1)))?;
    Some(instant.with_timezone(&Utc))
}

fn event<Tz: TimeZone>(
    day: NaiveDate,
    b: &Draft,
    hide_titles: bool,
    now: DateTime<Utc>,
    tz: &Tz,
) -> Option<icalendar::Event> {
    // It came from another calendar.
    if b.event_id.is_some() {
        return None;
    }
    let start = instant(day, b.start_min, tz)?;
    let end = instant(day, b.end_min, tz)?;
    if end <= start.max(now) {
        return None;
    }
    // One of its own for every event of the file. A copy of a weekly rule on a day never opened
    // has no id yet.
    let uid = match (&b.id, &b.recurring_id) {
        (Some(id), _) => id.clone(),
        (None, rule) => format!("{}-{day}", rule.as_deref().unwrap_or_default()),
    };
    let title = if hide_titles || b.title.is_empty() {
        kind_name(b.kind)
    } else {
        &b.title
    };
    Some(
        icalendar::Event::new()
            .uid(&uid)
            .timestamp(now)
            .starts(start)
            .ends(end)
            .summary(title)
            .done(),
    )
}

/// The blocks of `date`'s week (default this week) that aren't over, except those from an
/// imported calendar. Only reads, like the week on screen.
///
/// # Errors
///
/// `Invalid` for a date that isn't YYYY-MM-DD; `Conflict` when no block is left to export;
/// `Storage` if the database can't be read.
pub fn week<Tz: TimeZone>(
    db: &Db,
    date: Option<&str>,
    hide_titles: bool,
    now: i64,
    tz: &Tz,
) -> Result<WeekFile> {
    let at = DateTime::from_timestamp_millis(now).unwrap_or_default();
    let mut file = icalendar::Calendar::empty();
    for (key, value) in [
        ("VERSION", "2.0"),
        ("PRODID", "-//Bollingen//Bollingen//EN"),
        ("METHOD", "PUBLISH"),
        ("X-WR-CALNAME", "Bollingen"),
    ] {
        file.append_property((key, value));
    }
    let plan = load_week(db, date, now, tz)?;
    for day in &plan.days {
        let date = parse_date(&day.date)?;
        file.extend(
            day.blocks
                .iter()
                .filter_map(|b| event(date, b, hide_titles, at, tz)),
        );
    }
    if file.components.is_empty() {
        return Err(Error::conflict(
            "There is nothing to export: no block you planned for this week is still to come.",
        ));
    }
    Ok(WeekFile {
        name: format!("bollingen-week-of-{}.ics", plan.days[0].date),
        blocks: file.components.len(),
        text: file.to_string(),
    })
}

#[cfg(test)]
mod tests;
