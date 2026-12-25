//! Soft delete checked (plan 3.5): every SQL statement in the core that reads or changes a
//! table with a `deleted_at` column says `deleted_at IS NULL` for it, unless it is on the
//! list below with the reason. `repo` adds the filter itself; this covers the SQL written by
//! hand. Statements built with `format!` aren't seen (their table is a `{}`): only `repo`
//! builds them.

use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};

use syn::visit::{self, Visit};

use crate::db::Db;

/// (file, function) that may read every row, each with why. A function name of "*" covers
/// the whole file.
const ALLOWED: &[(&str, &str, &str)] = &[
    ("db.rs", "*", "migrations and their backfills see every row"),
    (
        "repo/bulk.rs",
        "*",
        "export and import take every row, deleted ones too",
    ),
    (
        "keep.rs",
        "is_blank",
        "a notebook with only deleted rows still has something to keep",
    ),
    ("repo/mod.rs", "*", "the filter itself"),
    (
        "shutdown.rs",
        "seed_items",
        "a checklist you emptied must not come back: deleted items count",
    ),
];

/// Keywords that end a table reference: what follows the table isn't its alias.
const NOT_ALIAS: &[&str] = &[
    "WHERE",
    "JOIN",
    "LEFT",
    "INNER",
    "CROSS",
    "ON",
    "GROUP",
    "ORDER",
    "LIMIT",
    "SET",
    "USING",
    "UNION",
    "EXCEPT",
    "INTERSECT",
    "WINDOW",
    "HAVING",
    "VALUES",
    "AS",
    "NATURAL",
    "OUTER",
];

struct Statement {
    file: String,
    function: String,
    sql: String,
}

struct Collector<'a> {
    file: &'a str,
    function: Vec<String>,
    out: Vec<Statement>,
}

fn is_test(attrs: &[syn::Attribute]) -> bool {
    attrs.iter().any(|a| {
        a.path().is_ident("cfg")
            && a.parse_args::<syn::Meta>()
                .is_ok_and(|m| m.path().is_ident("test"))
    })
}

impl<'ast> Visit<'ast> for Collector<'_> {
    fn visit_item_mod(&mut self, m: &'ast syn::ItemMod) {
        if !is_test(&m.attrs) {
            visit::visit_item_mod(self, m);
        }
    }

    fn visit_item_fn(&mut self, f: &'ast syn::ItemFn) {
        if is_test(&f.attrs) {
            return;
        }
        self.function.push(f.sig.ident.to_string());
        visit::visit_item_fn(self, f);
        self.function.pop();
    }

    fn visit_impl_item_fn(&mut self, f: &'ast syn::ImplItemFn) {
        self.function.push(f.sig.ident.to_string());
        visit::visit_impl_item_fn(self, f);
        self.function.pop();
    }

    fn visit_lit_str(&mut self, lit: &'ast syn::LitStr) {
        let sql = lit.value();
        if ["SELECT", "UPDATE", "DELETE"]
            .iter()
            .any(|k| words(&sql).iter().any(|w| w.eq_ignore_ascii_case(k)))
        {
            self.out.push(Statement {
                file: self.file.to_owned(),
                function: self.function.last().cloned().unwrap_or_default(),
                sql,
            });
        }
    }
}

/// The statement's words and punctuation, in order: `b.deleted_at` stays one word.
fn words(sql: &str) -> Vec<String> {
    sql.split(|c: char| !(c.is_alphanumeric() || c == '_' || c == '.'))
        .filter(|w| !w.is_empty())
        .map(str::to_owned)
        .collect()
}

/// Each table named after FROM, JOIN or UPDATE, with the alias it goes by (itself if none).
fn tables(sql: &str) -> Vec<(String, String)> {
    let w = words(sql);
    let mut out = vec![];
    for (i, word) in w.iter().enumerate() {
        if !["FROM", "JOIN", "UPDATE"].contains(&word.to_uppercase().as_str()) {
            continue;
        }
        let Some(table) = w.get(i + 1) else { continue };
        let mut next = i + 2;
        if w.get(next).is_some_and(|x| x.eq_ignore_ascii_case("AS")) {
            next += 1;
        }
        let alias = match w.get(next) {
            Some(a) if !NOT_ALIAS.contains(&a.to_uppercase().as_str()) => a.clone(),
            _ => table.clone(),
        };
        out.push((table.clone(), alias));
    }
    out
}

#[expect(
    clippy::disallowed_methods,
    reason = "a test reads the core's own sources"
)]
fn rust_files(dir: &Path, out: &mut Vec<PathBuf>) {
    for entry in std::fs::read_dir(dir).unwrap() {
        let path = entry.unwrap().path();
        if path.is_dir() {
            rust_files(&path, out);
        } else if path.extension().is_some_and(|e| e == "rs") {
            out.push(path);
        }
    }
}

/// Every hand-written statement in the core's code (tests left out).
fn statements() -> Vec<Statement> {
    let src = Path::new(env!("CARGO_MANIFEST_DIR")).join("src");
    let mut files = vec![];
    rust_files(&src, &mut files);
    let mut out = vec![];
    for path in files {
        let name = path.file_name().unwrap().to_string_lossy();
        if name == "tests.rs" || name.ends_with("_tests.rs") {
            continue;
        }
        let rel = path
            .strip_prefix(&src)
            .unwrap()
            .to_string_lossy()
            .replace('\\', "/");
        let file = syn::parse_file(&std::fs::read_to_string(&path).unwrap()).unwrap();
        let mut c = Collector {
            file: &rel,
            function: vec![],
            out: vec![],
        };
        c.visit_file(&file);
        out.extend(c.out);
    }
    out
}

/// Tables with a `deleted_at` column, from the migrated schema.
fn soft_deleted_tables() -> BTreeSet<String> {
    let db = Db::open_in_memory().unwrap();
    let conn = db.conn();
    let names: Vec<String> = conn
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
        .unwrap()
        .query_map([], |r| r.get(0))
        .unwrap()
        .collect::<Result<_, _>>()
        .unwrap();
    names
        .into_iter()
        .filter(|t| {
            let mut stmt = conn
                .prepare(&format!(
                    "SELECT 1 FROM pragma_table_info('{t}') WHERE name = 'deleted_at'"
                ))
                .unwrap();
            stmt.exists([]).unwrap()
        })
        .collect()
}

/// The statements that miss the filter for a soft-deleted table, outside the allow-list.
fn unfiltered(statements: &[Statement]) -> BTreeMap<String, Vec<String>> {
    let soft = soft_deleted_tables();
    assert!(soft.len() > 10, "found only {soft:?}");
    let mut out: BTreeMap<String, Vec<String>> = BTreeMap::new();
    for s in statements {
        if ALLOWED
            .iter()
            .any(|(f, func, _)| *f == s.file && (*func == "*" || *func == s.function))
        {
            continue;
        }
        let flat = s.sql.split_whitespace().collect::<Vec<_>>().join(" ");
        let upper = flat.to_uppercase();
        let named = tables(&s.sql);
        for (table, alias) in &named {
            if !soft.contains(table) {
                continue;
            }
            // A bare filter is only clearly this table's when the statement names no other.
            let qualified = format!("{alias}.deleted_at IS NULL").to_uppercase();
            let filtered = upper.contains(&qualified)
                || (named.len() == 1 && upper.contains("DELETED_AT IS NULL"));
            if !filtered {
                out.entry(format!("{}::{}", s.file, s.function))
                    .or_default()
                    .push(format!("{table}: {flat}"));
            }
        }
    }
    out
}

#[test]
fn every_statement_skips_deleted_rows() {
    let all = statements();
    // 14 when this was written: most reads go through `repo`.
    assert!(all.len() >= 10, "found only {} statements", all.len());
    let missing = unfiltered(&all);
    assert!(missing.is_empty(), "no `deleted_at IS NULL`: {missing:#?}");
}

#[test]
fn the_check_finds_a_missing_filter() {
    let statement = |sql: &str| Statement {
        file: "x.rs".into(),
        function: "f".into(),
        sql: sql.into(),
    };
    let missing = unfiltered(&[
        statement("SELECT * FROM sessions WHERE local_date = ?1"),
        statement(
            "SELECT b.id FROM plan_blocks b JOIN plan_revisions r ON r.id = b.revision_id \
             WHERE b.deleted_at IS NULL",
        ),
        statement("SELECT count(*) FROM sessions WHERE deleted_at IS NULL"),
        // The bare filter is the alias's, not the unaliased table's.
        statement(
            "SELECT 1 FROM plan_revisions JOIN plan_blocks b ON b.revision_id = plan_revisions.id \
             WHERE b.deleted_at IS NULL",
        ),
        // Lowercase SQL is read too.
        statement("select id from goals where statement = ?1"),
        statement("select id from goals where deleted_at is null"),
    ]);
    let found = &missing["x.rs::f"];
    let tables: Vec<_> = found.iter().map(|f| f.split(':').next().unwrap()).collect();
    assert_eq!(
        tables,
        ["sessions", "plan_revisions", "plan_revisions", "goals"],
        "{found:#?}"
    );
}
