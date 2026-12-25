//! Reading the notebook back: the past sessions about some work, and what they add up to.
//! Work needs no project or tag for it: your own words are enough.

use serde::Serialize;
use ts_rs::TS;

use super::Session;
use crate::db::Db;
use crate::{repo, Result};

/// The newest sessions listed. The count and the minutes are always those of all that match.
pub const LISTED_AT_MOST: usize = 200;

/// Past sessions that mention some words, newest first.
#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct LookBack {
    pub count: u32,
    /// Minutes counted in their logs. A session without a log adds none.
    pub minutes: i64,
    /// The day of the oldest one.
    pub since: Option<String>,
    pub sessions: Vec<Session>,
}

/// Ended sessions whose intention, "What got done" or next step mention every word of `words`, or
/// a longer word that begins with it, in any order. Case, accents and the punctuation around a
/// word don't matter. No words: all of them.
///
/// # Errors
///
/// `Storage` if the database can't be read.
pub fn look_back(db: &Db, words: &str) -> Result<LookBack> {
    let ended = repo::find(
        db.conn(),
        "ended_at IS NOT NULL ORDER BY started_at DESC",
        &[],
    )?;
    Ok(mentioning(ended, words))
}

/// `ended`: newest first.
fn mentioning(mut ended: Vec<Session>, words: &str) -> LookBack {
    let words = plain(words);
    let words: Vec<&str> = words
        .split_whitespace()
        .map(|w| w.trim_matches(around_words))
        .filter(|w| w.contains(char::is_alphanumeric))
        .collect();
    if !words.is_empty() {
        ended.retain(|s| {
            let text = plain(&format!(
                "{}\n{}\n{}",
                s.intention, s.accomplished, s.next_step
            ));
            words.iter().all(|w| mentions(&text, w))
        });
    }
    LookBack {
        count: u32::try_from(ended.len()).unwrap_or(u32::MAX),
        minutes: ended.iter().filter_map(|s| s.logged_minutes).sum(),
        since: ended.last().map(|s| s.local_date.clone()),
        sessions: {
            ended.truncate(LISTED_AT_MOST);
            ended
        },
    }
}

/// Signs around a word aren't part of it: "Thesis:" is "Thesis". But "C++" and "C#" stay.
fn around_words(c: char) -> bool {
    !c.is_alphanumeric() && c != '+' && c != '#'
}

/// Whether a word of `text` begins with `word`. Inside a word doesn't count: the hours of
/// "start" aren't hours of "art".
fn mentions(text: &str, word: &str) -> bool {
    text.match_indices(word)
        .any(|(at, _)| !text[..at].ends_with(char::is_alphanumeric))
}

/// Lower case, without the accents of Latin letters: "these" finds "Thèse".
fn plain(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for c in text.chars().flat_map(char::to_lowercase) {
        out.push(match c {
            'à' | 'á' | 'â' | 'ã' | 'ä' | 'å' | 'ā' | 'ă' | 'ą' => 'a',
            'ç' | 'ć' | 'č' => 'c',
            'ď' | 'đ' => 'd',
            'è' | 'é' | 'ê' | 'ë' | 'ē' | 'ė' | 'ę' | 'ě' => 'e',
            'ğ' => 'g',
            'ì' | 'í' | 'î' | 'ï' | 'ī' | 'ı' => 'i',
            'ł' => 'l',
            'ñ' | 'ń' | 'ň' => 'n',
            'ò' | 'ó' | 'ô' | 'õ' | 'ö' | 'ø' | 'ō' | 'ő' => 'o',
            'ř' => 'r',
            'ś' | 'š' | 'ş' | 'ș' => 's',
            'ť' | 'ţ' | 'ț' => 't',
            'ù' | 'ú' | 'û' | 'ü' | 'ū' | 'ů' | 'ű' => 'u',
            'ý' | 'ÿ' => 'y',
            'ź' | 'ż' | 'ž' => 'z',
            '‘' | '’' => '\'',
            'œ' | 'æ' | 'ß' => {
                out.push_str(match c {
                    'œ' => "oe",
                    'æ' => "ae",
                    _ => "ss",
                });
                continue;
            }
            // An accent written as a character of its own, as some keyboards and files do.
            '\u{300}'..='\u{36f}' => continue,
            c => c,
        });
    }
    out
}

#[cfg(test)]
mod tests {
    use chrono::Utc;

    use super::*;
    use crate::sessions::{end, log, start, NewSession, SessionLog};

    const MIN: i64 = 60_000;
    const DAY: i64 = 86_400_000;
    /// Friday 2027-01-15, 08:00 UTC.
    const T0: i64 = 1_800_000_000_000;

    /// An ended session `day` days after `T0`; logged when `log` gives its minutes and result.
    fn worked(db: &mut Db, day: i64, intention: &str, logged: Option<(i64, &str, &str)>) {
        let at = T0 + day * DAY;
        let new = NewSession {
            intention: intention.into(),
            planned_minutes: 60,
            ..NewSession::default()
        };
        let id = start(db, new, at, &Utc).unwrap().session.meta.id;
        end(db, false, at + 60 * MIN).unwrap();
        if let Some((minutes, accomplished, next_step)) = logged {
            let entry = SessionLog {
                minutes,
                quality: 4,
                accomplished: accomplished.into(),
                distraction_notes: "looked at the news".into(),
                next_step: Some(next_step.into()),
            };
            log(db, &id, entry, at + 61 * MIN).unwrap();
        }
    }

    fn notebook() -> Db {
        let mut db = Db::open_in_memory().unwrap();
        worked(&mut db, 0, "Thesis: chapter 2", Some((50, "Two pages", "")));
        worked(&mut db, 1, "Exam sheet", Some((40, "Questions 1 to 4", "")));
        worked(
            &mut db,
            2,
            "Reading",
            Some((30, "Notes for the thesis", "Look up Müller")),
        );
        worked(&mut db, 3, "thesis, chapter 3", None);
        db
    }

    fn found(db: &Db, words: &str) -> (u32, i64, Vec<String>) {
        let back = look_back(db, words).unwrap();
        let names = back.sessions.into_iter().map(|s| s.intention).collect();
        (back.count, back.minutes, names)
    }

    #[test]
    fn finds_the_work_by_your_words_and_adds_it_up() {
        let db = notebook();
        let (count, minutes, names) = found(&db, "THESIS");
        assert_eq!(
            names,
            ["thesis, chapter 3", "Reading", "Thesis: chapter 2"],
            "in the intention or in what got done, newest first"
        );
        assert_eq!((count, minutes), (3, 80), "no log, no minutes");
        assert_eq!(
            look_back(&db, "thesis").unwrap().since.as_deref(),
            Some("2027-01-15")
        );
    }

    #[test]
    fn every_word_must_be_there_in_any_order() {
        let db = notebook();
        assert_eq!(found(&db, " 3  thesis ").2, ["thesis, chapter 3"]);
        assert_eq!(found(&db, "thesis exam").0, 0);
        assert_eq!(look_back(&db, "thesis exam").unwrap().since, None);
    }

    #[test]
    fn accents_and_the_next_step_count_urges_do_not() {
        let db = notebook();
        assert_eq!(found(&db, "muller").2, ["Reading"]);
        assert_eq!(found(&db, "mu\u{308}ller").2, ["Reading"]);
        assert_eq!(found(&db, "news").0, 0, "what pulled you away isn't work");
    }

    #[test]
    fn punctuation_around_a_word_is_not_part_of_it() {
        let mut db = notebook();
        worked(&mut db, 4, "Thesis chapter 2 (figures)", None);
        worked(&mut db, 5, "Parser in C++", None);
        assert_eq!(
            found(&db, "Thesis: chapter 2").2,
            ["Thesis chapter 2 (figures)", "Thesis: chapter 2"]
        );
        assert_eq!(found(&db, "figures – thesis?").0, 1);
        assert_eq!(found(&db, "c++").2, ["Parser in C++"]);
        assert_eq!(found(&db, "🎓 _Thesis_ / # figures").0, 1);
        worked(&mut db, 6, "Réviser l’examen", None);
        assert_eq!(found(&db, "l'examen").0, 1);
    }

    #[test]
    fn a_word_is_found_by_its_beginning_not_its_middle() {
        let mut db = Db::open_in_memory().unwrap();
        worked(&mut db, 0, "Start the let-polymorphism proof", None);
        worked(&mut db, 1, "Art history: Œuvre of Klee", None);
        assert_eq!(found(&db, "art").2, ["Art history: Œuvre of Klee"]);
        assert_eq!(found(&db, "poly").0, 1);
        assert_eq!(found(&db, "oeuvre").0, 1);
    }

    #[test]
    fn a_session_is_found_by_its_own_intention() {
        for intention in [
            "Read «Être et temps», §3!",
            "- [ ] lemma 4 …",
            "¿Qué? 100%",
            "🎓",
            "#3 + #4",
        ] {
            let mut db = Db::open_in_memory().unwrap();
            worked(&mut db, 0, intention, None);
            assert_eq!(found(&db, intention).0, 1, "{intention}");
        }
    }

    #[test]
    fn no_words_is_the_whole_notebook_without_what_is_open_or_deleted() {
        let mut db = notebook();
        assert_eq!(found(&db, " ").0, 4);
        let last = look_back(&db, "").unwrap().sessions[0].meta.id.clone();
        crate::sessions::delete(&mut db, &last, T0 + 4 * DAY).unwrap();
        let new = NewSession {
            intention: "Thesis now".into(),
            planned_minutes: 60,
            ..NewSession::default()
        };
        start(&mut db, new, T0 + 5 * DAY, &Utc).unwrap();
        assert_eq!(found(&db, "").0, 3);
    }

    #[test]
    fn a_long_list_is_cut_but_the_sums_are_not() {
        let db = notebook();
        let one = look_back(&db, "exam").unwrap().sessions.remove(0);
        let back = mentioning(vec![one; LISTED_AT_MOST + 5], "exam");
        assert_eq!(back.sessions.len(), LISTED_AT_MOST);
        assert_eq!((back.count, back.minutes), (205, 205 * 40));
    }
}
