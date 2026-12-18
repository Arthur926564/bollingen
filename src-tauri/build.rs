mod contract;

fn main() {
    let out = std::path::PathBuf::from(std::env::var_os("OUT_DIR").expect("OUT_DIR"));
    contract::generate(std::path::Path::new("src/commands"), &out);
    tauri_build::build()
}
