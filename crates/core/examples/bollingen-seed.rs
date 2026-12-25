//! Fills a test database for the e2e tests and the README screenshots (plan 5.3).
//!
//! Usage: `bollingen-seed DATABASE NOW_MS < rows.json`
//!
//! The input is `{ table: [row] }`, each row an entity in the JSON the app uses, minus what a
//! default covers. Rows go through `repo::insert`, so a renamed column or an unknown value fails
//! here, by name, instead of seeding something the app would never write.

use std::io::Read;
use std::path::Path;

use bollingen_core::blocking::BlockEntry;
use bollingen_core::db::Db;
use bollingen_core::planner::{Block, Revision};
use bollingen_core::repo::{self, Entity, Meta};
use bollingen_core::scoreboard::{Goal, WeekTarget};
use bollingen_core::sessions::{Distraction, Session};
use serde::de::DeserializeOwned;
use serde_json::{json, Map, Value};

type Failure = Box<dyn std::error::Error>;

/// What can be seeded, parents before their children.
const TABLES: [&str; 7] = [
    "sessions",
    "distractions",
    "plan_revisions",
    "plan_blocks",
    "goals",
    "week_targets",
    "blocklist",
];

/// What a row leaves out: optional columns are null already, these aren't.
fn defaults(table: &str) -> Value {
    match table {
        "sessions" => json!({
            "location": "", "rules": "", "interrupted": false, "accomplished": "",
            "distractionNotes": "", "nextStep": "",
        }),
        "distractions" => json!({ "note": "" }),
        "blocklist" => json!({ "enabled": true }),
        _ => json!({}),
    }
}

fn insert<E: Entity + DeserializeOwned>(
    db: &Db,
    table: &str,
    row: Value,
    now: i64,
) -> Result<(), Failure> {
    let Value::Object(given) = row else {
        return Err("a row must be an object".into());
    };
    let Value::Object(mut full) = serde_json::to_value(Meta::new(now))? else {
        unreachable!("Meta is a struct");
    };
    if let Value::Object(d) = defaults(table) {
        full.extend(d);
    }
    let known = known::<E>(&full);
    if let Some(typo) = given.keys().find(|k| !known.contains(&snake(k))) {
        return Err(format!("no column for {typo}").into());
    }
    full.extend(given);
    repo::insert(
        db.conn(),
        &serde_json::from_value::<E>(Value::Object(full))?,
    )?;
    Ok(())
}

/// The entity's columns and the sync ones: serde alone would ignore a misspelt key.
fn known<E: Entity>(meta: &Map<String, Value>) -> Vec<String> {
    let fields = E::FIELDS.iter().map(ToString::to_string);
    fields.chain(meta.keys().map(|k| snake(k))).collect()
}

fn snake(camel: &str) -> String {
    camel.chars().fold(String::new(), |mut out, c| {
        if c.is_ascii_uppercase() {
            out.push('_');
        }
        out.push(c.to_ascii_lowercase());
        out
    })
}

fn main() -> Result<(), Failure> {
    let mut args = std::env::args().skip(1);
    let (Some(path), Some(now)) = (args.next(), args.next()) else {
        return Err("usage: bollingen-seed DATABASE NOW_MS < rows.json".into());
    };
    let now: i64 = now.parse()?;
    let mut input = String::new();
    std::io::stdin().read_to_string(&mut input)?;
    let mut tables: Map<String, Value> = serde_json::from_str(&input)?;

    let db = Db::open(Path::new(&path), now)?;
    // All or nothing, and one write to disk: thousands of small ones take a slow disk ages.
    db.conn().execute_batch("BEGIN")?;
    for table in TABLES {
        let Some(rows) = tables.remove(table) else {
            continue;
        };
        let Value::Array(rows) = rows else {
            return Err(format!("{table} must be a list").into());
        };
        for (i, row) in rows.into_iter().enumerate() {
            match table {
                "sessions" => insert::<Session>(&db, table, row, now),
                "distractions" => insert::<Distraction>(&db, table, row, now),
                "plan_revisions" => insert::<Revision>(&db, table, row, now),
                "plan_blocks" => insert::<Block>(&db, table, row, now),
                "goals" => insert::<Goal>(&db, table, row, now),
                "week_targets" => insert::<WeekTarget>(&db, table, row, now),
                "blocklist" => insert::<BlockEntry>(&db, table, row, now),
                other => unreachable!("{other} is in TABLES"),
            }
            .map_err(|e| format!("{table}[{i}]: {e}"))?;
        }
    }
    match tables.keys().next() {
        Some(other) => Err(format!("can't seed {other}: add it to TABLES").into()),
        None => Ok(db.conn().execute_batch("COMMIT")?),
    }
}
