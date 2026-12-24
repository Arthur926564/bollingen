//! Whether this is the Microsoft Store's copy (D54), read from where Windows installed it.

/// The id Windows knows the Store's copy by, which its notifications must carry. `None` for
/// every other copy.
pub fn app_id() -> Option<String> {
    if !cfg!(windows) {
        return None;
    }
    app_id_at(&std::env::current_exe().ok()?.to_string_lossy())
}

/// Packages live in `…\WindowsApps\<name>_<version>_<architecture>_<resource>_<publisher>\`, and
/// the id is `<name>_<publisher>!<application>`, the last from `AppxManifest.xml`.
fn app_id_at(exe: &str) -> Option<String> {
    let mut parts = exe.rsplit('\\').skip(1);
    let package: Vec<&str> = parts.next()?.split('_').collect();
    let in_store_folder = parts.next()?.eq_ignore_ascii_case("WindowsApps");
    match package[..] {
        [name, _, _, _, publisher] if in_store_folder => {
            Some(format!("{name}_{publisher}!Bollingen"))
        }
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::app_id_at;

    #[test]
    fn only_a_package_has_an_id() {
        let package = r"C:\Program Files\WindowsApps\Some.Bollingen_1.1.0.0_x64__zhepr7wn5qv4m";
        assert_eq!(
            app_id_at(&format!(r"{package}\bollingen.exe")).as_deref(),
            Some("Some.Bollingen_zhepr7wn5qv4m!Bollingen")
        );
        for other in [
            r"C:\Users\a\AppData\Local\Bollingen\bollingen.exe",
            r"C:\Users\a\AppData\Local\Microsoft\WindowsApps\bollingen.exe",
            r"C:\a_b_c_d_e\bollingen.exe",
            "bollingen.exe",
        ] {
            assert_eq!(app_id_at(other), None, "{other}");
        }
    }

    #[test]
    fn the_manifest_uses_the_same_application_id() {
        let manifest = include_str!("../../packaging/windows/AppxManifest.xml");
        assert!(manifest.contains(r#"<Application Id="Bollingen""#));
    }
}
