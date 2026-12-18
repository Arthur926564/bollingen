//! IPC surface. Commands translate arguments and call into `bollingen-core`; no logic here.

use serde::Serialize;
use tauri::AppHandle;

use crate::{events, tray};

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

#[derive(Debug, Serialize)]
pub struct CommandError {
    kind: &'static str,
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

/// After a write: the tray and other views must catch up.
fn touched(app: &AppHandle, topic: &str) {
    events::changed(app, topic);
    tray::refresh(app);
    crate::mini::sync(app);
}

fn io_err(e: impl std::fmt::Display) -> CommandError {
    bollingen_core::Error::invalid(e.to_string()).into()
}
