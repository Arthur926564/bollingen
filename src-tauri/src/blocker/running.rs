//! The running processes, read from `/proc` on Linux (plan 3.6: the core does no platform
//! I/O). Which of them to stop is the core's (`blocking::procs::select`).

use bollingen_core::blocking::procs::Proc;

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

// Both read `/proc`.
#[cfg(all(test, target_os = "linux"))]
mod tests {
    use super::*;
    use bollingen_core::blocking::procs::select;

    /// A process of yours that made itself non-dumpable (KeePassXC does) has root-owned
    /// files under `/proc/<pid>`: it must still be listed, or a blocked app doing so never
    /// stops.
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

    /// Finds (but does not signal) a uniquely named child process of this test.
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
