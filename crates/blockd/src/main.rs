//! Usage: bollingen-blockd [--hosts PATH] [--socket PATH] [--allow-uid UID] [--journal PATH]
//!        [--clear]
//! `--clear` finishes a write a crash cut short, removes the managed section and exits (used
//! by systemd ExecStopPost). The journal defaults to `$STATE_DIRECTORY/journal` under systemd.

use std::process::ExitCode;

#[cfg(not(target_os = "linux"))]
fn main() -> ExitCode {
    eprintln!("bollingen-blockd: runs on Linux only");
    ExitCode::FAILURE
}

#[cfg(target_os = "linux")]
fn main() -> ExitCode {
    use std::path::PathBuf;

    use bollingen_blockd::{clear, Config, Daemon};
    use bollingen_blockproto::DEFAULT_SOCKET;

    let mut config = Config {
        hosts: PathBuf::from("/etc/hosts"),
        socket: PathBuf::from(DEFAULT_SOCKET),
        allow_uid: None,
        journal: std::env::var_os("STATE_DIRECTORY").map(|dir| PathBuf::from(dir).join("journal")),
        restart_on_replace: true,
    };
    let mut clear_only = false;
    let mut args = std::env::args().skip(1);
    while let Some(arg) = args.next() {
        let mut value = || args.next().ok_or(format!("{arg} needs a value"));
        let parsed: Result<(), String> = match arg.as_str() {
            "--hosts" => value().map(|v| config.hosts = v.into()),
            "--socket" => value().map(|v| config.socket = v.into()),
            "--journal" => value().map(|v| config.journal = Some(v.into())),
            "--allow-uid" => value().and_then(|v| {
                v.parse()
                    .map(|u| config.allow_uid = Some(u))
                    .map_err(|_| "bad uid".into())
            }),
            "--clear" => {
                clear_only = true;
                Ok(())
            }
            other => Err(format!("unknown argument {other}")),
        };
        if let Err(e) = parsed {
            eprintln!("bollingen-blockd: {e}");
            return ExitCode::from(2);
        }
    }
    if clear_only {
        return match clear(&config) {
            Ok(()) => ExitCode::SUCCESS,
            Err(e) => {
                eprintln!("bollingen-blockd: {e}");
                ExitCode::FAILURE
            }
        };
    }
    let result = Daemon::new(config).and_then(|d| {
        let listener = d.bind()?;
        d.run(listener)
    });
    match result {
        Ok(()) => ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("bollingen-blockd: {e}");
            ExitCode::FAILURE
        }
    }
}
