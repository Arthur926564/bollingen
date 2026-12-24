use serde::Serialize;
use tauri::{AppHandle, Emitter};
use ts_rs::TS;

/// What changed, so the pages showing it refetch. Writes say theirs through
/// `AppState::write` (plan 3.2).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub enum Topic {
    Sessions,
    Settings,
    Scoreboard,
    Plan,
    Shutdown,
    Review,
    Blocking,
}

impl Topic {
    /// Everything: after an import, which replaces all data.
    pub const ALL: &[Topic] = &[
        Topic::Sessions,
        Topic::Settings,
        Topic::Scoreboard,
        Topic::Plan,
        Topic::Shutdown,
        Topic::Review,
        Topic::Blocking,
    ];
}

/// Something the tray or a hotkey asks the main window to do. Not data: no page refetches.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub enum WindowRequest {
    /// Open the start form.
    FocusStart,
    /// Open the end-and-log form.
    FocusEnd,
}

/// Tell the pages what changed; each refetches what it shows. Only `AppState::write` and the
/// ticker call this: the ticker writes every second and emits only what the tick decides.
pub fn changed(app: &AppHandle, topics: &[Topic]) {
    for topic in topics {
        let _ = app.emit("changed", topic);
    }
}

/// Ask the main window to do something.
pub fn request(app: &AppHandle, request: WindowRequest) {
    let _ = app.emit("request", request);
}

/// Only three things may notify: session end, shutdown time, weekly review.
pub fn notify(app: &AppHandle, title: &str, body: &str) {
    // The plugin signs with the identifier, which isn't the name Windows gave the Store's copy.
    #[cfg(windows)]
    if let Some(id) = crate::store::app_id() {
        use tauri_winrt_notification::Toast;
        if let Err(e) = Toast::new(&id).title(title).text1(body).show() {
            crate::log::error(&format!("notification failed: {e}"));
        }
        return;
    }
    use tauri_plugin_notification::NotificationExt;
    if let Err(e) = app.notification().builder().title(title).body(body).show() {
        crate::log::error(&format!("notification failed: {e}"));
    }
}

#[cfg(test)]
mod tests {
    use super::Topic;

    #[test]
    fn all_lists_every_topic_once() {
        // A new topic fails this match until it is added here; then add it to ALL and count it.
        let count = |t: Topic| match t {
            Topic::Sessions
            | Topic::Settings
            | Topic::Scoreboard
            | Topic::Plan
            | Topic::Shutdown
            | Topic::Review
            | Topic::Blocking => 1,
        };
        assert_eq!(Topic::ALL.iter().map(|&t| count(t)).sum::<usize>(), 7);
        for (i, t) in Topic::ALL.iter().enumerate() {
            assert!(!Topic::ALL[i + 1..].contains(t), "{t:?} twice");
        }
    }
}
