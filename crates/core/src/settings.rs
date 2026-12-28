//! User preferences, stored one row per key so new keys need no migration.

use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use ts_rs::TS;

use crate::db::Db;
use crate::repo::{self, entity, Meta};
use crate::{Error, Result};

entity! {
    pub struct SettingRow in "settings" {
        pub key: String,
        pub value: String,
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", default)]
#[ts(export)]
pub struct Settings {
    /// Local hour at which a new day begins.
    pub day_start_hour: u32,
    /// ISO weekday, 1 = Monday.
    pub week_starts_on: u8,
    /// Pre-filled length of a new session.
    pub default_session_minutes: i64,
    /// Global shortcuts in Tauri accelerator syntax; empty disables one.
    pub hotkey_start: String,
    pub hotkey_distraction: String,
    pub hotkey_open: String,
    /// "HH:MM" local time to be reminded to shut down; empty turns the reminder off.
    pub shutdown_time: String,
    /// ISO weekday of the weekly review, 1 = Monday.
    pub review_weekday: u8,
    /// "HH:MM" on the review day for the reminder; empty turns it off.
    pub review_time: String,
    /// Scheduled internet blocks: outside the allowed windows, the blocklist applies.
    pub internet_blocks: InternetSchedule,
    /// Show the small timer window during sessions when the main window is not in front.
    pub mini_window: bool,
    /// Light or dark colours, or follow the system.
    pub theme: Theme,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export)]
pub enum Theme {
    #[default]
    System,
    Light,
    Dark,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", default)]
#[ts(export)]
pub struct InternetSchedule {
    pub enabled: bool,
    /// ISO weekdays the schedule applies on, 1 = Monday.
    pub days: Vec<u8>,
    /// The part of the day the schedule covers, "HH:MM".
    pub from: String,
    pub to: String,
    /// When distractions are allowed.
    pub allowed: Vec<TimeRange>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct TimeRange {
    pub start: String,
    pub end: String,
}

impl Default for InternetSchedule {
    fn default() -> Self {
        Self {
            enabled: false,
            days: vec![1, 2, 3, 4, 5],
            from: "08:00".into(),
            to: "18:00".into(),
            allowed: vec![
                TimeRange {
                    start: "12:30".into(),
                    end: "13:00".into(),
                },
                TimeRange {
                    start: "16:30".into(),
                    end: "17:00".into(),
                },
            ],
        }
    }
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            day_start_hour: 4,
            week_starts_on: 1,
            default_session_minutes: 90,
            hotkey_start: "Ctrl+Alt+S".into(),
            hotkey_distraction: "Ctrl+Alt+D".into(),
            hotkey_open: "Ctrl+Alt+O".into(),
            shutdown_time: "17:30".into(),
            review_weekday: 5,
            review_time: "15:00".into(),
            internet_blocks: InternetSchedule::default(),
            mini_window: true,
            theme: Theme::System,
        }
    }
}

impl Settings {
    /// # Errors
    ///
    /// `Invalid`, saying which setting is out of range or which shortcuts repeat.
    pub fn validate(&self) -> Result<()> {
        if self.day_start_hour > 12 {
            return Err(Error::invalid(
                "The day must start between 00:00 and 12:00.",
            ));
        }
        if !(1..=7).contains(&self.week_starts_on) {
            return Err(Error::invalid("The week must start on a day from 1 to 7."));
        }
        if !(1..=720).contains(&self.default_session_minutes) {
            return Err(Error::invalid("Sessions last between 1 and 720 minutes."));
        }
        for t in [&self.shutdown_time, &self.review_time] {
            if !t.is_empty() && parse_hhmm(t).is_none() {
                return Err(Error::invalid(format!("\"{t}\" is not a time like 17:30.")));
            }
        }
        let ib = &self.internet_blocks;
        let range = |a: &str, b: &str| match (parse_hhmm(a), parse_hhmm(b)) {
            (Some(x), Some(y)) if x < y => Ok(()),
            _ => Err(Error::invalid(format!(
                "{a}–{b} is not a valid time range."
            ))),
        };
        range(&ib.from, &ib.to)?;
        for w in &ib.allowed {
            range(&w.start, &w.end)?;
        }
        if ib.days.iter().any(|d| !(1..=7).contains(d)) {
            return Err(Error::invalid("Internet block days must be from 1 to 7."));
        }
        if !(1..=7).contains(&self.review_weekday) {
            return Err(Error::invalid("The review day must be from 1 to 7."));
        }
        let keys = [
            &self.hotkey_start,
            &self.hotkey_distraction,
            &self.hotkey_open,
        ];
        let used: Vec<_> = keys.iter().filter(|k| !k.trim().is_empty()).collect();
        if (1..used.len()).any(|i| used[..i].contains(&used[i])) {
            return Err(Error::invalid("Each shortcut must be different."));
        }
        Ok(())
    }
}

impl Settings {
    /// These settings for Windows, where `Ctrl+Alt` is also what `AltGr` sends (D63). As they are
    /// if two shortcuts would then be the same.
    #[must_use]
    pub fn without_alt_gr(&self) -> Settings {
        let mut s = self.clone();
        for keys in [
            &mut s.hotkey_start,
            &mut s.hotkey_distraction,
            &mut s.hotkey_open,
        ] {
            if let Some(other) = off_alt_gr(keys) {
                *keys = other;
            }
        }
        if s.validate().is_ok() {
            s
        } else {
            self.clone()
        }
    }
}

/// `Alt+Shift` and the same key, if `keys` is `Ctrl+Alt` and one that types something: grabbed
/// from the whole system, `Ctrl+Alt+S` is the ś a Polish keyboard can no longer type.
fn off_alt_gr(keys: &str) -> Option<String> {
    let mut parts: Vec<String> = keys.split('+').map(|p| p.trim().to_lowercase()).collect();
    let key = parts.pop().filter(|k| k.chars().count() == 1)?;
    let held = |names: [&str; 2]| parts.iter().any(|p| names.contains(&p.as_str()));
    let alt_gr = parts.len() == 2 && held(["ctrl", "control"]) && held(["alt", "option"]);
    alt_gr.then(|| format!("Alt+Shift+{}", key.to_uppercase()))
}

/// Minutes after midnight for "HH:MM".
#[must_use]
pub fn parse_hhmm(text: &str) -> Option<u32> {
    let (h, m) = text.trim().split_once(':')?;
    let (h, m): (u32, u32) = (h.parse().ok()?, m.parse().ok()?);
    (h < 24 && m < 60 && text.trim().len() == 5).then_some(h * 60 + m)
}

fn as_map(settings: &Settings) -> Result<Map<String, Value>> {
    match serde_json::to_value(settings)? {
        Value::Object(map) => Ok(map),
        _ => Err(Error::invalid("settings must serialise to an object")),
    }
}

/// Stored values over defaults. Unknown or malformed rows are ignored, never fatal, and so is
/// a value `validate` refuses (an older version allowed it, or a hand edit): what this returns
/// is always valid. `ignored_rows` says which rows were left out.
///
/// # Errors
///
/// `Storage` if the database can't be read. Unusable rows are left out, never an error.
pub fn load(conn: &Connection) -> Result<Settings> {
    Ok(read(conn)?.0)
}

/// A value `load` leaves out.
struct LeftOut {
    /// Which, and why.
    what: String,
    /// Its key is a setting; if not, an older version may have written it.
    known: bool,
}

/// The settings, and what is left out of them.
///
/// Read every second: all rows are applied and parsed once. Only when some row doesn't fit
/// are they tried one by one, to keep the rest.
fn read(conn: &Connection) -> Result<(Settings, Vec<LeftOut>)> {
    let defaults = as_map(&Settings::default())?;
    let mut out = Vec::new();
    let mut rows: Vec<(String, Value)> = Vec::new();
    for row in repo::find::<SettingRow>(conn, "", &[])? {
        let known = defaults.contains_key(&row.key);
        match serde_json::from_str(&row.value) {
            Ok(value) if known => rows.push((row.key, value)),
            Ok(_) => out.push(LeftOut {
                what: format!("{} (no such setting)", row.key),
                known,
            }),
            Err(_) => out.push(LeftOut {
                what: format!("{} (not JSON: {})", row.key, row.value),
                known,
            }),
        }
    }
    let mut all = defaults.clone();
    all.extend(rows.iter().cloned());
    if let Some(settings) = valid(&all) {
        return Ok((settings, out));
    }

    // One by one. The shortcuts must differ from each other, not from a default the next row
    // replaces (two of them swapped), so they start empty.
    let mut map = defaults.clone();
    for key in SHORTCUTS {
        map.insert(key.into(), "".into());
    }
    let mut used = Vec::new();
    for (key, value) in rows {
        let what = format!("{key} (not a value it can take: {value})");
        if add_if_valid(&mut map, &key, value) {
            used.push(key);
        } else {
            out.push(LeftOut { what, known: true });
        }
    }
    // One without a usable row has its default, unless another took those keys.
    for key in SHORTCUTS {
        if !used.iter().any(|u| u == key) && !add_if_valid(&mut map, key, defaults[key].clone()) {
            out.push(LeftOut {
                what: format!(
                    "{key} (another shortcut has its default, {})",
                    defaults[key]
                ),
                known: true,
            });
        }
    }
    Ok((serde_json::from_value(Value::Object(map))?, out))
}

/// The fields that must differ from each other.
const SHORTCUTS: [&str; 3] = ["hotkeyStart", "hotkeyDistraction", "hotkeyOpen"];

/// Set `key`, unless that makes the settings invalid. Whether it did.
fn add_if_valid(map: &mut Map<String, Value>, key: &str, value: Value) -> bool {
    let mut candidate = map.clone();
    candidate.insert(key.into(), value);
    let ok = valid(&candidate).is_some();
    if ok {
        *map = candidate;
    }
    ok
}

/// These fields as settings, if they make valid ones.
fn valid(map: &Map<String, Value>) -> Option<Settings> {
    serde_json::from_value::<Settings>(Value::Object(map.clone()))
        .ok()
        .filter(|s| s.validate().is_ok())
}

/// The stored rows `load` leaves out, each with the reason: logged at startup, since `load`
/// runs every second and can't say. Unknown keys included (an older version's settings).
///
/// # Errors
///
/// `Storage` if the database can't be read.
pub fn ignored_rows(conn: &Connection) -> Result<Vec<String>> {
    Ok(read(conn)?.1.into_iter().map(|row| row.what).collect())
}

/// That every stored row for a known setting is used by `load`, over the defaults of those
/// without one. An import checks this, so a file the app would partly ignore is refused
/// instead. Unknown keys pass: an older version may have written them.
///
/// # Errors
///
/// `Invalid`, naming what `load` would leave out; `Storage` if the database can't be read.
pub fn check_stored(conn: &Connection) -> Result<()> {
    let unusable: Vec<String> = read(conn)?
        .1
        .into_iter()
        .filter_map(|row| row.known.then_some(row.what))
        .collect();
    if unusable.is_empty() {
        Ok(())
    } else {
        Err(Error::invalid(unusable.join(", ")))
    }
}

/// # Errors
///
/// `Invalid` as `Settings::validate`; `Storage` if the database fails.
pub fn save(db: &mut Db, settings: &Settings, now: i64) -> Result<()> {
    settings.validate()?;
    db.transaction(|conn| write_changes(conn, settings, now))
}

/// Change only the fields in `patch` (camelCase names, as the UI knows them), on top of what
/// is stored, in one transaction: two screens saving different fields at once can't undo each
/// other's change. Unknown fields and values of the wrong type are refused. Returns the result.
///
/// # Errors
///
/// `Invalid` for an unknown setting, a value of the wrong kind, or a result `validate` refuses;
/// `Storage` if the database fails.
pub fn update(db: &mut Db, patch: &Map<String, Value>, now: i64) -> Result<Settings> {
    db.transaction(|conn| {
        let mut map = as_map(&load(conn)?)?;
        for (key, value) in patch {
            if !map.contains_key(key) {
                return Err(Error::invalid(format!(
                    "There is no setting called \"{key}\"."
                )));
            }
            map.insert(key.clone(), value.clone());
        }
        let next: Settings = serde_json::from_value(Value::Object(map))
            .map_err(|e| Error::invalid(format!("A setting has the wrong kind of value: {e}")))?;
        // `stored` is valid (`load` leaves out a value that isn't), so a refusal here is this
        // patch's, never an old value's blocking every change.
        next.validate()?;
        write_changes(conn, &next, now)?;
        Ok(next)
    })
}

/// After an import on Windows: `without_alt_gr` for the shortcuts the file brought from another
/// system. What changed, for the person to read.
///
/// # Errors
///
/// `Storage` if the database fails.
pub fn leave_alt_gr(db: &mut Db, now: i64) -> Result<Option<String>> {
    let before = load(db.conn())?;
    let after = before.without_alt_gr();
    let changed: Vec<String> = [
        (&before.hotkey_start, &after.hotkey_start),
        (&before.hotkey_distraction, &after.hotkey_distraction),
        (&before.hotkey_open, &after.hotkey_open),
    ]
    .into_iter()
    .filter(|(old, new)| old != new)
    .map(|(old, new)| format!("{old} is now {new}"))
    .collect();
    if changed.is_empty() {
        return Ok(None);
    }
    save(db, &after, now)?;
    Ok(Some(format!(
        "On Windows, Ctrl+Alt types letters on some keyboards, so your shortcuts changed: {}.",
        changed.join(", ")
    )))
}

/// Stores a row for each setting that has none, with its value in `defaults`: the values an
/// install starts with, so a default changed in a later version changes new installs only
/// (plan 3.9; D30 had to work around this once). Rows already there are kept as they are,
/// unusable ones too (`ignored_rows` reports them). Run at every start and after an import.
/// How many rows it wrote.
///
/// # Errors
///
/// `Storage` if the database fails.
pub fn fill_missing(conn: &Connection, defaults: &Settings, now: i64) -> Result<usize> {
    let mut written = 0;
    for (key, value) in as_map(defaults)? {
        if repo::find_one::<SettingRow>(conn, "key = ?1", &[&key])?.is_none() {
            repo::insert(
                conn,
                &SettingRow {
                    meta: Meta::new(now),
                    key,
                    value: value.to_string(),
                },
            )?;
            written += 1;
        }
    }
    Ok(written)
}

/// Store the fields of `settings` that differ from their row, or, without one, from what
/// `load` gives. A row `load` leaves out is replaced even by the value `load` shows instead.
fn write_changes(conn: &Connection, settings: &Settings, now: i64) -> Result<()> {
    let current = as_map(&load(conn)?)?;
    for (key, value) in as_map(settings)? {
        let row = repo::find_one::<SettingRow>(conn, "key = ?1", &[&key])?;
        let unchanged = match &row {
            Some(r) => serde_json::from_str::<Value>(&r.value).ok().as_ref() == Some(&value),
            None => current.get(&key) == Some(&value),
        };
        if unchanged {
            continue;
        }
        let value = value.to_string();
        match row {
            Some(mut row) => {
                row.value = value;
                repo::update(conn, &mut row, now)?;
            }
            None => repo::insert(
                conn,
                &SettingRow {
                    meta: Meta::new(now),
                    key,
                    value,
                },
            )?,
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn defaults_then_round_trip() {
        let mut db = Db::open_in_memory().unwrap();
        assert_eq!(load(db.conn()).unwrap(), Settings::default());

        let wanted = Settings {
            day_start_hour: 6,
            week_starts_on: 7,
            hotkey_open: String::new(),
            theme: Theme::Dark,
            ..Settings::default()
        };
        save(&mut db, &wanted, 10).unwrap();
        assert_eq!(load(db.conn()).unwrap(), wanted);
        let stored = repo::find_one::<SettingRow>(db.conn(), "key = 'theme'", &[]).unwrap();
        assert_eq!(stored.unwrap().value, "\"dark\"");
    }

    #[test]
    fn only_changed_keys_are_written() {
        let mut db = Db::open_in_memory().unwrap();
        let s = Settings {
            day_start_hour: 6,
            ..Settings::default()
        };
        save(&mut db, &s, 10).unwrap();
        save(&mut db, &s, 20).unwrap();
        let rows = repo::find::<SettingRow>(db.conn(), "", &[]).unwrap();
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0].meta.updated_at, 10);
    }

    #[test]
    fn invalid_values_are_rejected_and_bad_rows_ignored() {
        let mut db = Db::open_in_memory().unwrap();
        let bad = Settings {
            day_start_hour: 20,
            ..Settings::default()
        };
        assert!(save(&mut db, &bad, 1).is_err());
        let clash = Settings {
            hotkey_open: "Ctrl+Alt+S".into(),
            ..Settings::default()
        };
        assert!(save(&mut db, &clash, 1).is_err());
        let bad_time = Settings {
            shutdown_time: "5pm".into(),
            ..Settings::default()
        };
        assert!(save(&mut db, &bad_time, 1).is_err());
        assert_eq!(parse_hhmm("17:30"), Some(1050));
        assert_eq!(parse_hhmm("7:30"), None);
        assert_eq!(parse_hhmm("24:00"), None);

        repo::insert(
            db.conn(),
            &SettingRow {
                meta: Meta::new(1),
                key: "dayStartHour".into(),
                value: "\"noon\"".into(),
            },
        )
        .unwrap();
        assert_eq!(load(db.conn()).unwrap(), Settings::default());

        // Next to a good row, a bad one is ignored and the good one kept.
        repo::insert(
            db.conn(),
            &SettingRow {
                meta: Meta::new(1),
                key: "defaultSessionMinutes".into(),
                value: "45".into(),
            },
        )
        .unwrap();
        let loaded = load(db.conn()).unwrap();
        assert_eq!(loaded.default_session_minutes, 45);
        assert_eq!(loaded.day_start_hour, Settings::default().day_start_hour);
        assert_eq!(
            ignored_rows(db.conn()).unwrap(),
            ["dayStartHour (not a value it can take: \"noon\")"]
        );
    }

    #[test]
    fn an_old_value_out_of_range_is_left_out_and_never_blocks_a_change() {
        let mut db = Db::open_in_memory().unwrap();
        for (key, value) in [
            ("dayStartHour", "20"),
            ("oldSetting", "1"),
            ("theme", "\"dark\""),
        ] {
            repo::insert(
                db.conn(),
                &SettingRow {
                    meta: Meta::new(1),
                    key: key.into(),
                    value: value.into(),
                },
            )
            .unwrap();
        }
        let loaded = load(db.conn()).unwrap();
        assert_eq!(loaded.day_start_hour, Settings::default().day_start_hour);
        assert_eq!(loaded.theme, Theme::Dark, "the good row is kept");
        assert!(loaded.validate().is_ok());
        let mut ignored = ignored_rows(db.conn()).unwrap();
        ignored.sort();
        assert_eq!(
            ignored,
            [
                "dayStartHour (not a value it can take: 20)",
                "oldSetting (no such setting)"
            ]
        );
        let patch = |v: Value| v.as_object().unwrap().clone();
        let saved = update(&mut db, &patch(serde_json::json!({"theme": "light"})), 2).unwrap();
        assert_eq!(saved.theme, Theme::Light, "the theme still saves");
        assert!(update(&mut db, &patch(serde_json::json!({"dayStartHour": 30})), 3).is_err());
    }

    #[test]
    fn saving_the_value_shown_replaces_a_row_that_was_left_out() {
        let mut db = Db::open_in_memory().unwrap();
        let bad = SettingRow {
            meta: Meta::new(1),
            key: "dayStartHour".into(),
            value: "20".into(),
        };
        repo::insert(db.conn(), &bad).unwrap();
        let shown = load(db.conn()).unwrap().day_start_hour;
        let patch = serde_json::json!({ "dayStartHour": shown });
        update(&mut db, patch.as_object().unwrap(), 2).unwrap();
        assert!(
            ignored_rows(db.conn()).unwrap().is_empty(),
            "no longer logged at start"
        );
        assert_eq!(load(db.conn()).unwrap().day_start_hour, shown);
    }

    fn row(db: &Db, key: &str, value: &str) {
        let row = SettingRow {
            meta: Meta::new(1),
            key: key.into(),
            value: value.into(),
        };
        repo::insert(db.conn(), &row).unwrap();
    }
    fn shortcuts(s: &Settings) -> [&str; 3] {
        [&s.hotkey_start, &s.hotkey_distraction, &s.hotkey_open]
    }

    #[test]
    fn shortcuts_may_take_each_others_defaults() {
        let mut db = Db::open_in_memory().unwrap();
        fill(&mut db, &Settings::default(), 1);
        let swapped = Settings {
            hotkey_start: "Ctrl+Alt+D".into(),
            hotkey_distraction: "Ctrl+Alt+S".into(),
            ..Settings::default()
        };
        save(&mut db, &swapped, 2).unwrap();
        assert_eq!(load(db.conn()).unwrap(), swapped);
        check_stored(db.conn()).unwrap();
        crate::assert_none(ignored_rows(db.conn()).unwrap());
        // Nor does a bad value elsewhere cost you them.
        db.conn()
            .execute(
                "UPDATE settings SET value = '20' WHERE key = 'dayStartHour'",
                [],
            )
            .unwrap();
        assert_eq!(load(db.conn()).unwrap(), swapped);
        let out = ignored_rows(db.conn()).unwrap();
        assert_eq!(out, ["dayStartHour (not a value it can take: 20)"]);
    }

    #[test]
    fn two_shortcuts_the_same_are_refused_in_a_file_and_one_wins_in_the_app() {
        let both = Db::open_in_memory().unwrap();
        row(&both, "hotkeyStart", "\"Ctrl+Alt+K\"");
        row(&both, "hotkeyOpen", "\"Ctrl+Alt+K\"");
        check_stored(both.conn()).unwrap_err();
        let shown = load(both.conn()).unwrap();
        let k = shortcuts(&shown)
            .iter()
            .filter(|s| **s == "Ctrl+Alt+K")
            .count();
        assert_eq!(k, 1, "{shown:?}");

        // The other one has no row, only that default.
        let default = Db::open_in_memory().unwrap();
        row(&default, "hotkeyOpen", "\"Ctrl+Alt+S\"");
        let why = check_stored(default.conn()).unwrap_err().to_string();
        assert!(why.contains("hotkeyStart (another shortcut has"), "{why}");
        let shown = load(default.conn()).unwrap();
        assert_eq!(shortcuts(&shown), ["", "Ctrl+Alt+D", "Ctrl+Alt+S"]);
    }

    #[test]
    fn windows_shortcuts_leave_alt_gr_to_the_keyboard() {
        assert_eq!(off_alt_gr("Ctrl+Alt+S").unwrap(), "Alt+Shift+S");
        assert_eq!(off_alt_gr("option + control + l").unwrap(), "Alt+Shift+L");
        for fine in [
            "",
            "S",
            "Ctrl+S",
            "Ctrl+Alt+F9",
            "Alt+Shift+S",
            "Ctrl+Shift+Alt+S",
        ] {
            assert_eq!(off_alt_gr(fine), None, "{fine}");
        }
        let s = Settings::default().without_alt_gr();
        assert_eq!(shortcuts(&s), ["Alt+Shift+S", "Alt+Shift+D", "Alt+Shift+O"]);
        assert!(s.validate().is_ok());
        let clash = Settings {
            hotkey_open: "Alt+Shift+S".into(),
            ..Settings::default()
        };
        assert_eq!(clash.without_alt_gr(), clash);
    }

    #[test]
    fn an_import_on_windows_says_which_shortcuts_changed() {
        let mut db = Db::open_in_memory().unwrap();
        let from_linux = Settings {
            hotkey_start: String::new(),
            hotkey_open: "Super+B".into(),
            theme: Theme::Dark,
            ..Settings::default()
        };
        save(&mut db, &from_linux, 1).unwrap();
        let said = leave_alt_gr(&mut db, 2).unwrap().unwrap();
        assert!(
            said.ends_with("changed: Ctrl+Alt+D is now Alt+Shift+D."),
            "{said}"
        );
        let now = load(db.conn()).unwrap();
        assert_eq!(shortcuts(&now), ["", "Alt+Shift+D", "Super+B"]);
        assert_eq!(now.theme, Theme::Dark);
        assert_eq!(leave_alt_gr(&mut db, 3).unwrap(), None);
    }

    fn fill(db: &mut Db, defaults: &Settings, now: i64) -> usize {
        db.transaction(|c| fill_missing(c, defaults, now)).unwrap()
    }

    #[test]
    fn an_install_keeps_the_defaults_it_started_with() {
        let mut db = Db::open_in_memory().unwrap();
        let then = Settings::default();
        let keys = as_map(&then).unwrap().len();
        assert_eq!(fill(&mut db, &then, 1), keys, "a row for every setting");
        // A later version changes two defaults: this install keeps what it had.
        let later = Settings {
            mini_window: !then.mini_window,
            day_start_hour: then.day_start_hour + 1,
            ..then.clone()
        };
        assert_eq!(fill(&mut db, &later, 2), 0);
        assert_eq!(load(db.conn()).unwrap(), then);
    }

    #[test]
    fn an_existing_database_is_filled_with_what_it_showed() {
        let mut db = Db::open_in_memory().unwrap();
        // Stored before rows were filled: only what differed from the defaults.
        let before = Settings {
            theme: Theme::Dark,
            ..Settings::default()
        };
        save(&mut db, &before, 1).unwrap();
        assert_eq!(load(db.conn()).unwrap(), before);
        let keys = as_map(&before).unwrap().len();
        assert_eq!(fill(&mut db, &Settings::default(), 2), keys - 1);
        assert_eq!(load(db.conn()).unwrap(), before, "nothing visible changes");
        // A row left out stays as it is: filling never overwrites.
        assert_eq!(fill(&mut db, &Settings::default(), 3), 0);
    }

    #[test]
    fn patches_change_only_their_fields_and_never_undo_each_other() {
        let mut db = Db::open_in_memory().unwrap();
        let patch = |v: Value| v.as_object().unwrap().clone();
        // Two screens opened on the same settings, each saving its own field.
        let theme = update(&mut db, &patch(serde_json::json!({"theme": "dark"})), 1).unwrap();
        let minutes = update(
            &mut db,
            &patch(serde_json::json!({"defaultSessionMinutes": 45})),
            2,
        )
        .unwrap();
        assert_eq!(theme.theme, Theme::Dark);
        assert_eq!(minutes.theme, Theme::Dark, "the second kept the first");
        assert_eq!(load(db.conn()).unwrap().default_session_minutes, 45);

        let before = load(db.conn()).unwrap();
        for bad in [
            serde_json::json!({"noSuchSetting": 1}),
            serde_json::json!({"dayStartHour": "noon"}),
            serde_json::json!({"dayStartHour": 20}),
        ] {
            assert_eq!(
                update(&mut db, &patch(bad.clone()), 3).unwrap_err().kind(),
                crate::ErrorKind::Invalid,
                "{bad}"
            );
        }
        assert_eq!(
            load(db.conn()).unwrap(),
            before,
            "refused patches change nothing"
        );
    }
}
