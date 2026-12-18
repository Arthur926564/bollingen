//! Distraction blocking: the blocklist, and what to enforce right now.
//! Enforcement itself (hosts helper, stopping apps) lives behind interfaces in the shell.

pub mod policy;
pub mod procs;

use bollingen_blockproto::{expand, normalize_domain, MAX_DOMAINS};
use chrono::{TimeZone, Timelike};
use serde::Serialize;
use ts_rs::TS;

use crate::db::Db;
use crate::repo::{self, entity, sql_enum, Meta};
use crate::sessions::{self, SessionStatus};
use crate::{settings, Error, Result};
use policy::{Decision, Now, SessionState};

sql_enum! {
    #[ts(export)]
    pub enum EntryKind {
        Site = "site",
        App = "app",
    }
}

entity! {
    #[ts(export)]
    pub struct BlockEntry in "blocklist" {
        pub kind: EntryKind,
        pub value: String,
        pub enabled: bool,
    }
}

/// # Errors
///
/// `Storage` if the database can't be read.
pub fn list(db: &Db) -> Result<Vec<BlockEntry>> {
    repo::find(db.conn(), "1 ORDER BY kind DESC, value", &[])
}

/// Why an app may not be stopped.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Protected {
    /// Part of the desktop session: stopping it would end or break the session.
    Session,
    /// Runs many programs (an interpreter, a runtime, a sandbox): stopping it stops them all.
    Runtime,
}

/// Linux program names that are never stopped (Q1). A trailing `*` matches a prefix. Names are
/// compared without case. The macOS and Windows ports add their own lists.
const PROTECTED_SESSION: &[&str] = &[
    // The app itself, its renderer, and the helper.
    "bollingen*",
    "webkit*",
    // Init, login, privilege and remote access.
    "systemd*",
    "init",
    "login",
    "agetty",
    "dbus*",
    "polkit*",
    "sudo",
    "su",
    "doas",
    "pkexec",
    "ssh*",
    "gnome-keyring*",
    "kwalletd*",
    // Shells and terminals' multiplexers.
    "sh",
    "bash",
    "zsh",
    "fish",
    "dash",
    "ksh",
    "tcsh",
    "nu",
    "tmux",
    "screen",
    // Display managers, display servers and compositors.
    "gdm*",
    "sddm*",
    "lightdm*",
    "greetd",
    "xorg",
    "x",
    "xwayland",
    "gnome-shell",
    "gnome-session*",
    "mutter",
    "plasmashell",
    "kwin*",
    "ksmserver",
    "startplasma*",
    "xfwm4",
    "xfce4-session",
    "cinnamon*",
    "budgie*",
    "sway",
    "swaybg",
    "hyprland",
    "river",
    "niri",
    "labwc",
    "wayfire",
    "weston",
    "cage",
    "i3",
    "openbox",
    "awesome",
    "bspwm",
    "dwm",
    "xmonad*",
    "qtile",
    "herbstluftwm",
    "icewm*",
    "fluxbox",
    "enlightenment*",
    "xinit",
    "startx",
    "mate-session",
    "marco",
    "lxqt-session",
    "lxsession",
    "gala",
    "gnome-flashback",
    "cosmic-*",
    "kded*",
    "plasma_session",
    // Bars and notification daemons people's sessions depend on.
    "waybar",
    "mako",
    "dunst",
    // Session services: audio, portals, input, accessibility, network, files.
    "pipewire*",
    "wireplumber",
    "pulseaudio",
    "xdg-desktop-portal*",
    "xdg-document-portal",
    "xdg-permission-store",
    "at-spi*",
    "ibus*",
    "fcitx*",
    "networkmanager",
    "gvfs*",
];
const PROTECTED_RUNTIME: &[&str] = &[
    "python*",
    "node",
    "nodejs",
    "deno",
    "bun",
    "electron*",
    "java",
    "ruby",
    "perl",
    "php",
    "dotnet",
    "mono",
    "wine*",
    "bwrap",
    "flatpak*",
    // snap and snapd only: snapshot is GNOME's camera app.
    "snap",
    "snapd",
    "appimage*",
    "env",
    "xdg-open",
];

/// Whether `name` (a program name, as on the blocklist) is one Bollingen never stops.
#[must_use]
pub fn protected(name: &str) -> Option<Protected> {
    let name = name.trim().to_lowercase();
    let hit = |list: &[&str]| {
        list.iter().any(|p| match p.strip_suffix('*') {
            Some(prefix) => name.starts_with(prefix),
            None => name == *p,
        })
    };
    if hit(PROTECTED_SESSION) {
        Some(Protected::Session)
    } else if hit(PROTECTED_RUNTIME) {
        Some(Protected::Runtime)
    } else {
        None
    }
}

/// Normalise a site to a host name, an app to its program name.
///
/// # Errors
///
/// `Invalid` for an empty entry, a site that isn't a domain, or an app Bollingen never stops
/// (the desktop itself, or a runtime many programs share).
pub fn normalize(kind: EntryKind, value: &str) -> Result<String> {
    match kind {
        EntryKind::Site => normalize_domain(value).ok_or_else(|| {
            Error::invalid(format!(
                "\"{}\" is not a site name like reddit.com.",
                value.trim()
            ))
        }),
        EntryKind::App => {
            let v = value.trim();
            let name = v.rsplit('/').next().unwrap_or(v).to_owned();
            if name.is_empty() || name.len() > 64 || name.contains(char::is_whitespace) {
                return Err(Error::invalid("Give the app's program name, e.g. discord."));
            }
            match protected(&name) {
                Some(Protected::Session) => Err(Error::invalid(format!(
                    "{name} keeps your desktop running, so Bollingen never stops it."
                ))),
                Some(Protected::Runtime) => Err(Error::invalid(format!(
                    "{name} runs many programs at once, so stopping it could stop ones you \
                     need. Block an app by its own name, e.g. discord. One that runs only as \
                     {name} (a Java game, a Python script) can't be told apart from the rest."
                ))),
                None => Ok(name),
            }
        }
    }
}

/// The most sites switched on at once. Each expands to at most 4 host names (`expand`), so
/// they stay within what the helper accepts (`MAX_DOMAINS`); past it the helper would refuse
/// the whole request and nothing would be blocked. Sites switched off don't count.
pub const MAX_SITES: usize = MAX_DOMAINS / 4;

/// Sites switched on now.
fn sites_on(conn: &rusqlite::Connection) -> Result<usize> {
    Ok(repo::find::<BlockEntry>(conn, "kind = ?1 AND enabled = 1", &[&EntryKind::Site])?.len())
}

/// Refused when one more site switched on would pass `MAX_SITES`.
fn check_room_for_a_site(conn: &rusqlite::Connection) -> Result<()> {
    if sites_on(conn)? >= MAX_SITES {
        return Err(Error::invalid(format!(
            "At most {MAX_SITES} sites can be switched on. Switch some off or remove them first."
        )));
    }
    Ok(())
}

/// # Errors
///
/// `Invalid` as `normalize`, or when the sites switched on are at their limit; `Conflict` if
/// the entry is already on the list; `Storage` if the database fails.
pub fn add(db: &mut Db, kind: EntryKind, value: &str, now: i64) -> Result<BlockEntry> {
    let value = normalize(kind, value)?;
    db.transaction(|conn| {
        if kind == EntryKind::Site {
            check_room_for_a_site(conn)?;
        }
        if repo::find_one::<BlockEntry>(conn, "kind = ?1 AND value = ?2", &[&kind, &value])?
            .is_some()
        {
            return Err(Error::conflict(format!("{value} is already on the list.")));
        }
        let entry = BlockEntry {
            meta: Meta::new(now),
            kind,
            value,
            enabled: true,
        };
        repo::insert(conn, &entry)?;
        Ok(entry)
    })
}

/// Switching an entry on holds it to the rules for adding one: an import may have brought in
/// a protected program or more sites than fit, switched off (`settle_imported`).
///
/// # Errors
///
/// `NotFound` for an unknown entry; `Invalid` when switching on an entry `normalize` refuses,
/// or a site past the limit; `Storage` if the database fails.
pub fn set_enabled(db: &mut Db, id: &str, enabled: bool, now: i64) -> Result<()> {
    db.transaction(|conn| {
        let mut e: BlockEntry = repo::get(conn, id)?;
        if enabled && !e.enabled {
            normalize(e.kind, &e.value)?;
            if e.kind == EntryKind::Site {
                check_room_for_a_site(conn)?;
            }
        }
        e.enabled = enabled;
        repo::update(conn, &mut e, now)
    })
}

/// After an import: entries the app would refuse to switch on now are switched off instead of
/// refusing the file (your own older export may name a program protected since, D40), and so
/// are sites past `MAX_SITES`. Returns a line for each, to show. A malformed entry is an error.
///
/// # Errors
///
/// `Storage` if the database fails.
pub fn settle_imported(conn: &rusqlite::Connection, now: i64) -> Result<Vec<String>> {
    let mut notes = Vec::new();
    let mut on = 0;
    let mut over = 0;
    for mut e in repo::find::<BlockEntry>(conn, "enabled = 1", &[])? {
        if e.kind == EntryKind::App && protected(&e.value).is_some() {
            let why = normalize(e.kind, &e.value).err().map(|e| e.to_string());
            notes.push(format!("Switched off: {}", why.unwrap_or_default()));
        } else if e.kind == EntryKind::Site && on >= MAX_SITES {
            over += 1;
        } else {
            on += usize::from(e.kind == EntryKind::Site);
            continue;
        }
        e.enabled = false;
        repo::update(conn, &mut e, now)?;
    }
    if over > 0 {
        let sites = if over == 1 { "site" } else { "sites" };
        notes.push(format!(
            "Switched off {over} {sites}: at most {MAX_SITES} can be on at once."
        ));
    }
    Ok(notes)
}

/// # Errors
///
/// `NotFound` for an unknown entry; `Storage` if the database fails.
pub fn remove(db: &mut Db, id: &str, now: i64) -> Result<()> {
    db.transaction(|conn| repo::soft_delete::<BlockEntry>(conn, id, now))
}

/// Whether the site-blocking helper can be reached.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub enum Helper {
    Connected,
    /// No helper on this machine (`AppImage`, built from source).
    NotInstalled,
    /// The helper's systemd unit is installed but not running: one click can turn it on.
    Off,
    /// The helper runs for another account on this machine (it serves one user).
    OtherUser,
    /// Tests and development: actions are only logged.
    DryRun,
    Error,
    /// This system has no way to block sites yet (macOS and Windows, D32).
    Unsupported,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct StoppedApp {
    pub app: String,
    pub at: i64,
}

/// What is enforced right now, as reported by the shell.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct Enforcement {
    pub plan: Plan,
    pub helper: Helper,
    pub sites_blocked: bool,
    pub stopped: Vec<StoppedApp>,
    pub error: Option<String>,
}

/// What the shell should enforce now.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct Plan {
    pub decision: Decision,
    /// Host names to block (expanded), empty when inactive.
    pub sites: Vec<String>,
    /// App names to stop, empty when inactive.
    pub apps: Vec<String>,
    pub site_entries: usize,
    pub app_entries: usize,
}

/// `s`, `open` and `shutdown_done` (`shutdown::done_now`): read once a tick by the caller.
///
/// # Errors
///
/// `Storage` if the database can't be read.
pub fn evaluate<Tz: TimeZone>(
    db: &Db,
    s: &settings::Settings,
    open: Option<&sessions::OpenSession>,
    shutdown_done: bool,
    now: i64,
    tz: &Tz,
) -> Result<Plan> {
    let session = match open {
        None => SessionState::None,
        Some(o) => match o.session.status {
            SessionStatus::Running => SessionState::Running,
            SessionStatus::Paused if o.session.interrupted => SessionState::Interrupted,
            _ => SessionState::Paused,
        },
    };
    let local = chrono::DateTime::from_timestamp_millis(now)
        .unwrap_or_default()
        .with_timezone(tz);
    let decision = policy::decide(
        &Now {
            weekday: crate::time::weekday_number(&local),
            minute: local.hour() * 60 + local.minute(),
        },
        session,
        &s.internet_blocks,
        shutdown_done,
    );
    let entries: Vec<BlockEntry> = list(db)?.into_iter().filter(|e| e.enabled).collect();
    let values = |k: EntryKind| -> Vec<String> {
        entries
            .iter()
            .filter(|e| e.kind == k)
            .map(|e| e.value.clone())
            .collect()
    };
    let (site_list, app_list) = (values(EntryKind::Site), values(EntryKind::App));
    Ok(Plan {
        sites: if decision.active {
            // Never more than the helper takes: `add` and imports keep within it already.
            let mut sites = expand(&site_list);
            sites.truncate(MAX_DOMAINS);
            sites
        } else {
            Vec::new()
        },
        apps: if decision.active {
            app_list.clone()
        } else {
            Vec::new()
        },
        site_entries: site_list.len(),
        app_entries: app_list.len(),
        decision,
    })
}

#[cfg(test)]
mod tests {
    use chrono::Utc;

    use super::*;
    use crate::shutdown;

    /// `evaluate` as a tick calls it: with the settings and the open session read first.
    fn eval(db: &Db, now: i64) -> Result<Plan> {
        let s = settings::load(db.conn())?;
        let open = sessions::current(db, now)?;
        let done = shutdown::done_now(db.conn(), &s, now, &Utc)?;
        evaluate(db, &s, open.as_ref(), done, now, &Utc)
    }
    use crate::sessions::NewSession;

    /// Monday 2026-11-30 10:00 UTC.
    const MON_10: i64 = 1_796_032_800_000;

    #[test]
    fn list_management_and_normalisation() {
        let mut db = Db::open_in_memory().unwrap();
        add(
            &mut db,
            EntryKind::Site,
            "https://www.reddit.com/r/rust",
            MON_10,
        )
        .unwrap();
        assert!(add(&mut db, EntryKind::Site, "www.reddit.com", MON_10).is_err());
        assert!(add(&mut db, EntryKind::Site, "not a site", MON_10).is_err());
        assert!(add(&mut db, EntryKind::App, "two words", MON_10).is_err());
        let app = add(&mut db, EntryKind::App, "/usr/bin/discord", MON_10).unwrap();
        assert_eq!(app.value, "discord");
        set_enabled(&mut db, &app.meta.id, false, MON_10).unwrap();
        let l = list(&db).unwrap();
        assert_eq!(
            l.iter()
                .map(|e| (e.value.as_str(), e.enabled))
                .collect::<Vec<_>>(),
            [("www.reddit.com", true), ("discord", false)]
        );
        remove(&mut db, &app.meta.id, MON_10).unwrap();
        assert_eq!(list(&db).unwrap().len(), 1);
    }

    #[test]
    fn a_full_list_stays_within_what_the_helper_accepts() {
        let mut db = Db::open_in_memory().unwrap();
        for i in 0..MAX_SITES {
            add(
                &mut db,
                EntryKind::Site,
                &format!("www.site{i}.com"),
                MON_10,
            )
            .unwrap();
        }
        let e = add(&mut db, EntryKind::Site, "one-more.com", MON_10).unwrap_err();
        assert!(e.to_string().contains("At most 500 sites"), "{e}");
        // Switched off, one can go on; switching it back on is refused while the list is full.
        let first = list(&db).unwrap()[0].meta.id.clone();
        set_enabled(&mut db, &first, false, MON_10).unwrap();
        let extra = add(&mut db, EntryKind::Site, "one-more.com", MON_10).unwrap();
        assert!(set_enabled(&mut db, &first, true, MON_10).is_err());
        set_enabled(&mut db, &extra.meta.id, false, MON_10).unwrap();
        set_enabled(&mut db, &first, true, MON_10).unwrap();
        // Apps don't count.
        add(&mut db, EntryKind::App, "discord", MON_10).unwrap();
        let new = NewSession {
            intention: "x".into(),
            planned_minutes: 30,
            ..Default::default()
        };
        sessions::start(&mut db, new, MON_10, &Utc).unwrap();
        let sites = eval(&db, MON_10 + 1000).unwrap().sites;
        // www.siteN.com, siteN.com, m.siteN.com: within MAX_DOMAINS, none dropped.
        assert_eq!(sites.len(), MAX_SITES * 3);
    }

    #[test]
    fn programs_that_keep_the_desktop_running_are_refused() {
        for name in [
            "gnome-shell",
            "/usr/bin/Xwayland",
            "systemd",
            "systemd-logind",
            "plasmashell",
            "pipewire-pulse",
            "WebKitWebProcess",
            "bollingen",
            "Hyprland",
            "bash",
            "sshd",
            "xmonad-x86_64-linux",
            "waybar",
            "cosmic-comp",
        ] {
            let e = normalize(EntryKind::App, name).unwrap_err();
            assert_eq!(e.kind(), crate::ErrorKind::Invalid, "{name}");
            assert!(e.to_string().contains("never stops it"), "{name}: {e}");
        }
        for name in [
            "python3",
            "python3.12",
            "node",
            "electron",
            "electron32",
            "flatpak",
            "java",
        ] {
            let e = normalize(EntryKind::App, name).unwrap_err();
            assert!(e.to_string().contains("by its own name"), "{name}: {e}");
        }
        // Ordinary apps, including ones whose names merely contain a protected word.
        for name in [
            "discord",
            "steam",
            "slack",
            "Spotify",
            "firefox",
            "bashtop",
            "nodepad",
            "snapshot",
            "snap-store",
        ] {
            assert!(normalize(EntryKind::App, name).is_ok(), "{name}");
        }
    }

    #[test]
    fn evaluates_sessions_and_the_schedule() {
        let mut db = Db::open_in_memory().unwrap();
        add(&mut db, EntryKind::Site, "youtube.com", MON_10).unwrap();
        add(&mut db, EntryKind::App, "discord", MON_10).unwrap();
        let idle = eval(&db, MON_10).unwrap();
        assert!(!idle.decision.active && idle.sites.is_empty() && idle.apps.is_empty());
        assert_eq!((idle.site_entries, idle.app_entries), (1, 1));

        sessions::start(
            &mut db,
            NewSession {
                intention: "x".into(),
                planned_minutes: 30,
                ..Default::default()
            },
            MON_10,
            &Utc,
        )
        .unwrap();
        let busy = eval(&db, MON_10 + 1000).unwrap();
        assert!(busy.decision.active);
        assert_eq!(
            busy.sites,
            ["m.youtube.com", "www.youtube.com", "youtube.com"]
        );
        assert_eq!(busy.apps, ["discord"]);
        sessions::end(&mut db, false, MON_10 + 2000).unwrap();

        let mut s = settings::load(db.conn()).unwrap();
        s.internet_blocks.enabled = true;
        settings::save(&mut db, &s, MON_10).unwrap();
        let scheduled = eval(&db, MON_10 + 3000).unwrap();
        assert_eq!(
            scheduled.decision.reason,
            Some(policy::BlockReason::OutsideInternetWindow)
        );
        // 12:45 is inside the default 12:30–13:00 window.
        assert!(!eval(&db, MON_10 + 165 * 60_000).unwrap().decision.active);
    }
}
