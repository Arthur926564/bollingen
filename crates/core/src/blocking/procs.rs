//! Finding running apps on the blocklist. Matching is pure; `/proc` reading is Linux-only.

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

/// The real user id of this process, from `/proc/self/status`.
#[cfg(target_os = "linux")]
pub fn own_uid() -> Option<u32> {
    std::fs::read_to_string("/proc/self/status")
        .ok()?
        .lines()
        .find_map(|l| l.strip_prefix("Uid:"))?
        .split_whitespace()
        .next()?
        .parse()
        .ok()
}

/// The processes `owner` may own, with their real uid (from `status`; the caller keeps
/// `owner`'s). Another account's are skipped on a `stat` alone, without reading their files
/// (the scan runs every few seconds while apps are blocked). An entry owned by root is read
/// anyway: `/proc/<pid>` belongs to the effective uid, so a setuid-root program you started
/// is root's there, and yours by its real uid.
#[cfg(target_os = "linux")]
pub fn list(owner: u32) -> Vec<Proc> {
    use std::os::unix::fs::MetadataExt;
    let Ok(dir) = std::fs::read_dir("/proc") else {
        return Vec::new();
    };
    dir.filter_map(|e| {
        let e = e.ok()?;
        let pid: i32 = e.file_name().to_str()?.parse().ok()?;
        let entry_owner = e.metadata().ok()?.uid();
        if entry_owner != owner && entry_owner != 0 {
            return None;
        }
        let base = e.path();
        let status = std::fs::read_to_string(base.join("status")).ok()?;
        let uid = status
            .lines()
            .find_map(|l| l.strip_prefix("Uid:"))?
            .split_whitespace()
            .next()?
            .parse()
            .ok()?;
        let comm = std::fs::read_to_string(base.join("comm"))
            .ok()?
            .trim_end()
            .to_owned();
        let exe = std::fs::read_link(base.join("exe")).ok().and_then(|p| {
            Some(
                p.file_name()?
                    .to_string_lossy()
                    .trim_end_matches(" (deleted)")
                    .to_owned(),
            )
        });
        Some(Proc {
            pid,
            uid,
            comm,
            exe,
        })
    })
    .collect()
}

#[cfg(not(target_os = "linux"))]
pub fn own_uid() -> Option<u32> {
    None
}

#[cfg(not(target_os = "linux"))]
pub fn list(_owner: u32) -> Vec<Proc> {
    Vec::new()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A process of yours that made itself non-dumpable (KeePassXC does) has root-owned
    /// files under `/proc/<pid>`: it must still be listed, or a blocked app doing so never
    /// stops.
    #[cfg(target_os = "linux")]
    #[test]
    fn a_non_dumpable_process_of_yours_is_listed() {
        use std::os::unix::fs::MetadataExt;

        let me: u32 = std::fs::read_to_string("/proc/self/status")
            .unwrap()
            .lines()
            .find_map(|l| l.strip_prefix("Uid:"))
            .and_then(|l| l.split_whitespace().next()?.parse().ok())
            .unwrap();
        // prctl(PR_SET_DUMPABLE, 0), then wait to be killed.
        let script = "import ctypes,sys,time\nctypes.CDLL(None).prctl(4,0,0,0,0)\n\
                      print(flush=True)\ntime.sleep(30)";
        let Ok(mut child) = std::process::Command::new("python3")
            .args(["-c", script])
            .stdout(std::process::Stdio::piped())
            .spawn()
        else {
            eprintln!("skipped: no python3");
            return;
        };
        let mut ready = String::new();
        std::io::BufRead::read_line(
            &mut std::io::BufReader::new(child.stdout.take().unwrap()),
            &mut ready,
        )
        .unwrap();
        let pid = i32::try_from(child.id()).unwrap();
        let status = std::fs::metadata(format!("/proc/{pid}/status"))
            .unwrap()
            .uid();
        let listed = list(me).iter().any(|p| p.pid == pid && p.uid == me);
        child.kill().unwrap();
        child.wait().unwrap();
        if me != 0 {
            // Root's, shown as 65534 inside a user namespace (the sandboxed test run).
            assert_ne!(status, me, "a non-dumpable process's files aren't yours");
        }
        assert!(listed, "your non-dumpable process is listed");
    }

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

    /// Finds (but does not signal) a uniquely named child process of this test.
    #[cfg(target_os = "linux")]
    #[test]
    fn finds_a_real_process_by_name() {
        let dir = tempfile::tempdir().unwrap();
        let name = format!("dwt{}", std::process::id() % 100_000);
        let link = dir.path().join(&name);
        std::os::unix::fs::symlink("/usr/bin/sleep", &link).unwrap();
        let mut child = std::process::Command::new(&link).arg("30").spawn().unwrap();
        std::thread::sleep(std::time::Duration::from_millis(100));
        let uid = own_uid().unwrap();
        let found = select(
            &list(uid),
            &[name],
            uid,
            i32::try_from(std::process::id()).unwrap(),
        );
        child.kill().unwrap();
        child.wait().unwrap();
        assert_eq!(
            found.iter().map(|f| f.0).collect::<Vec<_>>(),
            vec![i32::try_from(child.id()).unwrap()]
        );
    }
}
