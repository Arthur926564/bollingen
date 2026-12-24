//! Enforcing the blocklist. Two interfaces, each with a real and a dry-run implementation:
//! - `SiteBlocker`: the `bollingen-blockd` helper (hosts file under a lease), or a log.
//! - `AppStopper`: SIGTERM to matching processes of this user, or a log.
//!
//! The real ones are Linux only (`linux.rs`); macOS and Windows get `Unsupported` (D32).
//!
//! Crash safety: the helper drops the block when the lease is not renewed; this engine also
//! clears at startup and on exit. See docs/blocking-research.md.

#[cfg(target_os = "linux")]
mod linux;
mod running;

use std::collections::VecDeque;
use std::fs::OpenOptions;
use std::io::Write;
use std::path::PathBuf;
use std::time::{Duration, Instant};

use bollingen_core::blocking::{procs, Enforcement, Helper, Plan, StoppedApp};
use bollingen_core::ErrorKind;

#[cfg(target_os = "linux")]
pub use linux::enable_helper;

/// Why turning the helper on failed. `kind` tells the page what to suggest next: `auth` (no
/// password given: the terminal command), `start` (the helper didn't start: its log),
/// `conflict` (another account's helper, or no helper on this system: nothing), `failed`
/// (anything else: the command).
#[derive(Debug, PartialEq)]
pub struct EnableError {
    pub kind: ErrorKind,
    pub message: String,
}

#[cfg(not(target_os = "linux"))]
pub fn enable_helper() -> Result<(), EnableError> {
    Err(EnableError {
        kind: ErrorKind::Conflict,
        message: "Site blocking works on Linux only for now.".into(),
    })
}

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

/// macOS and Windows: no helper yet (D32). Tests and dev builds there still log.
#[cfg(not(target_os = "linux"))]
fn unsupported(dry_run: Option<PathBuf>) -> (Box<dyn SiteBlocker>, Box<dyn AppStopper>, bool) {
    match dry_run {
        Some(log) => {
            let d = DryRun { log };
            (Box::new(d.clone()), Box::new(d), false)
        }
        None => (Box::new(Unsupported), Box::new(Unsupported), false),
    }
}

/// Blocks nothing and says so.
#[cfg(not(target_os = "linux"))]
struct Unsupported;

#[cfg(not(target_os = "linux"))]
impl SiteBlocker for Unsupported {
    fn apply(&mut self, _domains: &[String], _lease_secs: u64) -> Result<(), String> {
        Err("Site blocking works on Linux only for now.".into())
    }
    fn clear(&mut self) -> Result<(), String> {
        Ok(())
    }
    fn helper(&mut self) -> Helper {
        Helper::Unsupported
    }
}

#[cfg(not(target_os = "linux"))]
impl AppStopper for Unsupported {
    fn stop(&mut self, _pid: i32, _app: &str) -> Result<(), String> {
        Err("App blocking works on Linux only for now.".into())
    }
}

pub struct Engine {
    sites: Box<dyn SiteBlocker>,
    /// False where nothing can block sites: the plan's sites are then left alone.
    sites_supported: bool,
    apps: Box<dyn AppStopper>,
    /// The installed app talking to the system's helper: only then may it turn the helper on.
    real_helper: bool,
    lease_secs: u64,
    applied: Option<Vec<String>>,
    /// An `apply` failed: the helper may still have done it (its answer came too late).
    unsure: bool,
    next_site_sync: Option<Instant>,
    next_scan: Option<Instant>,
    stopped: VecDeque<StoppedApp>,
    error: Option<String>,
    plan: Option<Plan>,
    /// The helper's state as the ticker last asked it, so showing it never waits on the
    /// helper (plan 2.1). Asked at most every `HELPER_CHECK`.
    helper_seen: Option<Helper>,
    next_helper_check: Option<Instant>,
}

/// How often the ticker asks the helper how it is (the Blocking page polls every 1.5 s).
const HELPER_CHECK: Duration = Duration::from_millis(1500);

impl Engine {
    /// `BOLLINGEN_BLOCKER=dry-run:<file>` logs instead of acting (tests).
    /// `BOLLINGEN_BLOCKD_SOCKET` and `BOLLINGEN_BLOCK_LEASE_SECS` point at a test daemon;
    /// `BOLLINGEN_BLOCKD_UNIT_DIR` makes it look installed but off.
    /// `dev_log`: a dev build defaults to a dry run so it never touches the real helper (whose
    /// block belongs to the installed app) or closes your apps.
    pub fn from_env(dev_log: Option<PathBuf>) -> Self {
        let lease_secs = crate::env::block_lease_secs().unwrap_or(90);
        let dry_run = crate::env::dry_run_log().or(dev_log.clone());
        // Off Linux only a dry run (tests, dev builds) acts on sites, by logging them.
        let sites_supported = cfg!(target_os = "linux") || dry_run.is_some();
        #[cfg(target_os = "linux")]
        let (sites, apps, real_helper) = linux::blockers(dry_run, dev_log.is_some());
        #[cfg(not(target_os = "linux"))]
        let (sites, apps, real_helper) = unsupported(dry_run);
        Self {
            sites_supported,
            sites,
            apps,
            real_helper,
            lease_secs,
            applied: None,
            unsure: false,
            next_site_sync: None,
            next_scan: None,
            stopped: VecDeque::new(),
            error: None,
            plan: None,
            helper_seen: None,
            next_helper_check: None,
        }
    }

    /// Remove anything a previous run may have left behind.
    pub fn startup(&mut self) {
        let cleared = self.sites.clear();
        // Kept for the first sync, which then needn't ask again: a helper that never answers
        // costs its timeout once at startup, not twice (plan review).
        let helper = self.sites.helper();
        if let Err(e) = cleared {
            // A helper that isn't running, or serves someone else, left nothing of ours.
            if !matches!(
                helper,
                Helper::NotInstalled | Helper::Off | Helper::OtherUser
            ) {
                self.error = Some(format!("Could not clear old blocks: {e}"));
            }
        }
        self.helper_seen = Some(helper);
        self.next_helper_check = Some(Instant::now() + HELPER_CHECK);
    }

    pub fn sync(&mut self, plan: Plan, now_ms: i64) {
        let now = Instant::now();
        // Renew at a third of the lease so one missed renewal never lifts the block.
        let renew = Duration::from_secs((self.lease_secs / 3).max(1));
        if plan.sites.is_empty() || !self.sites_supported {
            if self.applied.is_some() {
                match self.sites.clear() {
                    Ok(()) => {
                        self.applied = None;
                        self.error = None;
                    }
                    Err(e) => self.error = Some(format!("Could not lift the site block: {e}")),
                }
            } else if self.unsure {
                // A helper that isn't there has nothing to clear; one that is, is asked until it
                // does (at the latest the lease ends the block).
                let there = matches!(self.helper_seen, Some(Helper::Connected | Helper::Error));
                match self.sites.clear() {
                    Err(e) if there => {
                        self.error = Some(format!("Could not lift the site block: {e}"));
                    }
                    _ => {
                        self.unsure = false;
                        self.error = None;
                    }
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
                        self.unsure = false;
                        self.error = None;
                    }
                    Err(e) => {
                        self.applied = None;
                        self.unsure = true;
                        self.error = Some(e);
                    }
                }
                self.next_site_sync = Some(now + renew);
            }
        }

        if !plan.apps.is_empty() && self.next_scan.is_none_or(|t| now >= t) {
            self.next_scan = Some(now + Duration::from_secs(2));
            if let Some(uid) = running::own_uid() {
                let me = std::process::id() as i32;
                for (pid, app) in procs::select(&running::list(uid), &plan.apps, uid, me) {
                    if self.apps.stop(pid, &app).is_ok() {
                        self.stopped.push_front(StoppedApp { app, at: now_ms });
                        self.stopped.truncate(20);
                    }
                }
            }
        }
        self.plan = Some(plan);
        if self.next_helper_check.is_none_or(|t| now >= t) {
            self.helper_seen = Some(self.sites.helper());
            self.next_helper_check = Some(now + HELPER_CHECK);
        }
    }

    /// Lift everything (on exit).
    pub fn shutdown(&mut self) {
        if self.applied.take().is_some() || self.unsure {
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

    /// What the Blocking page shows, from what the last sync saw: no helper I/O here.
    pub fn status(&self) -> Option<Enforcement> {
        let plan = self.plan.clone()?;
        Some(Enforcement {
            helper: self.helper_seen.clone()?,
            sites_blocked: self.applied.is_some(),
            stopped: self.stopped.iter().cloned().collect(),
            error: self.error.clone(),
            plan,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use bollingen_core::blocking::policy::Decision;
    use std::sync::{Arc, Mutex};

    /// A helper that does what it is asked but, while `late`, answers after the timeout.
    #[derive(Clone, Default)]
    struct Slow {
        late: Arc<Mutex<bool>>,
        asked: Arc<Mutex<Vec<&'static str>>>,
    }

    impl Slow {
        fn answer(&self) -> Result<(), String> {
            if *self.late.lock().unwrap() {
                return Err("no answer".into());
            }
            Ok(())
        }
    }

    impl SiteBlocker for Slow {
        fn apply(&mut self, _: &[String], _: u64) -> Result<(), String> {
            self.asked.lock().unwrap().push("apply");
            self.answer()
        }
        fn clear(&mut self) -> Result<(), String> {
            self.asked.lock().unwrap().push("clear");
            self.answer()
        }
        fn helper(&mut self) -> Helper {
            Helper::Connected
        }
    }

    impl AppStopper for Slow {
        fn stop(&mut self, _: i32, _: &str) -> Result<(), String> {
            Ok(())
        }
    }

    fn engine(helper: &Slow) -> Engine {
        Engine {
            sites: Box::new(helper.clone()),
            sites_supported: true,
            apps: Box::new(helper.clone()),
            real_helper: false,
            lease_secs: 90,
            applied: None,
            unsure: false,
            next_site_sync: None,
            next_scan: None,
            stopped: VecDeque::new(),
            error: None,
            plan: None,
            helper_seen: None,
            next_helper_check: None,
        }
    }

    fn plan(sites: &[&str]) -> Plan {
        Plan {
            sites: sites.iter().map(|s| (*s).to_string()).collect(),
            decision: Decision {
                active: !sites.is_empty(),
                reason: None,
                changes_at: None,
                in_window: false,
            },
            apps: Vec::new(),
            site_entries: sites.len(),
            app_entries: 0,
        }
    }

    #[test]
    fn a_block_applied_too_late_to_hear_of_is_lifted_too() {
        let helper = Slow::default();
        *helper.late.lock().unwrap() = true;
        let mut e = engine(&helper);
        e.sync(plan(&["a.com"]), 0);
        let status = e.status().unwrap();
        assert!(!status.sites_blocked);
        assert_eq!(status.error.as_deref(), Some("no answer"));
        e.sync(plan(&[]), 1);
        let error = e.status().unwrap().error.unwrap();
        assert!(error.contains("Could not lift"), "{error}");
        *helper.late.lock().unwrap() = false;
        e.sync(plan(&[]), 2);
        e.sync(plan(&[]), 3);
        assert_eq!(
            *helper.asked.lock().unwrap(),
            ["apply", "clear", "clear"],
            "until it is lifted"
        );
        assert_eq!(e.status().unwrap().error, None);

        e.sync(plan(&["a.com"]), 4);
        e.shutdown();
        assert_eq!(helper.asked.lock().unwrap().last(), Some(&"clear"));
    }
}
