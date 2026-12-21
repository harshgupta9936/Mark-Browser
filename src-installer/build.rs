use std::env;
use std::fs;
use std::path::PathBuf;
use std::process::Command;

fn main() {
    println!("cargo:rerun-if-changed=../icon.ico");
    println!("cargo:rerun-if-changed=../src-rust/mark.ico");
    println!("cargo:rerun-if-changed=../release/MarkBrowserPayload.zip");

    let out_dir = PathBuf::from(env::var("OUT_DIR").unwrap());
    let ico_path = if PathBuf::from("../icon.ico").exists() {
        PathBuf::from("../icon.ico")
    } else {
        PathBuf::from("../src-rust/mark.ico")
    };
    if ico_path.exists() {
        let rc_path = out_dir.join("setup.rc");
        let obj_path = out_dir.join("setup_res.o");
        let abs_ico = fs::canonicalize(&ico_path).unwrap_or(ico_path);
        let clean_ico = abs_ico
            .to_string_lossy()
            .trim_start_matches(r"\\?\")
            .replace('\\', "/");
        let rc_content = format!("1 ICON \"{}\"\n", clean_ico);
        if fs::write(&rc_path, rc_content).is_ok() {
            let windres_ok = Command::new("windres")
                .args([
                    rc_path.to_str().unwrap(),
                    "-O",
                    "coff",
                    "-o",
                    obj_path.to_str().unwrap(),
                ])
                .status()
                .map(|s| s.success())
                .unwrap_or(false);

            if windres_ok && obj_path.exists() {
                println!("cargo:rustc-link-arg={}", obj_path.display());
            } else {
                println!("cargo:warning=windres failed to compile setup icon resource");
            }
        }
    }
}
