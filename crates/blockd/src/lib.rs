//! `bollingen-blockd`: keeps a section of the hosts file in sync with the app's request, but
//! only while the app keeps renewing its lease. Started at boot, it first clears any section
//! left behind, so a crash, power loss or uninstall never leaves sites blocked.
//!
//! Linux only: it runs as a systemd unit. Elsewhere the crate is empty (D32).
#![cfg(target_os = "linux")]

use std::fs::{self, OpenOptions};
use std::io::{self, BufRead, BufReader, Read, Seek, SeekFrom, Write};
use std::os::fd::AsRawFd;
use std::os::unix::fs::{DirEntryExt, MetadataExt, PermissionsExt};
use std::os::unix::net::{UnixListener, UnixStream};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use bollingen_blockproto::{
    common_prefix, normalize_domain, render, Request, Response, MAX_DOMAINS, MAX_LEASE_SECS,
};

#[derive(Debug, Clone)]
pub struct Config {
    pub hosts: PathBuf,
    pub socket: PathBuf,
    /// Owner of the socket; only this user (and root) may connect.
    pub allow_uid: Option<u32>,
    /// Where a hosts write in progress is recorded (systemd's `StateDirectory`), so one cut
    /// short by a crash is finished at the next start. None: no journal (tests of the old path).
    pub journal: Option<PathBuf>,
    /// Exit (for systemd to restart the helper) when the hosts file is replaced. Off in tests,
    /// where the process is shared.
    pub restart_on_replace: bool,
}

#[derive(Default)]
struct Block {
    domains: Vec<String>,
    until: Option<Instant>,
}

pub struct Daemon {
    config: Config,
    state: Mutex<Block>,
    /// The inode the hosts path had at start, when the directory agrees with it (D18 note: a
    /// file bind-mounted by systemd keeps its old inode if someone renames a new one over it).
    pinned: Option<u64>,
}

/// Replace `old` with `new` in place: no rename, so only the file itself must be writable.
///
/// The file is first cut to what both texts share, then the rest of `new` is appended. A crash
/// at any point leaves `old`, or `new` cut somewhere after the shared part: the user's lines
/// (which come first) and at most an unfinished section, which `strip_section` removes, so a
/// crash never leaves sites blocked. Lines the user added *after* our section are not in the
/// shared part; the journal, written first, lets the next start finish the write.
pub fn replace_in_place(
    path: &Path,
    journal: Option<&Path>,
    old: &str,
    new: &str,
) -> io::Result<()> {
    if let Some(j) = journal {
        write_journal(j, old, new)?;
    }
    let keep = common_prefix(old, new);
    let mut f = OpenOptions::new().write(true).open(path)?;
    f.set_len(keep as u64)?;
    f.seek(SeekFrom::Start(keep as u64))?;
    f.write_all(&new.as_bytes()[keep..])?;
    f.sync_all()?;
    if let Some(j) = journal {
        fs::remove_file(j)?;
    }
    Ok(())
}

/// Record a write before it starts: written aside, synced, then renamed into place.
fn write_journal(path: &Path, old: &str, new: &str) -> io::Result<()> {
    let tmp = path.with_extension("tmp");
    let body = serde_json::json!({ "old": old, "new": new }).to_string();
    let mut f = OpenOptions::new()
        .write(true)
        .create(true)
        .truncate(true)
        .open(&tmp)?;
    f.write_all(body.as_bytes())?;
    f.sync_all()?;
    fs::rename(&tmp, path)?;
    if let Some(dir) = path.parent() {
        fs::File::open(dir)?.sync_all()?;
    }
    Ok(())
}

/// Finish a write a crash cut short, if the file is still in a state that write could have
/// left it in. Anything else means someone edited it since: theirs wins, the journal goes.
fn recover(config: &Config) -> io::Result<()> {
    let Some(journal) = &config.journal else {
        return Ok(());
    };
    let Ok(body) = fs::read_to_string(journal) else {
        return Ok(());
    };
    let entry: serde_json::Value = serde_json::from_str(&body).unwrap_or_default();
    let (Some(old), Some(new)) = (entry["old"].as_str(), entry["new"].as_str()) else {
        eprintln!("bollingen-blockd: unreadable journal, ignored");
        return fs::remove_file(journal);
    };
    let current = fs::read_to_string(&config.hosts)?;
    let current = current.trim_end_matches('\0');
    let mid_write =
        current == old || (new.starts_with(current) && current.len() >= common_prefix(old, new));
    if mid_write {
        replace_in_place(&config.hosts, None, current, new)?;
    } else {
        eprintln!("bollingen-blockd: hosts changed since an unfinished write; left as is");
    }
    fs::remove_file(journal)
}

fn write_hosts(config: &Config, domains: &[String]) -> io::Result<()> {
    let current = fs::read_to_string(&config.hosts)?;
    let next = render(&current, domains);
    if next == current {
        return Ok(());
    }
    replace_in_place(&config.hosts, config.journal.as_deref(), &current, &next)
}

/// Finish any write a crash cut short, then remove our section: what `--clear`, every start
/// and systemd's `ExecStopPost` do.
pub fn clear(config: &Config) -> io::Result<()> {
    recover(config)?;
    write_hosts(config, &[])
}

/// The inode the directory lists for `path` (not the one a bind mount may show at `path`).
fn listed_inode(path: &Path) -> Option<u64> {
    let (dir, name) = (path.parent()?, path.file_name()?);
    fs::read_dir(dir)
        .ok()?
        .flatten()
        .find(|e| e.file_name() == name)
        .map(|e| e.ino())
}

/// The uid of the process at the other end of a Unix socket.
fn peer_uid(stream: &UnixStream) -> io::Result<u32> {
    let mut cred = libc::ucred {
        pid: 0,
        uid: 0,
        gid: 0,
    };
    #[expect(clippy::cast_possible_truncation, reason = "ucred is 12 bytes")]
    let mut len = std::mem::size_of::<libc::ucred>() as libc::socklen_t;
    // SAFETY: `cred` and `len` are valid for writes and sized for SO_PEERCRED's `ucred`.
    let rc = unsafe {
        libc::getsockopt(
            stream.as_raw_fd(),
            libc::SOL_SOCKET,
            libc::SO_PEERCRED,
            (&raw mut cred).cast(),
            &mut len,
        )
    };
    if rc == 0 {
        Ok(cred.uid)
    } else {
        Err(io::Error::last_os_error())
    }
}

impl Daemon {
    pub fn new(config: Config) -> io::Result<Arc<Self>> {
        clear(&config)?;
        let at_path = fs::metadata(&config.hosts)?.ino();
        let pinned = (listed_inode(&config.hosts) == Some(at_path)).then_some(at_path);
        Ok(Arc::new(Self {
            config,
            state: Mutex::new(Block::default()),
            pinned,
        }))
    }

    /// Whether the hosts file was replaced (renamed over) since the start. Writing on would
    /// change a file nobody reads, so the helper stops and systemd starts it again.
    pub fn replaced(&self) -> bool {
        self.pinned
            .is_some_and(|ino| listed_inode(&self.config.hosts) != Some(ino))
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, Block> {
        self.state.lock().unwrap_or_else(|p| p.into_inner())
    }

    fn status(&self, b: &Block) -> Response {
        let left = b
            .until
            .map_or(0, |u| u.saturating_duration_since(Instant::now()).as_secs());
        Response {
            ok: true,
            error: None,
            active: b.until.is_some(),
            domains: b.domains.len(),
            expires_in_secs: left,
        }
    }

    pub fn handle(&self, request: Request) -> Response {
        let mut b = self.lock();
        let writes = !matches!(request, Request::Status);
        let result = match request {
            _ if writes && self.replaced() => {
                Err("the hosts file was replaced; the helper restarts".to_owned())
            }
            Request::Status => Ok(()),
            Request::Clear => {
                b.domains.clear();
                b.until = None;
                write_hosts(&self.config, &[]).map_err(|e| e.to_string())
            }
            Request::Apply {
                domains,
                lease_secs,
            } => {
                let valid: Option<Vec<String>> = domains
                    .iter()
                    .map(|d| normalize_domain(d).filter(|n| n == d))
                    .collect();
                match valid {
                    None => Err("refused: a name is not a plain domain".to_owned()),
                    Some(_) if domains.len() > MAX_DOMAINS => {
                        Err("refused: too many names".to_owned())
                    }
                    Some(_) if lease_secs == 0 || lease_secs > MAX_LEASE_SECS => {
                        Err(format!("refused: lease must be 1..={MAX_LEASE_SECS} s"))
                    }
                    Some(mut valid) => {
                        valid.sort();
                        valid.dedup();
                        let written = if valid != b.domains || b.until.is_none() {
                            write_hosts(&self.config, &valid)
                        } else {
                            Ok(())
                        };
                        written.map_err(|e| e.to_string()).map(|()| {
                            b.domains = valid;
                            b.until = Some(Instant::now() + Duration::from_secs(lease_secs));
                        })
                    }
                }
            }
        };
        match result {
            Ok(()) => self.status(&b),
            Err(e) => Response {
                ok: false,
                error: Some(e),
                ..self.status(&b)
            },
        }
    }

    /// Clear the block if its lease ran out. Returns whether it did.
    pub fn sweep(&self) -> bool {
        let mut b = self.lock();
        if b.until.is_some_and(|u| Instant::now() >= u) {
            b.domains.clear();
            b.until = None;
            if let Err(e) = write_hosts(&self.config, &[]) {
                eprintln!("bollingen-blockd: could not clear hosts: {e}");
            }
            return true;
        }
        false
    }

    pub fn bind(&self) -> io::Result<UnixListener> {
        let path = &self.config.socket;
        if let Some(dir) = path.parent() {
            fs::create_dir_all(dir)?;
        }
        let _ = fs::remove_file(path);
        let listener = UnixListener::bind(path)?;
        fs::set_permissions(path, fs::Permissions::from_mode(0o600))?;
        if let Some(uid) = self.config.allow_uid {
            std::os::unix::fs::chown(path, Some(uid), None)?;
        }
        Ok(listener)
    }

    /// Who may talk to the helper: root, and the user it serves (any user when it serves none,
    /// as in tests; the socket's mode still limits who can connect).
    pub fn allowed(&self, uid: u32) -> bool {
        self.config
            .allow_uid
            .is_none_or(|allow| uid == allow || uid == 0)
    }

    fn serve_one(&self, stream: UnixStream) -> io::Result<()> {
        let uid = peer_uid(&stream)?;
        if !self.allowed(uid) {
            return Err(io::Error::other(format!(
                "refused a connection from uid {uid}"
            )));
        }
        // One connection at a time: a client that stalls must not hold up lease renewals.
        stream.set_read_timeout(Some(Duration::from_secs(1)))?;
        let mut line = String::new();
        BufReader::new(&stream).take(1 << 20).read_line(&mut line)?;
        let response = match serde_json::from_str::<Request>(&line) {
            Ok(r) => self.handle(r),
            Err(e) => Response {
                ok: false,
                error: Some(format!("bad request: {e}")),
                ..Response::default()
            },
        };
        let mut out = serde_json::to_string(&response).unwrap_or_default();
        out.push('\n');
        (&stream).write_all(out.as_bytes())
    }

    /// Accept connections forever; a sweeper thread enforces the lease.
    pub fn run(self: Arc<Self>, listener: UnixListener) -> io::Result<()> {
        let sweeper = Arc::clone(&self);
        std::thread::spawn(move || loop {
            if sweeper.config.restart_on_replace && sweeper.replaced() {
                eprintln!("bollingen-blockd: the hosts file was replaced; restarting");
                std::process::exit(75);
            }
            sweeper.sweep();
            std::thread::sleep(Duration::from_millis(500));
        });
        for stream in listener.incoming() {
            match stream {
                Ok(s) => {
                    if let Err(e) = self.serve_one(s) {
                        eprintln!("bollingen-blockd: {e}");
                    }
                }
                Err(e) => eprintln!("bollingen-blockd: accept failed: {e}"),
            }
        }
        Ok(())
    }
}
