//! The IPC contract, generated from the `#[tauri::command]` functions themselves (plan 3.1,
//! Q2 option C). Included by `build.rs`.
//!
//! For each file in `src/commands/` (but `mod.rs`) it writes `$OUT_DIR/contract_<file>.rs`:
//! per command, a struct of its arguments and one of `{ args, result }`, both deriving `TS`,
//! test-only. `$OUT_DIR/commands.rs` then holds the `Commands` struct that `cargo test`
//! exports to `src/bindings/Commands.ts`, and the `handlers!` macro: the list `lib.rs`
//! registers. One parse feeds both, so no command is registered without being typed.

use std::fmt::Write as _;
use std::path::Path;

use quote::ToTokens;
use syn::{Attribute, FnArg, GenericArgument, Item, ItemFn, Pat, PathArguments, ReturnType, Type};

/// Arguments Tauri supplies itself: not part of what the page sends.
const INJECTED: &[&str] = &["State", "AppHandle", "Window", "WebviewWindow", "Webview"];

struct Command {
    name: String,
    docs: Vec<String>,
    args: Vec<(String, String)>,
    result: String,
}

pub fn generate(commands_dir: &Path, out_dir: &Path) {
    println!("cargo:rerun-if-changed={}", commands_dir.display());
    let mut modules = vec![];
    let mut entries: Vec<_> = std::fs::read_dir(commands_dir)
        .expect("src/commands")
        .map(|e| e.expect("src/commands entry").path())
        .filter(|p| p.extension().is_some_and(|e| e == "rs"))
        .filter(|p| p.file_stem().is_some_and(|s| s != "mod"))
        .collect();
    entries.sort();
    let mod_rs = commands_dir.join("mod.rs");
    println!("cargo:rerun-if-changed={}", mod_rs.display());
    let text = std::fs::read_to_string(&mod_rs).expect("src/commands/mod.rs");
    let file = syn::parse_file(&text).unwrap_or_else(|e| panic!("{}: {e}", mod_rs.display()));
    refuse_hidden("commands/mod.rs", &file.items, false);
    for path in entries {
        println!("cargo:rerun-if-changed={}", path.display());
        let module = path.file_stem().unwrap().to_string_lossy().into_owned();
        let text = std::fs::read_to_string(&path).expect("read a command module");
        let file = syn::parse_file(&text).unwrap_or_else(|e| panic!("{}: {e}", path.display()));
        refuse_hidden(&format!("commands/{module}.rs"), &file.items, true);
        let commands: Vec<Command> = file
            .items
            .iter()
            .filter_map(|item| match item {
                Item::Fn(f) if is_command(&f.attrs) => Some(command(&module, f)),
                _ => None,
            })
            .collect();
        std::fs::write(
            out_dir.join(format!("contract_{module}.rs")),
            module_contract(&commands),
        )
        .expect("write the module's contract");
        modules.push((module, commands));
    }
    std::fs::write(out_dir.join("commands.rs"), commands_rs(&modules)).expect("write commands.rs");
}

/// Commands are read from the top level of the module files only: one anywhere else (in
/// `mod.rs`, or in a nested module) would be left out of the contract and the handler list.
fn refuse_hidden(file: &str, items: &[Item], top_level: bool) {
    for item in items {
        match item {
            Item::Fn(f) if !top_level && is_command(&f.attrs) => panic!(
                "{file}: `{}` is a command the contract can't see: move it to the top level of \
                 a module in src/commands",
                f.sig.ident
            ),
            Item::Mod(m) => {
                if let Some((_, inner)) = &m.content {
                    refuse_hidden(file, inner, false);
                }
            }
            _ => {}
        }
    }
}

fn is_command(attrs: &[Attribute]) -> bool {
    attrs.iter().any(|a| {
        let p = a.path();
        p.segments.len() == 2 && p.segments[0].ident == "tauri" && p.segments[1].ident == "command"
    })
}

fn command(module: &str, f: &ItemFn) -> Command {
    let name = f.sig.ident.to_string();
    let refuse = |why: &str| -> ! { panic!("commands/{module}.rs: `{name}` {why}") };
    if !matches!(f.vis, syn::Visibility::Public(_)) {
        refuse("is a command but not `pub`");
    }
    if !f.sig.generics.params.is_empty() {
        refuse("is generic: the contract can't name its types");
    }
    for a in &f.attrs {
        if a.path().is_ident("cfg") || a.path().is_ident("cfg_attr") {
            refuse("is cfg-gated: register it on every platform, and decide inside");
        }
        let tokens = a.to_token_stream().to_string();
        if is_command(std::slice::from_ref(a)) && tokens.contains("rename_all") {
            refuse("renames its arguments: the contract assumes Tauri's camelCase");
        }
    }
    let docs = f
        .attrs
        .iter()
        .filter(|a| a.path().is_ident("doc"))
        .map(|a| a.to_token_stream().to_string())
        .collect();
    let args = f
        .sig
        .inputs
        .iter()
        .filter_map(|input| {
            let FnArg::Typed(arg) = input else {
                refuse("takes self")
            };
            if INJECTED.contains(&last_ident(&arg.ty).as_str()) {
                return None;
            }
            let Pat::Ident(ident) = &*arg.pat else {
                refuse("destructures an argument: name it")
            };
            Some((ident.ident.to_string(), tokens(&arg.ty)))
        })
        .collect();
    let result = match &f.sig.output {
        ReturnType::Default => "()".to_owned(),
        ReturnType::Type(_, ty) => match ok_type(ty) {
            Some(ok) => tokens(ok),
            None => tokens(ty),
        },
    };
    Command {
        name,
        docs,
        args,
        result,
    }
}

/// `T` of a `Result<T, _>` or `CommandResult<T>`.
fn ok_type(ty: &Type) -> Option<&Type> {
    let Type::Path(p) = ty else { return None };
    let last = p.path.segments.last()?;
    if last.ident != "Result" && last.ident != "CommandResult" {
        return None;
    }
    let PathArguments::AngleBracketed(args) = &last.arguments else {
        return None;
    };
    match args.args.first()? {
        GenericArgument::Type(t) => Some(t),
        _ => None,
    }
}

fn last_ident(ty: &Type) -> String {
    match ty {
        Type::Path(p) => p
            .path
            .segments
            .last()
            .map(|s| s.ident.to_string())
            .unwrap_or_default(),
        Type::Reference(r) => last_ident(&r.elem),
        _ => String::new(),
    }
}

fn tokens(ty: &Type) -> String {
    ty.to_token_stream().to_string()
}

fn camel(snake: &str) -> String {
    snake
        .split('_')
        .map(|w| {
            let mut c = w.chars();
            c.next()
                .map(|f| f.to_ascii_uppercase().to_string() + c.as_str())
                .unwrap_or_default()
        })
        .collect()
}

fn is_option(ty: &str) -> bool {
    ty.starts_with("Option <") || ty.starts_with(":: std :: option :: Option <")
}

fn module_contract(commands: &[Command]) -> String {
    let mut s = String::from(
        "// Generated by build.rs from this module's commands (plan 3.1). Do not edit.\n\
         #[cfg(test)]\n\
         pub(super) mod contract {\n\
         #![allow(dead_code)]\n\
         #[allow(unused_imports)]\n\
         use super::*;\n\
         use ts_rs::TS;\n",
    );
    for c in commands {
        let t = camel(&c.name);
        let _ = writeln!(
            s,
            "#[derive(TS)]\n#[ts(rename_all = \"camelCase\")]\npub struct {t}Args {{"
        );
        for (arg, ty) in &c.args {
            if is_option(ty) {
                s.push_str("#[ts(optional = nullable)]\n");
            }
            let _ = writeln!(s, "pub {arg}: {ty},");
        }
        let _ = writeln!(
            s,
            "}}\n#[derive(TS)]\npub struct {t}Command {{\n#[ts(inline)]\npub args: {t}Args,\npub result: {},\n}}",
            c.result
        );
    }
    s.push_str("}\n");
    s
}

fn commands_rs(modules: &[(String, Vec<Command>)]) -> String {
    let mut s = String::from(
        "// Generated by build.rs from src/commands (plan 3.1). Do not edit.\n\n\
         /// Every command: its arguments and what it returns. `cargo test` exports it to\n\
         /// `src/bindings/Commands.ts`, which `src/lib/ipc.ts` types `call` with.\n\
         #[cfg(test)]\n\
         #[derive(ts_rs::TS)]\n\
         #[ts(export)]\n\
         #[allow(dead_code)]\n\
         pub struct Commands {\n",
    );
    for (module, commands) in modules {
        for c in commands {
            for d in &c.docs {
                let _ = writeln!(s, "{d}");
            }
            let _ = writeln!(
                s,
                "#[ts(inline)]\npub {}: {module}::contract::{}Command,",
                c.name,
                camel(&c.name)
            );
        }
    }
    s.push_str(
        "}\n\n\
         /// What `lib.rs` registers: every command in the contract, and only those.\n\
         macro_rules! handlers {\n    () => {\n        tauri::generate_handler![\n",
    );
    for (_, commands) in modules {
        for c in commands {
            let _ = writeln!(s, "            crate::commands::{},", c.name);
        }
    }
    s.push_str("        ]\n    };\n}\npub(crate) use handlers;\n");
    s
}
