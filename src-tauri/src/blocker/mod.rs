//! Enforcing the blocklist. Two interfaces, each with a real and a dry-run implementation:
//! - `SiteBlocker`: the `cloister-blockd` helper (hosts file under a lease), or a log.
//! - `AppStopper`: SIGTERM to matching processes of this user, or a log.
//!
//! Crash safety: the helper drops the block when the lease is not renewed; this engine also
//! clears at startup and on exit. See docs/blocking-research.md.

mod linux;

use std::collections::VecDeque;
use std::fs::OpenOptions;
use std::io::Write;
use std::path::PathBuf;
use std::time::{Duration, Instant};

use cloister_blockproto::DEFAULT_SOCKET;
use cloister_core::blocking::{procs, Enforcement, Helper, Plan, StoppedApp};

pub use linux::enable_helper;
use linux::{helper_dirs, is_real_helper, DaemonSites, SignalStopper};

pub trait SiteBlocker: Send {
    fn apply(&mut self, domains: &[String], lease_secs: u64) -> Result<(), String>;
    fn clear(&mut self) -> Result<(), String>;
    fn helper(&mut self) -> Helper;
}

pub trait AppStopper: Send {
    fn stop(&mut self, pid: i32, app: &str) -> Result<(), String>;
}

/// Logs what would happen, one JSON object per line. Used by every test.
#[derive(Clone)]
pub struct DryRun {
    log: PathBuf,
}

impl DryRun {
    fn write(&self, value: serde_json::Value) -> Result<(), String> {
        let mut f = OpenOptions::new()
            .create(true)
            .append(true)
            .open(&self.log)
            .map_err(|e| e.to_string())?;
        writeln!(f, "{value}").map_err(|e| e.to_string())
    }
}

impl SiteBlocker for DryRun {
    fn apply(&mut self, domains: &[String], lease_secs: u64) -> Result<(), String> {
        self.write(
            serde_json::json!({ "op": "apply", "domains": domains, "leaseSecs": lease_secs }),
        )
    }

    fn clear(&mut self) -> Result<(), String> {
        self.write(serde_json::json!({ "op": "clear" }))
    }

    fn helper(&mut self) -> Helper {
        Helper::DryRun
    }
}

impl AppStopper for DryRun {
    fn stop(&mut self, pid: i32, app: &str) -> Result<(), String> {
        self.write(serde_json::json!({ "op": "stop", "pid": pid, "app": app }))
    }
}

pub struct Engine {
    sites: Box<dyn SiteBlocker>,
    apps: Box<dyn AppStopper>,
    /// The installed app talking to the system's helper: only then may it turn the helper on.
    real_helper: bool,
    lease_secs: u64,
    applied: Option<Vec<String>>,
    next_site_sync: Option<Instant>,
    next_scan: Option<Instant>,
    stopped: VecDeque<StoppedApp>,
    error: Option<String>,
    plan: Option<Plan>,
}

impl Engine {
    /// `CLOISTER_BLOCKER=dry-run:<file>` logs instead of acting (tests).
    /// `CLOISTER_BLOCKD_SOCKET` and `CLOISTER_BLOCK_LEASE_SECS` point at a test daemon;
    /// `CLOISTER_BLOCKD_UNIT_DIR` makes it look installed but off.
    /// `dev_log`: a dev build defaults to a dry run so it never touches the real helper (whose
    /// block belongs to the installed app) or closes your apps.
    pub fn from_env(dev_log: Option<PathBuf>) -> Self {
        let lease_secs = std::env::var("CLOISTER_BLOCK_LEASE_SECS")
            .ok()
            .and_then(|v| v.parse().ok())
            .unwrap_or(90);
        let blocker_env = std::env::var_os("CLOISTER_BLOCKER");
        let socket_env = std::env::var_os("CLOISTER_BLOCKD_SOCKET");
        let real_helper = is_real_helper(
            blocker_env.as_deref(),
            socket_env.as_deref(),
            dev_log.is_some(),
        );
        let uid = unsafe { libc::getuid() };
        let (unit_dirs, wants_dirs) = helper_dirs(
            real_helper,
            std::env::var_os("CLOISTER_BLOCKD_UNIT_DIR").map(PathBuf::from),
        );
        let (sites, apps): (Box<dyn SiteBlocker>, Box<dyn AppStopper>) =
            match std::env::var("CLOISTER_BLOCKER")
                .ok()
                .and_then(|v| v.strip_prefix("dry-run:").map(PathBuf::from))
                .or(dev_log)
            {
                Some(log) => {
                    let d = DryRun { log };
                    let sites: Box<dyn SiteBlocker> =
                        match std::env::var_os("CLOISTER_BLOCKD_SOCKET") {
                            Some(socket) => Box::new(DaemonSites {
                                socket: socket.into(),
                                unit_dirs: unit_dirs.clone(),
                                wants_dirs: wants_dirs.clone(),
                                uid,
                            }),
                            None => Box::new(d.clone()),
                        };
                    (sites, Box::new(d))
                }
                None => {
                    let sites = DaemonSites {
                        socket: socket_env
                            .map_or_else(|| PathBuf::from(DEFAULT_SOCKET), PathBuf::from),
                        unit_dirs,
                        wants_dirs,
                        uid,
                    };
                    (Box::new(sites), Box::new(SignalStopper))
                }
            };
        Self {
            sites,
            apps,
            real_helper,
            lease_secs,
            applied: None,
            next_site_sync: None,
            next_scan: None,
            stopped: VecDeque::new(),
            error: None,
            plan: None,
        }
    }

    /// Remove anything a previous run may have left behind.
    pub fn startup(&mut self) {
        if let Err(e) = self.sites.clear() {
            // A helper that isn't running, or serves someone else, left nothing of ours.
            if !matches!(
                self.sites.helper(),
                Helper::NotInstalled | Helper::Off | Helper::OtherUser
            ) {
                self.error = Some(format!("Could not clear old blocks: {e}"));
            }
        }
    }

    pub fn sync(&mut self, plan: Plan, now_ms: i64) {
        let now = Instant::now();
        // Renew at a third of the lease so one missed renewal never lifts the block.
        let renew = Duration::from_secs((self.lease_secs / 3).max(1));
        if plan.sites.is_empty() {
            if self.applied.is_some() {
                match self.sites.clear() {
                    Ok(()) => {
                        self.applied = None;
                        self.error = None;
                    }
                    Err(e) => self.error = Some(format!("Could not lift the site block: {e}")),
                }
            }
            self.next_site_sync = None;
        } else {
            let changed = self.applied.as_ref() != Some(&plan.sites);
            let due = self.next_site_sync.is_none_or(|t| now >= t);
            if changed || due {
                match self.sites.apply(&plan.sites, self.lease_secs) {
                    Ok(()) => {
                        self.applied = Some(plan.sites.clone());
                        self.error = None;
                    }
                    Err(e) => {
                        self.applied = None;
                        self.error = Some(e);
                    }
                }
                self.next_site_sync = Some(now + renew);
            }
        }

        if !plan.apps.is_empty() && self.next_scan.is_none_or(|t| now >= t) {
            self.next_scan = Some(now + Duration::from_secs(2));
            if let Some(uid) = procs::own_uid() {
                let me = std::process::id() as i32;
                for (pid, app) in procs::select(&procs::list(), &plan.apps, uid, me) {
                    if self.apps.stop(pid, &app).is_ok() {
                        self.stopped.push_front(StoppedApp { app, at: now_ms });
                        self.stopped.truncate(20);
                    }
                }
            }
        }
        self.plan = Some(plan);
    }

    /// Lift everything (on exit).
    pub fn shutdown(&mut self) {
        if self.applied.take().is_some() {
            let _ = self.sites.clear();
        }
    }

    /// Whether this engine may turn the system's helper on (never in tests or dev builds).
    pub fn can_enable_helper(&self) -> bool {
        self.real_helper
    }

    /// Ask the helper how it is, now.
    pub fn helper(&mut self) -> Helper {
        self.sites.helper()
    }

    pub fn status(&mut self) -> Option<Enforcement> {
        let plan = self.plan.clone()?;
        Some(Enforcement {
            helper: self.sites.helper(),
            sites_blocked: self.applied.is_some(),
            stopped: self.stopped.iter().cloned().collect(),
            error: self.error.clone(),
            plan,
        })
    }
}
