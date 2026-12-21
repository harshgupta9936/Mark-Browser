use std::env;
use std::fs;
use std::path::PathBuf;
use std::process::Command;

fn main() {
    println!("cargo:rerun-if-changed=../icon.ico");
    println!("cargo:rerun-if-changed=mark.ico");
    println!("cargo:rerun-if-changed=WebView2Loader.dll");

    let out_dir = PathBuf::from(env::var("OUT_DIR").unwrap());
    let target_dir = out_dir
        .parent()
        .unwrap()
        .parent()
        .unwrap()
        .parent()
        .unwrap()
        .to_path_buf();

    // Ensure WebView2Loader.dll exists alongside built binary
    let dll_candidates = vec![
        PathBuf::from("WebView2Loader.dll"),
        target_dir.join("WebView2Loader.dll"),
    ];
    for candidate in dll_candidates {
        if candidate.exists() {
            let _ = fs::copy(&candidate, target_dir.join("WebView2Loader.dll"));
            break;
        }
    }

    // Embed Windows application icon (icon.ico / mark.ico) directly as link arg so GNU ld preserves .rsrc
    let ico_path = if PathBuf::from("../icon.ico").exists() {
        PathBuf::from("../icon.ico")
    } else {
        PathBuf::from("mark.ico")
    };
    if ico_path.exists() {
        let rc_path = out_dir.join("mark.rc");
        let obj_path = out_dir.join("mark_res.o");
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
                println!("cargo:warning=windres failed to compile app icon resource");
            }
        }
    }
}
