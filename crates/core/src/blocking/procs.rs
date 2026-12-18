//! Finding running apps on the blocklist: which of the running processes to stop. Listing
//! them is the shell's (`blocker/running.rs`).

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Proc {
    pub pid: i32,
    pub uid: u32,
    /// `/proc/PID/comm`: the executable name, truncated by the kernel to 15 bytes.
    pub comm: String,
    /// File name of `/proc/PID/exe`, when readable.
    pub exe: Option<String>,
}

/// Linux truncates `comm` to 15 bytes.
const COMM_LEN: usize = 15;

#[must_use]
pub fn matches(app: &str, p: &Proc) -> bool {
    matches_lower(&app.trim().to_lowercase(), &Lower::of(p))
}

/// A process's names in lowercase, computed once per process rather than once per app.
struct Lower {
    comm: String,
    exe: Option<String>,
}

impl Lower {
    fn of(p: &Proc) -> Self {
        Self {
            comm: p.comm.to_lowercase(),
            exe: p.exe.as_ref().map(|e| e.to_lowercase()),
        }
    }
}

/// `matches` with both sides already lowercased (and the app trimmed).
fn matches_lower(app: &str, p: &Lower) -> bool {
    if app.is_empty() {
        return false;
    }
    let short: String = app.chars().take(COMM_LEN).collect();
    p.comm == app || (app.len() > COMM_LEN && p.comm == short) || p.exe.as_deref() == Some(app)
}

/// Processes to stop: owned by `uid`, never `self_pid` or PID 1, matching an app. A blocklist
/// saved before the denylist (or imported) can name a protected program: such an entry is
/// ignored, and a desktop-session process is never stopped whatever matched it. (An app such
/// as Slack runs as `electron` with its own executable name: the runtime rule is about the
/// name on the list, not the process.) Returns `(pid, app)` pairs.
#[must_use]
pub fn select(procs: &[Proc], apps: &[String], uid: u32, self_pid: i32) -> Vec<(i32, String)> {
    use super::{protected, Protected};
    // Lowercased once per sweep.
    let apps: Vec<(&String, String)> = apps
        .iter()
        .filter(|a| protected(a).is_none())
        .map(|a| (a, a.trim().to_lowercase()))
        .collect();
    let session = |name: &str| protected(name) == Some(Protected::Session);
    let keeps_desktop = |p: &Proc| session(&p.comm) || p.exe.as_deref().is_some_and(session);
    procs
        .iter()
        .filter(|p| p.uid == uid && p.pid != self_pid && p.pid > 1 && !keeps_desktop(p))
        .filter_map(|p| {
            let names = Lower::of(p);
            apps.iter()
                .find(|(_, lower)| matches_lower(lower, &names))
                .map(|(app, _)| (p.pid, (*app).clone()))
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn p(pid: i32, uid: u32, comm: &str, exe: Option<&str>) -> Proc {
        Proc {
            pid,
            uid,
            comm: comm.into(),
            exe: exe.map(Into::into),
        }
    }

    #[test]
    fn matching_rules() {
        assert!(matches("Discord", &p(5, 1000, "Discord", None)));
        assert!(matches("discord", &p(5, 1000, "Discord", None)));
        assert!(
            matches("telegram-desktop", &p(5, 1000, "telegram-deskto", None)),
            "15-byte comm"
        );
        assert!(matches("slack", &p(5, 1000, "electron", Some("slack"))));
        assert!(!matches("slack", &p(5, 1000, "slackware-tool", None)));
        assert!(!matches("", &p(5, 1000, "", None)));
    }

    #[test]
    fn never_other_users_init_or_self() {
        let procs = [
            p(1, 1000, "discord", None),
            p(42, 1000, "discord", None),
            p(43, 0, "discord", None),
            p(44, 1000, "bollingen", None),
            p(45, 1000, "firefox", None),
        ];
        let apps = vec!["discord".to_owned(), "bollingen".to_owned()];
        assert_eq!(
            select(&procs, &apps, 1000, 44),
            vec![(42, "discord".to_owned())]
        );
    }

    #[test]
    fn protected_names_and_session_processes_are_never_selected() {
        let procs = [
            p(10, 1000, "gnome-shell", Some("gnome-shell")),
            p(11, 1000, "python3", Some("python3.12")),
            p(12, 1000, "electron", Some("slack")),
            p(13, 1000, "Xwayland", None),
        ];
        // An old blocklist naming protected programs: those entries are ignored.
        let apps: Vec<String> = ["gnome-shell", "python3", "slack", "xwayland"]
            .map(String::from)
            .to_vec();
        assert_eq!(
            select(&procs, &apps, 1000, 1),
            vec![(12, "slack".to_owned())]
        );
    }
}
