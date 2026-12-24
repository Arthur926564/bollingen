//! Runs the real daemon against a temporary hosts file and socket: no root, no /etc.
#![cfg(target_os = "linux")]

use std::io::{BufRead, BufReader, Write};
use std::os::unix::net::UnixStream;
use std::time::Duration;

use bollingen_blockd::{Config, Daemon};
use bollingen_blockproto::{Request, Response, BEGIN};

const ORIGINAL: &str = "127.0.0.1 localhost\n::1 localhost\n";

fn setup() -> (tempfile::TempDir, Config) {
    let dir = tempfile::tempdir().unwrap();
    let hosts = dir.path().join("hosts");
    std::fs::write(&hosts, ORIGINAL).unwrap();
    let config = Config {
        hosts,
        socket: dir.path().join("run/blockd.sock"),
        allow_uid: None,
        journal: Some(dir.path().join("journal")),
        restart_on_replace: false,
    };
    (dir, config)
}

fn ask(config: &Config, request: &Request) -> Response {
    let mut s = UnixStream::connect(&config.socket).unwrap();
    let mut line = serde_json::to_string(request).unwrap();
    line.push('\n');
    s.write_all(line.as_bytes()).unwrap();
    let mut out = String::new();
    BufReader::new(s).read_line(&mut out).unwrap();
    serde_json::from_str(&out).unwrap()
}

fn hosts(config: &Config) -> String {
    std::fs::read_to_string(&config.hosts).unwrap()
}

#[test]
fn applies_renews_clears_and_expires_over_the_socket() {
    let (_dir, config) = setup();
    let daemon = Daemon::new(config.clone()).unwrap();
    let listener = daemon.bind().unwrap();
    std::thread::spawn(move || daemon.run(listener));

    let apply = |lease| Request::Apply {
        domains: vec!["reddit.com".into(), "www.reddit.com".into()],
        lease_secs: lease,
    };
    let r = ask(&config, &apply(60));
    assert!(r.ok && r.active && r.domains == 2, "{r:?}");
    assert!(hosts(&config).contains("0.0.0.0 www.reddit.com"));
    assert!(hosts(&config).starts_with(ORIGINAL));

    assert!(ask(&config, &Request::Clear).ok);
    assert_eq!(hosts(&config), ORIGINAL);

    // The app "crashes": nobody renews a 1 s lease.
    assert!(ask(&config, &apply(1)).ok);
    assert!(hosts(&config).contains(BEGIN));
    std::thread::sleep(Duration::from_millis(2_000));
    assert_eq!(hosts(&config), ORIGINAL, "lease expiry removes the block");
    assert!(!ask(&config, &Request::Status).active);
}

#[test]
fn refuses_anything_but_plain_domains() {
    let (_dir, config) = setup();
    let daemon = Daemon::new(config.clone()).unwrap();
    for domains in [
        vec!["1.2.3.4".to_owned()],
        vec!["a.com\n1.2.3.4 bank.com".into()],
        vec!["UPPER.com".into()],
    ] {
        let r = daemon.handle(Request::Apply {
            domains,
            lease_secs: 30,
        });
        assert!(!r.ok);
    }
    assert!(
        !daemon
            .handle(Request::Apply {
                domains: vec!["a.com".into()],
                lease_secs: 10_000
            })
            .ok
    );
    assert_eq!(hosts(&config), ORIGINAL);
}

#[test]
fn starting_clears_a_section_left_by_a_crash() {
    let (_dir, config) = setup();
    let stale = bollingen_blockproto::render(ORIGINAL, &["x.com".into()]);
    std::fs::write(&config.hosts, stale).unwrap();
    let _daemon = Daemon::new(config.clone()).unwrap();
    assert_eq!(hosts(&config), ORIGINAL);
}

#[test]
fn sweep_only_clears_expired_leases() {
    let (_dir, config) = setup();
    let daemon = Daemon::new(config.clone()).unwrap();
    daemon.handle(Request::Apply {
        domains: vec!["a.com".into()],
        lease_secs: 30,
    });
    assert!(!daemon.sweep());
    assert!(hosts(&config).contains("a.com"));
}

/// Every state a write can be cut short in: the old file, then the new one cut after the
/// shared part at each byte.
fn cut_states(old: &str, new: &str) -> Vec<String> {
    let keep = bollingen_blockproto::common_prefix(old.as_bytes(), new.as_bytes());
    std::iter::once(old.to_owned())
        .chain((keep..=new.len()).map(|k| new[..k].to_owned()))
        .collect()
}

fn journal(config: &Config, old: &str, new: &str) {
    let body = serde_json::json!({ "old": old, "new": new }).to_string();
    std::fs::write(config.journal.as_ref().unwrap(), body).unwrap();
}

#[test]
fn a_write_cut_short_at_any_byte_ends_unblocked_with_every_user_line() {
    let (_dir, config) = setup();
    // The user added a line after our section; the next write moves the section below it,
    // so that line is not in the shared part and only the journal can bring it back.
    let blocked = bollingen_blockproto::render(ORIGINAL, &["a.com".into()]);
    let old = format!("{blocked}192.168.1.5 nas.lan\n");
    let new = bollingen_blockproto::render(&old, &["a.com".into(), "b.com".into()]);
    let user = format!("{ORIGINAL}192.168.1.5 nas.lan\n");
    for (i, state) in cut_states(&old, &new).into_iter().enumerate() {
        std::fs::write(&config.hosts, &state).unwrap();
        journal(&config, &old, &new);
        Daemon::new(config.clone()).unwrap();
        assert_eq!(hosts(&config), user, "state {i}: {state:?}");
        assert!(!config.journal.as_ref().unwrap().exists());
    }
}

#[test]
fn without_a_journal_a_cut_write_still_fails_open() {
    let (_dir, mut config) = setup();
    config.journal = None;
    let new = bollingen_blockproto::render(ORIGINAL, &["a.com".into(), "b.com".into()]);
    for state in cut_states(ORIGINAL, &new) {
        std::fs::write(&config.hosts, &state).unwrap();
        Daemon::new(config.clone()).unwrap();
        // Cut right after the blank line that goes before BEGIN: nothing of ours is there to
        // see, and a trailing blank line could be the user's, so it stays (it blocks nothing).
        let expected = if state == format!("{ORIGINAL}\n") {
            &state
        } else {
            ORIGINAL
        };
        assert_eq!(hosts(&config), expected, "{state:?}");
    }
}

#[test]
fn a_journal_never_undoes_an_edit_made_after_the_crash() {
    let (_dir, config) = setup();
    let new = bollingen_blockproto::render(ORIGINAL, &["a.com".into()]);
    // The user removed ::1 by hand before the helper came back.
    let edited = "127.0.0.1 localhost\n";
    std::fs::write(&config.hosts, edited).unwrap();
    journal(&config, ORIGINAL, &new);
    Daemon::new(config.clone()).unwrap();
    assert_eq!(hosts(&config), edited);
    assert!(!config.journal.as_ref().unwrap().exists());
}

#[test]
fn writes_leave_no_journal_behind() {
    let (_dir, config) = setup();
    let daemon = Daemon::new(config.clone()).unwrap();
    let r = daemon.handle(Request::Apply {
        domains: vec!["a.com".into()],
        lease_secs: 30,
    });
    assert!(r.ok, "{r:?}");
    assert!(hosts(&config).contains("0.0.0.0 a.com"));
    assert!(!config.journal.as_ref().unwrap().exists());
}

#[test]
fn a_hosts_file_renamed_over_is_noticed_and_never_written() {
    let (dir, config) = setup();
    let daemon = Daemon::new(config.clone()).unwrap();
    assert!(!daemon.replaced());
    // An editor saves by writing a new file and renaming it over the old one.
    let fresh = dir.path().join("hosts.new");
    std::fs::write(&fresh, "10.0.0.1 router\n").unwrap();
    std::fs::rename(&fresh, &config.hosts).unwrap();
    assert!(daemon.replaced());
    let r = daemon.handle(Request::Apply {
        domains: vec!["a.com".into()],
        lease_secs: 30,
    });
    assert!(!r.ok && r.error.unwrap().contains("replaced"));
    assert_eq!(hosts(&config), "10.0.0.1 router\n");
}

#[test]
fn the_socket_belongs_to_the_served_user_and_refuses_others() {
    use std::os::unix::fs::{MetadataExt, PermissionsExt};
    // SAFETY: getuid has no preconditions.
    let me = unsafe { libc::getuid() };
    let (_dir, mut config) = setup();
    config.allow_uid = Some(me);
    let daemon = Daemon::new(config.clone()).unwrap();
    let listener = daemon.bind().unwrap();
    let meta = std::fs::metadata(&config.socket).unwrap();
    assert_eq!(meta.permissions().mode() & 0o777, 0o600);
    assert_eq!(meta.uid(), me);
    std::thread::spawn(move || daemon.run(listener));
    assert!(ask(&config, &Request::Status).ok);

    // Served for someone else, only that user and root get in.
    let (_dir2, mut other) = setup();
    other.allow_uid = Some(1234);
    let daemon = Daemon::new(other).unwrap();
    assert!(daemon.allowed(1234) && daemon.allowed(0));
    assert!(!daemon.allowed(1235));
}

#[test]
fn a_file_with_nothing_of_ours_is_never_rewritten() {
    let (_dir, config) = setup();
    // CRLF, no final newline, trailing blank lines, a byte that is not UTF-8.
    let theirs: &[u8] = b"127.0.0.1 localhost\r\n10.0.0.2 caf\xe9.lan\r\n\r\n\r\n# end";
    std::fs::write(&config.hosts, theirs).unwrap();
    let d = Daemon::new(config.clone()).unwrap();
    assert_eq!(std::fs::read(&config.hosts).unwrap(), theirs);
    // A block and its clear give back the same bytes up to our section, and keep the byte.
    d.handle(Request::Apply {
        domains: vec!["a.com".into()],
        lease_secs: 60,
    });
    let blocked = std::fs::read(&config.hosts).unwrap();
    assert!(blocked.windows(4).any(|w| w == b"caf\xe9"));
    assert!(d.handle(Request::Clear).ok);
    let cleared = std::fs::read(&config.hosts).unwrap();
    assert!(!bollingen_blockproto::has_section(
        &String::from_utf8_lossy(&cleared)
    ));
    assert!(cleared.windows(4).any(|w| w == b"caf\xe9"));
}

#[test]
fn a_clear_that_fails_is_retried_until_it_works() {
    let (_dir, config) = setup();
    let d = Daemon::new(config.clone()).unwrap();
    d.handle(Request::Apply {
        domains: vec!["a.com".into()],
        lease_secs: 1,
    });
    // The file can't be written for now (as on a full disk, or a read-only remount).
    let mode = |m| {
        std::fs::set_permissions(
            &config.hosts,
            std::os::unix::fs::PermissionsExt::from_mode(m),
        )
        .unwrap();
    };
    mode(0o444);
    if std::fs::OpenOptions::new()
        .write(true)
        .open(&config.hosts)
        .is_ok()
    {
        mode(0o644);
        eprintln!("skipped: running as root, the file stays writable");
        return;
    }
    std::thread::sleep(std::time::Duration::from_millis(1100));
    assert!(!d.sweep(), "the write fails");
    assert!(hosts(&config).contains("a.com"));
    assert!(!d.sweep(), "and is tried again");
    mode(0o644);
    assert!(d.sweep(), "then works");
    assert!(!hosts(&config).contains("a.com"));
    assert!(!d.handle(Request::Status).active);
}

/// What systemd runs after the helper stops, however it stopped (`ExecStopPost`).
#[test]
fn the_clear_flag_restores_the_file_and_exits() {
    let (_dir, config) = setup();
    let daemon = Daemon::new(config.clone()).unwrap();
    let applied = daemon.handle(Request::Apply {
        domains: vec!["reddit.com".into()],
        lease_secs: 60,
    });
    assert!(applied.ok && hosts(&config).contains(BEGIN));

    let clear = || {
        std::process::Command::new(env!("CARGO_BIN_EXE_bollingen-blockd"))
            .arg("--hosts")
            .arg(&config.hosts)
            .arg("--journal")
            .arg(config.journal.as_ref().unwrap())
            .arg("--clear")
            .status()
            .unwrap()
    };
    assert!(clear().success());
    assert_eq!(hosts(&config), ORIGINAL);
    // Nothing left to clear: still fine, and the file is as it was.
    assert!(clear().success());
    assert_eq!(hosts(&config), ORIGINAL);
}
