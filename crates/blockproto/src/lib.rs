//! Shared by the app and `bollingen-blockd`: what a valid blocked name is, how the hosts
//! section looks, and the request/response protocol (one JSON object per line).

use serde::{Deserialize, Serialize};

pub const BEGIN: &str = "# BEGIN bollingen-blockd (managed, do not edit)";
pub const END: &str = "# END bollingen-blockd";
/// The markers used under the app's earlier names (Deep Work, D26; Cloister, D33). A section
/// between them is ours too: stripping it lets the new helper clear a block an old one left.
const LEGACY: [(&str, &str); 2] = [
    (
        "# BEGIN deepwork-blockd (managed, do not edit)",
        "# END deepwork-blockd",
    ),
    (
        "# BEGIN cloister-blockd (managed, do not edit)",
        "# END cloister-blockd",
    ),
];
pub const MAX_DOMAINS: usize = 2000;
pub const MAX_LEASE_SECS: u64 = 300;
pub const DEFAULT_SOCKET: &str = "/run/bollingen-blockd/blockd.sock";

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "op", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum Request {
    /// Block exactly these names until `lease_secs` from now (a renewal is the same call).
    Apply {
        domains: Vec<String>,
        lease_secs: u64,
    },
    Clear,
    Status,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Response {
    pub ok: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    pub active: bool,
    pub domains: usize,
    pub expires_in_secs: u64,
}

/// Normalise user input ("https://www.YouTube.com/watch?v=1", "*.reddit.com") to a host
/// name, or `None` if it is not a plain DNS name. IP addresses are refused.
pub fn normalize_domain(input: &str) -> Option<String> {
    let mut s = input.trim().to_ascii_lowercase();
    if let Some(i) = s.find("://") {
        s = s[i + 3..].to_owned();
    }
    s = s.split(['/', '?', '#']).next()?.to_owned();
    if let Some(at) = s.rfind('@') {
        s = s[at + 1..].to_owned();
    }
    if let Some((host, port)) = s.rsplit_once(':') {
        if port.chars().all(|c| c.is_ascii_digit()) {
            s = host.to_owned();
        }
    }
    let s = s.trim_start_matches("*.").trim_end_matches('.').to_owned();
    let labels: Vec<&str> = s.split('.').collect();
    let valid_label = |l: &&str| {
        !l.is_empty()
            && l.len() <= 63
            && !l.starts_with('-')
            && !l.ends_with('-')
            && l.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
    };
    let is_ip = labels.iter().all(|l| l.chars().all(|c| c.is_ascii_digit()));
    (s.len() <= 253 && labels.len() >= 2 && labels.iter().all(valid_label) && !is_ip).then_some(s)
}

/// Hosts files have no wildcards: block the common prefixes of a bare domain too.
pub fn expand(domains: &[String]) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for d in domains.iter().filter_map(|d| normalize_domain(d)) {
        let bare = d.strip_prefix("www.").unwrap_or(&d).to_owned();
        out.push(d.clone());
        if bare.split('.').count() == 2 {
            out.push(bare.clone());
            out.push(format!("www.{bare}"));
            out.push(format!("m.{bare}"));
        }
    }
    out.sort();
    out.dedup();
    out
}

/// `hosts` without our section, current or legacy (and without the blank line we add
/// before it).
///
/// A crash while the helper writes (power loss, SIGKILL) can leave a section without its END
/// line, a partial last line, or trailing NUL bytes on some filesystems. Then only what is
/// ours goes: block lines, a partial block line or marker, blank lines. Every other line, such
/// as one another tool appended after an unfinished section, is kept.
pub fn strip_section(hosts: &str) -> String {
    let markers = || std::iter::once((BEGIN, END)).chain(LEGACY);
    let hosts = hosts.trim_end_matches('\0');
    let complete = hosts.ends_with('\n');
    let lines: Vec<&str> = hosts.lines().collect();
    let is_partial = |i: usize| i + 1 == lines.len() && !complete;
    let mut out = String::with_capacity(hosts.len());
    let mut inside: Option<&str> = None;
    let mut held: Vec<(usize, &str)> = Vec::new();

    for (i, line) in lines.iter().enumerate() {
        let t = line.trim();
        if let Some(end) = inside {
            if t == end {
                inside = None;
                held.clear();
            } else {
                held.push((i, line));
            }
            continue;
        }
        if let Some((_, end)) = markers().find(|(begin, _)| t == *begin) {
            // The blank line `render` puts before BEGIN is ours too.
            trim_blank_tail(&mut out);
            inside = Some(end);
            continue;
        }
        // A BEGIN line cut short: `render` always writes a blank line before BEGIN, so a scrap
        // after a blank line is ours; one after the user's text stays (a harmless comment).
        let after_blank = i > 0 && lines[i - 1].trim().is_empty();
        if is_partial(i)
            && after_blank
            && !t.is_empty()
            && markers().any(|(begin, _)| begin.starts_with(t))
        {
            continue;
        }
        push_line(&mut out, line);
    }
    if inside.is_some() {
        for (i, line) in held {
            let t = line.trim();
            let ours = t.is_empty()
                || is_block_line(t)
                || (is_partial(i)
                    && ("0.0.0.0 ".starts_with(t)
                        || ":: ".starts_with(t)
                        || markers().any(|(_, end)| end.starts_with(t))));
            if !ours {
                push_line(&mut out, line);
            }
        }
    }
    trim_blank_tail(&mut out);
    out
}

fn push_line(out: &mut String, line: &str) {
    out.push_str(line);
    out.push('\n');
}

fn trim_blank_tail(out: &mut String) {
    while out.ends_with("\n\n") {
        out.pop();
    }
}

/// A line `render` writes for a blocked name, or the start of one.
fn is_block_line(t: &str) -> bool {
    t.strip_prefix("0.0.0.0 ")
        .or_else(|| t.strip_prefix(":: "))
        .is_some_and(|name| {
            !name.is_empty()
                && name
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-')
        })
}

/// Bytes `old` and `new` share at the start. (The helper works on the file's bytes: a hosts
/// file need not be UTF-8.)
pub fn common_prefix(old: &[u8], new: &[u8]) -> usize {
    old.iter().zip(new).take_while(|(a, b)| a == b).count()
}

/// Whether `hosts` holds anything of ours: a section, whole or cut short by a crash (its BEGIN
/// line, or the start of one after a blank line at the very end), or the NUL bytes a cut write
/// can leave. Without one there is nothing to clear, and the file is left exactly as its owner
/// wrote it (line endings, trailing blank lines), which `strip_section` would normalise. No
/// BEGIN line means no block lines of ours: `render` writes BEGIN before them.
pub fn has_section(hosts: &str) -> bool {
    if hosts.contains('\0') {
        return true;
    }
    let begins = || std::iter::once(BEGIN).chain(LEGACY.iter().map(|(begin, _)| *begin));
    let lines: Vec<&str> = hosts.lines().collect();
    let cut_begin = match lines.as_slice() {
        [.., blank, last] if !hosts.ends_with('\n') && blank.trim().is_empty() => {
            let t = last.trim();
            !t.is_empty() && begins().any(|b| b.starts_with(t))
        }
        _ => false,
    };
    cut_begin || lines.iter().any(|l| begins().any(|b| l.trim() == b))
}

/// `hosts` with our section replaced by one blocking `domains` (already validated).
pub fn render(hosts: &str, domains: &[String]) -> String {
    let mut out = strip_section(hosts);
    if domains.is_empty() {
        return out;
    }
    if !out.is_empty() && !out.ends_with('\n') {
        out.push('\n');
    }
    out.push('\n');
    out.push_str(BEGIN);
    out.push('\n');
    for d in domains {
        out.push_str(&format!("0.0.0.0 {d}\n:: {d}\n"));
    }
    out.push_str(END);
    out.push('\n');
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalises_what_people_paste() {
        let n = |s| normalize_domain(s);
        assert_eq!(
            n("https://www.YouTube.com/watch?v=1").as_deref(),
            Some("www.youtube.com")
        );
        assert_eq!(n("*.reddit.com").as_deref(), Some("reddit.com"));
        assert_eq!(
            n("news.ycombinator.com:443").as_deref(),
            Some("news.ycombinator.com")
        );
        assert_eq!(n("user@x.com").as_deref(), Some("x.com"));
        for bad in [
            "localhost",
            "127.0.0.1",
            "exa mple.com",
            "-a.com",
            "",
            "a..b",
            "x.com\n1.2.3.4 y",
        ] {
            assert_eq!(n(bad), None, "{bad:?}");
        }
    }

    #[test]
    fn expands_bare_domains() {
        assert_eq!(
            expand(&[
                "youtube.com".into(),
                "news.ycombinator.com".into(),
                "bad".into()
            ]),
            [
                "m.youtube.com",
                "news.ycombinator.com",
                "www.youtube.com",
                "youtube.com"
            ]
        );
        assert_eq!(
            expand(&["www.reddit.com".into()]),
            ["m.reddit.com", "reddit.com", "www.reddit.com"]
        );
    }

    #[test]
    fn renders_and_strips_only_our_section() {
        let original = "127.0.0.1 localhost\n::1 localhost\n";
        let blocked = render(original, &["a.com".into()]);
        assert!(blocked.starts_with(original));
        assert!(blocked.contains("0.0.0.0 a.com\n:: a.com\n"));
        assert_eq!(strip_section(&blocked), original);
        assert_eq!(render(&blocked, &[]), original);
        // Idempotent, and tolerant of a file without a final newline.
        assert_eq!(render(&blocked, &["a.com".into()]), blocked);
        let no_newline = render("127.0.0.1 localhost", &["a.com".into()]);
        assert!(no_newline.starts_with("127.0.0.1 localhost\n\n# BEGIN"));
    }

    #[test]
    fn strips_the_sections_left_by_the_old_helpers() {
        let original = "127.0.0.1 localhost\n";
        for old in ["deepwork-blockd", "cloister-blockd"] {
            let legacy = format!(
                "{original}\n# BEGIN {old} (managed, do not edit)\n0.0.0.0 a.com\n\
                 :: a.com\n# END {old}\n"
            );
            assert_eq!(strip_section(&legacy), original);
            let both = render(&legacy, &["b.com".into()]);
            assert!(!both.contains(old) && both.contains("0.0.0.0 b.com"));
            assert_eq!(render(&both, &[]), original);
        }
    }

    #[test]
    fn a_section_without_its_end_loses_only_our_lines() {
        let user = "127.0.0.1 localhost\n";
        // END deleted, and another tool appended a line after the section.
        let hosts = format!("{user}\n{BEGIN}\n0.0.0.0 a.com\n:: a.com\n192.168.1.5 nas.lan\n");
        assert_eq!(
            strip_section(&hosts),
            format!("{user}192.168.1.5 nas.lan\n")
        );
    }

    #[test]
    fn a_write_cut_short_anywhere_leaves_only_the_users_lines() {
        let user = "127.0.0.1 localhost\n::1 localhost\n";
        let full = render(user, &["a.com".into(), "reddit.com".into()]);
        // Every prefix the helper could leave (it only appends after the user's part), with and
        // without the NUL bytes some filesystems leave after a power cut.
        for k in user.len()..=full.len() {
            let cut = &full[..k];
            assert_eq!(strip_section(cut), user, "cut at {k}: {cut:?}");
            assert_eq!(strip_section(&format!("{cut}\0\0")), user, "NULs at {k}");
        }
    }

    #[test]
    fn short_scraps_and_user_comments_are_kept() {
        assert_eq!(
            strip_section("127.0.0.1 localhost\n#"),
            "127.0.0.1 localhost\n#\n"
        );
        assert_eq!(
            strip_section("# my hosts\n0.0.0.0 ads.example\n"),
            "# my hosts\n0.0.0.0 ads.example\n",
            "a user's own block lines outside our section stay"
        );
    }

    #[test]
    fn common_prefix_stops_where_the_texts_differ() {
        assert_eq!(common_prefix(b"abcd", b"abxy"), 2);
        assert_eq!(common_prefix(b"ab", b"abcd"), 2);
        assert_eq!(common_prefix(b"abcd", b"ab"), 2);
        assert_eq!(
            common_prefix(b"\xe91", b"\xe92"),
            1,
            "bytes, not characters"
        );
    }

    #[test]
    fn has_section_finds_ours_whole_or_cut_and_nothing_else() {
        for user in [
            "a\n\n",
            "a",
            "a\r\nb\r\n",
            "",
            "# BEGIN something else\n",
            "a\n# BEG",
        ] {
            assert!(!has_section(user), "{user:?}");
        }
        let full = render("127.0.0.1 localhost\n", &["a.com".into()]);
        assert!(has_section(&full));
        assert!(has_section("a\n\n# BEG"), "a BEGIN line cut short");
        assert!(has_section("a\n\0\0"), "NULs");
        assert!(has_section(
            "a\n\n# BEGIN cloister-blockd (managed, do not edit)\n"
        ));
        // Every state a write can be cut in that holds a block line holds the BEGIN line.
        for k in 0..=full.len() {
            let cut = &full[..k];
            if cut.contains("0.0.0.0") {
                assert!(has_section(cut), "{cut:?}");
            }
        }
    }

    #[test]
    fn protocol_round_trip() {
        let r: Request =
            serde_json::from_str(r#"{"op":"apply","domains":["a.com"],"leaseSecs":90}"#).unwrap();
        assert_eq!(
            r,
            Request::Apply {
                domains: vec!["a.com".into()],
                lease_secs: 90
            }
        );
        assert_eq!(
            serde_json::to_string(&Request::Clear).unwrap(),
            r#"{"op":"clear"}"#
        );
        let resp: Response =
            serde_json::from_str(r#"{"ok":true,"active":false,"domains":0,"expiresInSecs":0}"#)
                .unwrap();
        assert!(resp.ok && resp.error.is_none());
    }
}
