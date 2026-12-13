//! Start at login (D31): an XDG autostart entry, read by GNOME, KDE, Xfce, Cinnamon and
//! the session managers some tiling setups use (uwsm, dex). The file is the setting:
//! nothing is stored in the database, so turning it on or off in GNOME Tweaks or KDE's
//! Autostart page shows here too.

use std::path::{Path, PathBuf};

/// The XDG entry is Linux's; macOS and Windows get their own way in a later stage (D32).
pub const SUPPORTED: bool = cfg!(target_os = "linux");

/// Started by the autostart entry: stay out of the way until opened.
pub const BACKGROUND_FLAG: &str = "--background";

/// The entry's file name. GNOME Tweaks copies the app's own `bollingen.desktop` here under
/// the same name, so both see each other's choice; dev builds get their own.
pub fn file_name(dev: bool) -> &'static str {
    if dev {
        "bollingen-dev.desktop"
    } else {
        "bollingen.desktop"
    }
}

pub fn path(config_dir: &Path, dev: bool) -> PathBuf {
    config_dir.join("autostart").join(file_name(dev))
}

/// Quoted as the Desktop Entry spec asks when the path has spaces or special characters.
fn exec_arg(program: &str) -> String {
    let plain = program
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || "/._-+".contains(c));
    if plain {
        return program.to_string();
    }
    let mut quoted = String::from("\"");
    for c in program.chars() {
        if matches!(c, '"' | '`' | '$' | '\\') {
            quoted.push('\\');
        }
        // A literal percent sign is doubled, quoted or not.
        if c == '%' {
            quoted.push('%');
        }
        quoted.push(c);
    }
    quoted.push('"');
    quoted
}

pub fn entry(program: &str, dev: bool) -> String {
    let name = if dev { "Bollingen (dev)" } else { "Bollingen" };
    format!(
        "[Desktop Entry]\n\
         Type=Application\n\
         Name={name}\n\
         Comment=Reminders, scheduled blocks and the tray timer from the start of the day\n\
         Exec={} {BACKGROUND_FLAG}\n\
         Icon=bollingen\n\
         Terminal=false\n\
         X-GNOME-Autostart-enabled=true\n",
        exec_arg(program)
    )
}

/// An entry can exist but be switched off (`Hidden=true`, or GNOME's own key).
pub fn enabled_in(content: &str) -> bool {
    let mut in_entry = false;
    for line in content.lines().map(str::trim) {
        if line.starts_with('[') {
            in_entry = line == "[Desktop Entry]";
            continue;
        }
        if !in_entry {
            continue;
        }
        if let Some((key, value)) = line.split_once('=') {
            let (key, value) = (key.trim(), value.trim());
            if (key == "Hidden" && value == "true")
                || (key == "X-GNOME-Autostart-enabled" && value == "false")
            {
                return false;
            }
        }
    }
    true
}

pub fn is_enabled(file: &Path) -> bool {
    std::fs::read_to_string(file).is_ok_and(|c| enabled_in(&c))
}

pub fn set(file: &Path, program: &str, dev: bool, on: bool) -> std::io::Result<()> {
    if on {
        if let Some(dir) = file.parent() {
            std::fs::create_dir_all(dir)?;
        }
        std::fs::write(file, entry(program, dev))
    } else {
        match std::fs::remove_file(file) {
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
            other => other,
        }
    }
}

/// What the entry should run: the AppImage itself, not the copy mounted while it runs.
pub fn program() -> std::io::Result<String> {
    if let Some(appimage) = std::env::var_os("APPIMAGE") {
        return Ok(appimage.to_string_lossy().into_owned());
    }
    Ok(std::env::current_exe()?.to_string_lossy().into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn writes_reads_and_removes_the_entry() {
        let dir = std::env::temp_dir().join(format!("bollingen-autostart-{}", std::process::id()));
        let file = path(&dir, false);
        assert!(!is_enabled(&file));
        set(&file, "/usr/bin/bollingen", false, true).unwrap();
        let text = std::fs::read_to_string(&file).unwrap();
        assert!(text.contains("Exec=/usr/bin/bollingen --background\n"));
        assert!(is_enabled(&file));
        set(&file, "/usr/bin/bollingen", false, false).unwrap();
        assert!(!file.exists());
        set(&file, "/usr/bin/bollingen", false, false).unwrap();
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn dev_builds_have_their_own_entry() {
        assert_ne!(file_name(true), file_name(false));
        assert!(entry("/x/bollingen", true).contains("Name=Bollingen (dev)\n"));
    }

    #[test]
    fn odd_paths_are_quoted() {
        assert!(entry("/home/a b/Bollingen.AppImage", false)
            .contains("Exec=\"/home/a b/Bollingen.AppImage\" --background"));
        assert_eq!(exec_arg("/opt/$x/100%"), "\"/opt/\\$x/100%%\"");
    }

    #[test]
    fn a_switched_off_entry_counts_as_off() {
        let on = entry("/usr/bin/bollingen", false);
        assert!(enabled_in(&on));
        assert!(!enabled_in(&on.replace(
            "X-GNOME-Autostart-enabled=true",
            "X-GNOME-Autostart-enabled=false"
        )));
        assert!(!enabled_in(&format!("{on}Hidden=true\n")));
        assert!(enabled_in(&format!(
            "{on}[Desktop Action X]\nHidden=true\n"
        )));
    }
}
