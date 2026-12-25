//! Domain logic and storage for Bollingen. No UI or Tauri dependencies.

pub mod blocking;
pub mod calendar;
pub mod db;
pub mod error;
pub mod focus;
pub mod keep;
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

/// Asserts that `items` holds nothing, and shows what it holds when it doesn't.
#[cfg(test)]
#[track_caller]
pub(crate) fn assert_none<I: IntoIterator>(items: I)
where
    I::Item: std::fmt::Debug,
{
    let left: Vec<_> = items.into_iter().collect();
    assert!(left.is_empty(), "expected none, found {left:#?}");
}
#[cfg(test)]
mod read_only_tests;
#[cfg(test)]
mod soft_delete_tests;
