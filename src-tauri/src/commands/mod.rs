//! IPC surface. Commands translate arguments and call into `bollingen-core`; no logic here.

use bollingen_core::ErrorKind;
use serde::Serialize;
use ts_rs::TS;

mod blocking;
mod data;
mod plan;
mod review;
mod session;
mod system;

pub use blocking::*;
pub use data::*;
pub use plan::*;
pub use review::*;
pub use session::*;
pub use system::*;

/// How every command fails: what kind of failure, for the page to choose what to suggest,
/// and a message to show.
#[derive(Debug, Serialize, TS)]
#[ts(export)]
pub struct CommandError {
    kind: ErrorKind,
    message: String,
}

impl From<bollingen_core::Error> for CommandError {
    fn from(e: bollingen_core::Error) -> Self {
        Self {
            kind: e.kind(),
            message: e.to_string(),
        }
    }
}

pub type CommandResult<T> = Result<T, CommandError>;

/// A file the shell reads or writes, or a program it starts, failed.
fn io_err(e: impl std::fmt::Display) -> CommandError {
    bollingen_core::Error::io(e.to_string()).into()
}

include!(concat!(env!("OUT_DIR"), "/commands.rs"));
