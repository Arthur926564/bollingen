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
    /// When the block the helper last confirmed ends by itself.
    applied_until: Option<Instant>,
    /// Set while the helper may hold a block of ours, confirmed or not: when its lease ends.
    may_hold: Option<Instant>,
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
            applied_until: None,
            may_hold: None,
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
                self.may_hold = Some(Instant::now() + Duration::from_secs(self.lease_secs));
            }
        }
        self.helper_seen = Some(helper);
        self.next_helper_check = Some(Instant::now() + HELPER_CHECK);
    }

    /// Nothing should be blocked: ask the helper to drop our block, at every tick until it has.
    fn lift(&mut self, now: Instant) {
        let Err(e) = self.sites.clear() else {
            return self.lifted();
        };
        // One that answers is asked until it has: it may be unable to write the hosts file, and
        // then the block outlives its lease. One that doesn't answer is asked until the lease of
        // a block it never confirmed has ended.
        let silent = self.helper_seen != Some(Helper::Connected);
        let expired = silent && self.applied.is_none() && self.may_hold.is_none_or(|t| now >= t);
        if self.helper_there() && !expired {
            self.error = Some(format!("Could not lift the site block: {e}"));
        } else {
            self.lifted();
        }
    }

    /// A helper that isn't running, or serves someone else, holds no block of ours.
    fn helper_there(&self) -> bool {
        matches!(self.helper_seen, Some(Helper::Connected | Helper::Error))
    }

    fn lifted(&mut self) {
        self.applied = None;
        self.applied_until = None;
        self.may_hold = None;
        self.error = None;
    }

    pub fn sync(&mut self, plan: Plan, now_ms: i64) {
        let now = Instant::now();
        // Renew at a third of the lease so one missed renewal never lifts the block.
        let renew = Duration::from_secs((self.lease_secs / 3).max(1));
        if plan.sites.is_empty() || !self.sites_supported {
            if self.may_hold.is_some() {
                self.lift(now);
            }
            self.next_site_sync = None;
        } else {
            let changed = self.applied.as_ref() != Some(&plan.sites);
            let due = self.next_site_sync.is_none_or(|t| now >= t);
            if changed || due {
                let result = self.sites.apply(&plan.sites, self.lease_secs);
                let lease_ends = now + Duration::from_secs(self.lease_secs);
                // Even after an error: the helper may have done it and answered too late.
                self.may_hold = Some(lease_ends);
                match result {
                    Ok(()) => {
                        self.applied = Some(plan.sites.clone());
                        self.applied_until = Some(lease_ends);
                        self.next_site_sync = Some(now + renew);
                        self.error = None;
                    }
                    Err(e) => {
                        // A missed renewal lifts nothing before the lease it was to renew ends,
                        // unless the helper stopped: it clears its block on the way out.
                        if changed
                            || !self.helper_there()
                            || self.applied_until.is_none_or(|t| now >= t)
                        {
                            self.applied = None;
                        }
                        self.next_site_sync = None; // Again at the next tick.
                        self.error = Some(e);
                    }
                }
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
        if self.may_hold.take().is_some() {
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
    #[derive(Clone)]
    struct Slow {
        late: Arc<Mutex<bool>>,
        seen: Arc<Mutex<Helper>>,
        asked: Arc<Mutex<Vec<&'static str>>>,
    }

    impl Slow {
        fn new() -> Self {
            Self {
                late: Arc::default(),
                seen: Arc::new(Mutex::new(Helper::Connected)),
                asked: Arc::default(),
            }
        }
        fn fail(&self, on: bool) {
            *self.late.lock().unwrap() = on;
        }
        /// What it says when asked how it is, from the next sync on.
        fn is(&self, e: &mut Engine, state: Helper) {
            *self.seen.lock().unwrap() = state.clone();
            e.helper_seen = Some(state);
        }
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
            self.seen.lock().unwrap().clone()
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
            applied_until: None,
            may_hold: None,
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
        let helper = Slow::new();
        helper.fail(true);
        let mut e = engine(&helper);
        e.sync(plan(&["a.com"]), 0);
        let status = e.status().unwrap();
        assert!(!status.sites_blocked);
        assert_eq!(status.error.as_deref(), Some("no answer"));
        e.sync(plan(&[]), 1);
        let error = e.status().unwrap().error.unwrap();
        assert!(error.contains("Could not lift"), "{error}");
        helper.fail(false);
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

    #[test]
    fn a_missed_renewal_blocks_until_its_lease_ends_and_is_tried_again() {
        let helper = Slow::new();
        let mut e = engine(&helper);
        e.sync(plan(&["a.com"]), 0);
        helper.fail(true);
        e.next_site_sync = Some(Instant::now());
        e.sync(plan(&["a.com"]), 1);
        let status = e.status().unwrap();
        assert!(status.sites_blocked, "the lease still runs");
        assert!(status.error.is_some());
        // Another list: that one was never confirmed.
        e.sync(plan(&["a.com", "b.com"]), 2);
        assert!(!e.status().unwrap().sites_blocked);
        helper.fail(false);
        e.sync(plan(&["a.com"]), 3);
        helper.fail(true);
        e.next_site_sync = Some(Instant::now());
        e.applied_until = Some(Instant::now());
        e.sync(plan(&["a.com"]), 4);
        assert!(!e.status().unwrap().sites_blocked);
        assert_eq!(*helper.asked.lock().unwrap(), ["apply"; 5]);
    }

    #[test]
    fn a_helper_that_stopped_holds_no_block() {
        let helper = Slow::new();
        let mut e = engine(&helper);
        e.sync(plan(&["a.com"]), 0);
        helper.fail(true);
        helper.is(&mut e, Helper::Off);
        // Still in the session: the renewal fails, and the stopped helper cleared its block.
        e.next_site_sync = Some(Instant::now());
        e.sync(plan(&["a.com"]), 1);
        assert!(!e.status().unwrap().sites_blocked);

        // Stopped, and the session ended before a renewal noticed.
        helper.fail(false);
        helper.is(&mut e, Helper::Connected);
        e.sync(plan(&["a.com"]), 1);
        assert!(e.status().unwrap().sites_blocked);
        helper.fail(true);
        helper.is(&mut e, Helper::Off);
        e.sync(plan(&[]), 1);
        let status = e.status().unwrap();
        assert!(!status.sites_blocked);
        assert_eq!(status.error, None);
    }

    #[test]
    fn a_failed_clear_at_startup_is_tried_again_but_not_for_ever() {
        let helper = Slow::new();
        helper.fail(true);
        let mut e = engine(&helper);
        e.startup();
        e.sync(plan(&[]), 0);
        assert!(e.status().unwrap().error.is_some());
        helper.fail(false);
        e.sync(plan(&[]), 1);
        assert_eq!(e.status().unwrap().error, None);

        // It answers but can't write: the block may outlive its lease, so go on asking.
        helper.fail(true);
        e.startup();
        e.may_hold = Some(Instant::now());
        e.sync(plan(&[]), 2);
        assert!(e.status().unwrap().error.is_some());
        // No answer at all: only until the lease ends.
        helper.is(&mut e, Helper::Error);
        e.sync(plan(&[]), 3);
        e.sync(plan(&[]), 4);
        assert_eq!(e.status().unwrap().error, None);
        assert_eq!(helper.asked.lock().unwrap().len(), 6, "not after its lease");
    }
}
