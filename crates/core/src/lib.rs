//! Domain logic and storage for Bollingen. No UI or Tauri dependencies.

pub mod blocking;
pub mod calendar;
pub mod db;
pub mod error;
pub mod focus;
pub mod planner;
pub mod reminders;
pub mod repo;
pub mod review;
pub mod scoreboard;
pub mod sessions;
pub mod settings;
pub mod shutdown;
pub mod time;
pub mod transfer;

pub use error::{Error, ErrorKind, Result};

#[cfg(test)]
mod load_tests;
#[cfg(test)]
mod read_only_tests;
#[cfg(test)]
mod soft_delete_tests;
