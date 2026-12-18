use std::path::PathBuf;
use std::sync::{Mutex, MutexGuard};

use bollingen_core::db::Db;
use bollingen_core::settings::{self, Settings};

use crate::blocker::Engine;
use crate::desktop::Desktop;
use tauri::{AppHandle, Manager};

pub struct AppState {
    db: Mutex<Db>,
    pub data_dir: PathBuf,
    /// Built from the repo (`tauri.dev.conf.json`), not installed from the package.
    pub dev: bool,
    pub desktop: Desktop,
    blocker: Mutex<Engine>,
}

impl AppState {
    /// `BOLLINGEN_DATA_DIR` overrides the platform data directory (used by tests). On Windows
    /// that is Local AppData, not the roaming profile: a SQLite file shouldn't follow the user
    /// between machines (D34).
    pub fn open(app: &AppHandle, desktop: Desktop) -> Result<Self, Box<dyn std::error::Error>> {
        let data_dir = match std::env::var_os("BOLLINGEN_DATA_DIR") {
            Some(dir) => PathBuf::from(dir),
            None if cfg!(windows) => app.path().app_local_data_dir()?,
            None => app.path().app_data_dir()?,
        };
        std::fs::create_dir_all(&data_dir)?;
        // Only this account may read the database, its backups and logs.
        bollingen_core::db::make_private(&data_dir)?;
        crate::log::init(&data_dir);
        let path = data_dir.join("deepwork.db");
        let fresh = !path.exists();
        let mut db = Db::open(&path)?;
        // Only a new database: settings store what differs from the defaults, so a changed
        // default would silently change every existing install (D30).
        if fresh && !desktop.mini_on_by_default() {
            let s = Settings {
                mini_window: false,
                ..settings::load(db.conn())?
            };
            settings::save(&mut db, &s, now_ms())?;
        }
        let dev = app.config().identifier.ends_with(".dev");
        let mut blocker = Engine::from_env(dev.then(|| data_dir.join("blocker-dry-run.jsonl")));
        blocker.startup();
        Ok(Self {
            db: Mutex::new(db),
            data_dir,
            dev,
            desktop,
            blocker: Mutex::new(blocker),
        })
    }

    pub fn blocker(&self) -> MutexGuard<'_, Engine> {
        self.blocker.lock().unwrap_or_else(|p| p.into_inner())
    }

    pub fn db(&self) -> MutexGuard<'_, Db> {
        // Writes are transactional, so a panic elsewhere cannot leave the DB half-written.
        self.db
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }
}

/// `BOLLINGEN_FAKE_NOW` (epoch ms) shifts the clock for end-to-end tests; time still advances.
pub fn now_ms() -> i64 {
    let real = chrono::Utc::now().timestamp_millis();
    static OFFSET: std::sync::OnceLock<i64> = std::sync::OnceLock::new();
    real + OFFSET.get_or_init(|| {
        std::env::var("BOLLINGEN_FAKE_NOW")
            .ok()
            .and_then(|v| v.parse::<i64>().ok())
            .map_or(0, |fake| fake - real)
    })
}

/// The user's time zone. Core functions take it explicitly so they stay testable.
pub fn tz() -> chrono::Local {
    chrono::Local
}
