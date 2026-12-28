//! A week of plans at a glance (D67). Only reads: a day without a plan shows what opening it
//! would give it (`recurring::drafts_for`), and stays without.

use chrono::{Days, NaiveDate, TimeZone};
use rusqlite::Connection;
use serde::Serialize;
use ts_rs::TS;

use super::plan::{BlockKind, Draft};
use super::{blocks_of, clock, parse_date, recurring, revisions, Block, Clock};
use crate::db::Db;
use crate::scoreboard::{self, score};
use crate::time::week_start;
use crate::Result;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct WeekDay {
    pub date: String,
    /// The day is over: its plan can't change any more.
    pub past: bool,
    pub deep_minutes: i64,
    /// The latest plan's, earliest first. Without an id where the day has no plan yet.
    pub blocks: Vec<Draft>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct WeekPlan {
    pub today: String,
    /// Minutes since `today`'s midnight.
    pub now_min: i64,
    pub days: Vec<WeekDay>,
    pub deep_minutes: i64,
    /// The Scoreboard's, once you have ever set one, for this week or a later one. What became of
    /// an earlier week is the Scoreboard's to say.
    pub target_minutes: Option<i64>,
}

/// The blocks `day` has, or would get if it were opened now.
fn blocks_on(conn: &Connection, day: NaiveDate, c: &Clock) -> Result<Vec<Draft>> {
    let mut blocks = match revisions(conn, &day.to_string())?.last() {
        Some(latest) => blocks_of(conn, &latest.meta.id)?
            .iter()
            .map(Block::draft)
            .collect(),
        None if day < c.today => Vec::new(),
        None => recurring::drafts_for(conn, day, c)?,
    };
    blocks.sort_by_key(|b| (b.start_min, b.end_min));
    Ok(blocks)
}

/// The week `date` (default today) is in.
///
/// # Errors
///
/// `Invalid` for a date that isn't YYYY-MM-DD; `Storage` if the database can't be read.
pub fn load_week<Tz: TimeZone>(db: &Db, date: Option<&str>, now: i64, tz: &Tz) -> Result<WeekPlan> {
    let conn = db.conn();
    let c = clock(conn, now, tz)?;
    let start = week_start(date.map_or(Ok(c.today), parse_date)?, c.first_day);
    let days = score::days_of_week(start)
        .into_iter()
        .map(|day| {
            let blocks = blocks_on(conn, day, &c)?;
            Ok(WeekDay {
                date: day.to_string(),
                past: day < c.today,
                deep_minutes: blocks
                    .iter()
                    .filter(|b| b.kind == BlockKind::Deep)
                    .map(|b| b.end_min - b.start_min)
                    .sum(),
                blocks,
            })
        })
        .collect::<Result<Vec<_>>>()?;
    let target = scoreboard::targets(conn)?
        .range(..=start)
        .next_back()
        .map(|(_, minutes)| *minutes);
    Ok(WeekPlan {
        today: c.today.to_string(),
        now_min: c.now_min,
        deep_minutes: days.iter().map(|d| d.deep_minutes).sum(),
        target_minutes: target.filter(|_| c.today < start + Days::new(7)),
        days,
    })
}

#[cfg(test)]
mod tests;
