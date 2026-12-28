use std::path::PathBuf;
use std::sync::atomic::AtomicBool;
use std::sync::{Mutex, MutexGuard};

use bollingen_core::blocking::{Enforcement, Plan};
use bollingen_core::db::Db;
use bollingen_core::keep;
use bollingen_core::reminders::Sent;
use bollingen_core::settings::{self, Settings};

use crate::blocker::Engine;
use crate::desktop::Desktop;
use crate::events::{self, Topic};
use crate::mini::Mini;
use tauri::{AppHandle, Manager};

pub struct AppState {
    db: Mutex<Db>,
    pub data_dir: PathBuf,
    /// Built from the repo (`tauri.dev.conf.json`), not installed from the package.
    pub dev: bool,
    pub desktop: Desktop,
    #[cfg(target_os = "linux")]
    pub desktop_dark: crate::theme::DesktopDark,
    blocker: Mutex<Engine>,
    /// What blocking is doing, as of the last tick. The Blocking page reads this, never the
    /// engine, whose lock the ticker holds while it talks to the helper (plan 2.1).
    blocking_status: Mutex<Option<Enforcement>>,
    /// Set while `helper_enable` waits for the password: one `systemctl` at a time.
    pub enabling: AtomicBool,
    /// Reminders already sent today. In memory: a restart may repeat one, at most once.
    pub sent: Mutex<Sent>,
    /// The mini window's state (`mini.rs`).
    pub mini: Mutex<Mini>,
}

/// `BOLLINGEN_DATA_DIR` overrides the platform data directory (used by tests). On Windows
/// that is Local AppData, not the roaming profile: a SQLite file shouldn't follow the user
/// between machines (D34).
pub fn data_dir(app: &AppHandle) -> tauri::Result<PathBuf> {
    match crate::env::data_dir() {
        Some(dir) => Ok(dir),
        None if cfg!(windows) => app.path().app_local_data_dir(),
        None => app.path().app_data_dir(),
    }
}

impl AppState {
    pub fn open(app: &AppHandle, desktop: Desktop) -> Result<Self, Box<dyn std::error::Error>> {
        let data_dir = data_dir(app)?;
        std::fs::create_dir_all(&data_dir)?;
        // Only this account may read the database, its backups and logs.
        bollingen_core::db::make_private(&data_dir)?;
        crate::log::init(&data_dir);
        let path = data_dir.join("deepwork.db");
        let fresh = !path.exists();
        let (mut db, recovered) = keep::open(&path, now_ms())?;
        if let Some(r) = &recovered {
            let what = match &r.damaged {
                Some(kept) => format!("damaged, kept as {kept}"),
                None => "gone".into(),
            };
            crate::log::error(&format!("database {what}: opened the copy of {}", r.day));
        }
        let fresh = fresh && recovered.is_none();
        // Every setting gets a row with the value it starts at (plan 3.9): a default changed in
        // a later version then reaches new installs only. A new database starts with the mini
        // window (D30) and the shortcuts (D63) as this desktop wants them; an existing one keeps
        // what it showed.
        let mut defaults = Settings::default();
        if fresh {
            defaults.mini_window = desktop.mini_on_by_default();
            if cfg!(windows) {
                defaults = defaults.without_alt_gr();
            }
        }
        let now = now_ms();
        db.transaction(|conn| settings::fill_missing(conn, &defaults, now))?;
        // `load` (every second) leaves out rows it can't use without a word: say so once.
        for row in settings::ignored_rows(db.conn()).unwrap_or_default() {
            crate::log::error(&format!("setting ignored: {row}"));
        }
        let dev = app.config().identifier.ends_with(".dev");
        let mut blocker = Engine::from_env(dev.then(|| data_dir.join("blocker-dry-run.jsonl")));
        blocker.startup();
        Ok(Self {
            db: Mutex::new(db),
            data_dir,
            dev,
            desktop,
            #[cfg(target_os = "linux")]
            desktop_dark: crate::theme::DesktopDark::default(),
            blocker: Mutex::new(blocker),
            blocking_status: Mutex::new(None),
            enabling: AtomicBool::new(false),
            sent: Mutex::new(Sent::default()),
            mini: Mutex::new(Mini::default()),
        })
    }

    pub fn blocking_status(&self) -> Option<Enforcement> {
        self.blocking_status
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .clone()
    }

    /// Sync blocking to `plan` and publish what it now does.
    pub fn sync_blocking(&self, plan: Plan, now_ms: i64) {
        let status = {
            let mut engine = self.blocker();
            engine.sync(plan, now_ms);
            engine.status()
        };
        *self
            .blocking_status
            .lock()
            .unwrap_or_else(|p| p.into_inner()) = status;
    }

    pub fn blocker(&self) -> MutexGuard<'_, Engine> {
        self.blocker.lock().unwrap_or_else(|p| p.into_inner())
    }

    /// The database, to read. Writing needs `&mut Db`, which only `write` and `upkeep` give.
    pub fn db(&self) -> Reader<'_> {
        Reader(self.lock())
    }

    /// Runs `f` on the database, then, if it succeeded, tells the pages what changed and
    /// brings the tray and the mini window up to date (plan 3.2).
    pub fn write<T, E>(
        &self,
        app: &AppHandle,
        topics: &[Topic],
        f: impl FnOnce(&mut Db) -> Result<T, E>,
    ) -> Result<T, E> {
        // The lock is released before the tray and the mini window read.
        let out = f(&mut self.lock())?;
        announce(app, topics);
        Ok(out)
    }

    /// `write` for work that may find nothing to do (a `prepare`): tells only when `f` says
    /// it wrote.
    pub fn write_if<E>(
        &self,
        app: &AppHandle,
        topics: &[Topic],
        f: impl FnOnce(&mut Db) -> Result<bool, E>,
    ) -> Result<bool, E> {
        let wrote = f(&mut self.lock())?;
        if wrote {
            announce(app, topics);
        }
        Ok(wrote)
    }

    /// A write that tells nobody: the ticker's heartbeat, which emits what the tick decides
    /// and refreshes the tray from what it read (D41).
    pub fn upkeep<T>(&self, f: impl FnOnce(&mut Db) -> T) -> T {
        f(&mut self.lock())
    }

    fn lock(&self) -> MutexGuard<'_, Db> {
        // Writes are transactional, so a panic elsewhere cannot leave the DB half-written.
        self.db
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }
}

/// After a write: the pages showing `topics` refetch, and the tray and the mini window catch up.
fn announce(app: &AppHandle, topics: &[Topic]) {
    events::changed(app, topics);
    #[cfg(target_os = "linux")]
    if topics.contains(&Topic::Settings) {
        crate::theme::apply(app);
    }
    crate::tray::refresh(app);
    crate::mini::sync(app);
}

/// The database behind `AppState::db`: derefs to `&Db` only.
pub struct Reader<'a>(MutexGuard<'a, Db>);

impl std::ops::Deref for Reader<'_> {
    type Target = Db;
    fn deref(&self) -> &Db {
        &self.0
    }
}

/// `BOLLINGEN_FAKE_NOW` (epoch ms) shifts the clock for end-to-end tests; time still advances.
pub fn now_ms() -> i64 {
    let real = chrono::Utc::now().timestamp_millis();
    // Global, not in `AppState`: `AppState::open` reads the clock before the state exists,
    // and the offset is fixed for the whole run (read once from the environment).
    static OFFSET: std::sync::OnceLock<i64> = std::sync::OnceLock::new();
    real + OFFSET.get_or_init(|| crate::env::fake_now().map_or(0, |fake| fake - real))
}

/// The day it is for the user.
pub fn today() -> chrono::NaiveDate {
    use chrono::TimeZone;
    // `single`: a moment in time is never ambiguous, only out of chrono's range.
    let now = tz().timestamp_millis_opt(now_ms()).single();
    now.unwrap_or_default().date_naive()
}

/// The user's time zone. Core functions take it explicitly so they stay testable.
pub fn tz() -> chrono::Local {
    chrono::Local
}
