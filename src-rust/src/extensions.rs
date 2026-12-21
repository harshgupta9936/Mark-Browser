use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::io::{Cursor, Read};
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
struct ExtensionPrefs {
    #[serde(default, rename = "allowInIncognito")]
    allow_in_incognito: bool,
    #[serde(default, rename = "allowFileAccess")]
    allow_file_access: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExtensionCommand {
    pub name: String,
    pub shortcut: String,
    pub description: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExtensionMeta {
    pub id: String,
    pub name: String,
    pub version: String,
    pub description: String,
    pub enabled: bool,
    pub permissions: Vec<String>,
    pub path: String,
    #[serde(rename = "hasPopup")]
    pub has_popup: bool,
    #[serde(rename = "popupPath")]
    pub popup_path: Option<String>,
    #[serde(rename = "hasOptions")]
    pub has_options: bool,
    #[serde(rename = "optionsPath")]
    pub options_path: Option<String>,
    #[serde(rename = "allowInIncognito")]
    pub allow_in_incognito: bool,
    #[serde(rename = "allowFileAccess")]
    pub allow_file_access: bool,
    #[serde(default)]
    pub commands: Vec<ExtensionCommand>,
}

pub fn get_extensions_dir() -> PathBuf {
    let local_app_data = std::env::var("LOCALAPPDATA").unwrap_or_else(|_| ".".to_string());
    let dir = PathBuf::from(local_app_data).join("MarkBrowser").join("Extensions");
    let _ = fs::create_dir_all(&dir);
    dir
}

pub fn get_disabled_extensions_dir() -> PathBuf {
    let local_app_data = std::env::var("LOCALAPPDATA").unwrap_or_else(|_| ".".to_string());
    let dir = PathBuf::from(local_app_data).join("MarkBrowser").join("ExtensionsDisabled");
    let _ = fs::create_dir_all(&dir);
    dir
}

pub fn get_incognito_extensions_dir() -> PathBuf {
    let local_app_data = std::env::var("LOCALAPPDATA").unwrap_or_else(|_| ".".to_string());
    let dir = PathBuf::from(local_app_data).join("MarkBrowser").join("ExtensionsIncognito");
    let _ = fs::create_dir_all(&dir);
    dir
}

fn get_prefs_file_path() -> PathBuf {
    let local_app_data = std::env::var("LOCALAPPDATA").unwrap_or_else(|_| ".".to_string());
    let base = PathBuf::from(local_app_data).join("MarkBrowser");
    let _ = fs::create_dir_all(&base);
    base.join("extension_permissions.json")
}

fn load_all_prefs() -> HashMap<String, ExtensionPrefs> {
    let path = get_prefs_file_path();
    if let Ok(content) = fs::read_to_string(&path) {
        if let Ok(map) = serde_json::from_str::<HashMap<String, ExtensionPrefs>>(&content) {
            return map;
        }
    }
    HashMap::new()
}

fn get_shortcuts_file_path() -> PathBuf {
    let local_app_data = std::env::var("LOCALAPPDATA").unwrap_or_else(|_| ".".to_string());
    let base = PathBuf::from(local_app_data).join("MarkBrowser");
    let _ = fs::create_dir_all(&base);
    base.join("extension_shortcuts.json")
}

fn load_all_shortcuts() -> HashMap<String, HashMap<String, String>> {
    let path = get_shortcuts_file_path();
    if let Ok(content) = fs::read_to_string(&path) {
        if let Ok(map) = serde_json::from_str::<HashMap<String, HashMap<String, String>>>(&content) {
            return map;
        }
    }
    HashMap::new()
}

pub fn set_extension_shortcut(ext_id: &str, command: &str, shortcut: &str) -> Result<(), String> {
    let mut map = load_all_shortcuts();
    let entry = map.entry(ext_id.to_string()).or_default();
    entry.insert(command.to_string(), shortcut.trim().to_string());
    let json = serde_json::to_string_pretty(&map).map_err(|e| format!("Serialize shortcuts error: {}", e))?;
    fs::write(get_shortcuts_file_path(), json).map_err(|e| format!("Write shortcuts error: {}", e))
}

fn save_all_prefs(map: &HashMap<String, ExtensionPrefs>) -> Result<(), String> {
    let path = get_prefs_file_path();
    let json = serde_json::to_string_pretty(map).map_err(|e| format!("Serialize prefs error: {}", e))?;
    fs::write(&path, json).map_err(|e| format!("Write prefs error: {}", e))
}

fn copy_dir_all(src: &Path, dst: &Path) -> std::io::Result<()> {
    fs::create_dir_all(dst)?;
    for entry in fs::read_dir(src)? {
        let entry = entry?;
        let ty = entry.file_type()?;
        let dst_path = dst.join(entry.file_name());
        if ty.is_dir() {
            copy_dir_all(&entry.path(), &dst_path)?;
        } else if ty.is_file() {
            fs::copy(entry.path(), &dst_path)?;
        }
    }
    Ok(())
}

pub fn sync_incognito_extensions_dir() -> PathBuf {
    let incog_dir = get_incognito_extensions_dir();
    if let Ok(entries) = fs::read_dir(&incog_dir) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p.is_dir() {
                let _ = fs::remove_dir_all(&p);
            } else {
                let _ = fs::remove_file(&p);
            }
        }
    }
    let prefs = load_all_prefs();
    let enabled_dir = get_extensions_dir();
    if let Ok(entries) = fs::read_dir(&enabled_dir) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p.is_dir() {
                if let Some(id) = p.file_name().and_then(|n| n.to_str()) {
                    if prefs.get(id).map(|ep| ep.allow_in_incognito).unwrap_or(false) {
                        let _ = copy_dir_all(&p, &incog_dir.join(id));
                    }
                }
            }
        }
    }
    incog_dir
}

fn resolve_locale_msg(ext_dir: &Path, raw: &str) -> String {
    if !raw.starts_with("__MSG_") || !raw.ends_with("__") {
        return raw.to_string();
    }
    let key = &raw[6..raw.len() - 2];
    for locale in ["en", "en_US", "en_GB"] {
        let msg_path = ext_dir.join("_locales").join(locale).join("messages.json");
        if let Ok(content) = fs::read_to_string(&msg_path) {
            if let Ok(json) = serde_json::from_str::<serde_json::Value>(&content) {
                if let Some(msg) = json.get(key).and_then(|v| v.get("message")).and_then(|v| v.as_str()) {
                    return msg.to_string();
                }
                // Case-insensitive fallback
                if let Some(obj) = json.as_object() {
                    for (k, v) in obj {
                        if k.eq_ignore_ascii_case(key) {
                            if let Some(msg) = v.get("message").and_then(|m| m.as_str()) {
                                return msg.to_string();
                            }
                        }
                    }
                }
            }
        }
    }
    raw.to_string()
}

pub fn parse_manifest(ext_dir: &Path, id: &str, enabled: bool) -> Option<ExtensionMeta> {
    let manifest_path = ext_dir.join("manifest.json");
    let content = fs::read_to_string(&manifest_path).ok()?;
    let json: serde_json::Value = serde_json::from_str(&content).ok()?;

    let raw_name = json.get("name").and_then(|v| v.as_str()).unwrap_or(id);
    let name = resolve_locale_msg(ext_dir, raw_name);
    let version = json.get("version").and_then(|v| v.as_str()).unwrap_or("1.0.0").to_string();
    let raw_desc = json.get("description").and_then(|v| v.as_str()).unwrap_or("");
    let description = resolve_locale_msg(ext_dir, raw_desc);

    let mut permissions = Vec::new();
    if let Some(arr) = json.get("permissions").and_then(|v| v.as_array()) {
        for p in arr {
            if let Some(s) = p.as_str() {
                permissions.push(s.to_string());
            }
        }
    }
    if let Some(arr) = json.get("host_permissions").and_then(|v| v.as_array()) {
        for p in arr {
            if let Some(s) = p.as_str() {
                permissions.push(s.to_string());
            }
        }
    }

    let popup_path = json
        .get("action")
        .and_then(|a| a.get("default_popup"))
        .or_else(|| json.get("browser_action").and_then(|a| a.get("default_popup")))
        .or_else(|| json.get("page_action").and_then(|a| a.get("default_popup")))
        .and_then(|v| v.as_str())
        .map(|s| s.trim_start_matches('/').to_string());

    let options_path = json
        .get("options_ui")
        .and_then(|o| o.get("page"))
        .or_else(|| json.get("options_page"))
        .and_then(|v| v.as_str())
        .map(|s| s.trim_start_matches('/').to_string());

    let prefs_map = load_all_prefs();
    let ext_prefs = prefs_map.get(id).cloned().unwrap_or_default();
    let shortcuts_map = load_all_shortcuts();
    let ext_shortcuts = shortcuts_map.get(id);

    let mut commands = Vec::new();
    let activate_shortcut = ext_shortcuts
        .and_then(|m| m.get("_execute_action"))
        .cloned()
        .unwrap_or_default();
    commands.push(ExtensionCommand {
        name: "_execute_action".to_string(),
        shortcut: activate_shortcut,
        description: "Activate the extension".to_string(),
    });

    if let Some(cmds_obj) = json.get("commands").and_then(|v| v.as_object()) {
        for (cmd_name, cmd_val) in cmds_obj {
            if cmd_name == "_execute_action" || cmd_name == "_execute_browser_action" {
                continue;
            }
            let default_shortcut = cmd_val
                .get("suggested_key")
                .and_then(|sk| sk.get("windows").or_else(|| sk.get("default")))
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let shortcut = ext_shortcuts
                .and_then(|m| m.get(cmd_name))
                .cloned()
                .unwrap_or(default_shortcut);
            let desc = cmd_val
                .get("description")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            commands.push(ExtensionCommand {
                name: cmd_name.clone(),
                shortcut,
                description: resolve_locale_msg(ext_dir, &desc),
            });
        }
    }

    Some(ExtensionMeta {
        id: id.to_string(),
        name,
        version,
        description,
        enabled,
        permissions,
        path: ext_dir.to_string_lossy().to_string(),
        has_popup: popup_path.is_some(),
        popup_path,
        has_options: options_path.is_some(),
        options_path,
        allow_in_incognito: ext_prefs.allow_in_incognito,
        allow_file_access: ext_prefs.allow_file_access,
        commands,
    })
}

pub fn list_installed_extensions() -> Vec<ExtensionMeta> {
    let mut result = Vec::new();

    for (dir, enabled) in [(get_extensions_dir(), true), (get_disabled_extensions_dir(), false)] {
        if let Ok(entries) = fs::read_dir(&dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.is_dir() {
                    if let Some(id) = path.file_name().and_then(|n| n.to_str()) {
                        if let Some(meta) = parse_manifest(&path, id, enabled) {
                            result.push(meta);
                        }
                    }
                }
            }
        }
    }

    result.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    result
}

fn find_zip_start(bytes: &[u8]) -> Result<usize, String> {
    if bytes.len() >= 12 && &bytes[0..4] == b"Cr24" {
        let version = u32::from_le_bytes([bytes[4], bytes[5], bytes[6], bytes[7]]);
        if version == 3 {
            let header_len = u32::from_le_bytes([bytes[8], bytes[9], bytes[10], bytes[11]]) as usize;
            let zip_offset = 12 + header_len;
            if zip_offset < bytes.len() {
                return Ok(zip_offset);
            }
        } else if version == 2 && bytes.len() >= 16 {
            let pubkey_len = u32::from_le_bytes([bytes[8], bytes[9], bytes[10], bytes[11]]) as usize;
            let sig_len = u32::from_le_bytes([bytes[12], bytes[13], bytes[14], bytes[15]]) as usize;
            let zip_offset = 16 + pubkey_len + sig_len;
            if zip_offset < bytes.len() {
                return Ok(zip_offset);
            }
        }
    }

    // Fallback: scan for PK\x03\x04
    if let Some(pos) = bytes.windows(4).position(|w| w == b"PK\x03\x04") {
        return Ok(pos);
    }

    Err("Downloaded file is not a valid CRX or ZIP archive".to_string())
}

pub fn install_from_webstore(ext_id: &str) -> Result<ExtensionMeta, String> {
    let clean_id = ext_id.trim().to_lowercase();
    if clean_id.len() != 32 || !clean_id.chars().all(|c| c.is_ascii_lowercase()) {
        return Err(format!("Invalid Chrome extension ID: {}", ext_id));
    }

    let crx_url = format!(
        "https://clients2.google.com/service/update2/crx?response=redirect&prodversion=131.0.0.0&acceptformat=crx2,crx3&x=id%3D{}%26uc",
        clean_id
    );

    println!("[Mark Extensions] Downloading CRX for {}...", clean_id);
    let resp = ureq::get(&crx_url)
        .set(
            "User-Agent",
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        )
        .call()
        .map_err(|e| format!("Failed to download extension: {}", e))?;

    let mut bytes = Vec::new();
    resp.into_reader()
        .read_to_end(&mut bytes)
        .map_err(|e| format!("Failed to read CRX stream: {}", e))?;

    if bytes.is_empty() {
        return Err("Empty CRX response from Chrome Web Store".to_string());
    }

    let zip_start = find_zip_start(&bytes)?;
    let zip_slice = &bytes[zip_start..];
    let reader = Cursor::new(zip_slice);
    let mut archive = zip::ZipArchive::new(reader).map_err(|e| format!("Invalid ZIP inside CRX: {}", e))?;

    let target_dir = get_extensions_dir().join(&clean_id);
    if target_dir.exists() {
        let _ = fs::remove_dir_all(&target_dir);
    }
    fs::create_dir_all(&target_dir).map_err(|e| format!("Failed to create extension dir: {}", e))?;

    for i in 0..archive.len() {
        let mut file = archive.by_index(i).map_err(|e| format!("Zip entry error: {}", e))?;
        let out_rel = match file.enclosed_name() {
            Some(p) => p.to_path_buf(),
            None => continue,
        };
        let out_path = target_dir.join(out_rel);

        if file.is_dir() {
            let _ = fs::create_dir_all(&out_path);
        } else {
            if let Some(parent) = out_path.parent() {
                let _ = fs::create_dir_all(parent);
            }
            let mut out_file = fs::File::create(&out_path).map_err(|e| format!("File create error: {}", e))?;
            std::io::copy(&mut file, &mut out_file).map_err(|e| format!("File write error: {}", e))?;
        }
    }

    // Remove disabled copy if present
    let disabled_dir = get_disabled_extensions_dir().join(&clean_id);
    if disabled_dir.exists() {
        let _ = fs::remove_dir_all(&disabled_dir);
    }

    parse_manifest(&target_dir, &clean_id, true)
        .ok_or_else(|| "Extension unpacked, but manifest.json is missing or invalid".to_string())
}

pub fn toggle_extension(ext_id: &str, enable: bool) -> Result<bool, String> {
    let enabled_dir = get_extensions_dir().join(ext_id);
    let disabled_dir = get_disabled_extensions_dir().join(ext_id);

    let res = if enable {
        if enabled_dir.exists() {
            Ok(true)
        } else if disabled_dir.exists() {
            fs::rename(&disabled_dir, &enabled_dir).map_err(|e| format!("Enable failed: {}", e))?;
            Ok(true)
        } else {
            Err("Extension not found on disk".to_string())
        }
    } else if disabled_dir.exists() {
        Ok(false)
    } else if enabled_dir.exists() {
        fs::rename(&enabled_dir, &disabled_dir).map_err(|e| format!("Disable failed: {}", e))?;
        Ok(false)
    } else {
        Err("Extension not found on disk".to_string())
    };
    if res.is_ok() {
        let _ = sync_incognito_extensions_dir();
    }
    res
}

pub fn set_extension_option(ext_id: &str, option: &str, enable: bool) -> Result<(), String> {
    let mut all = load_all_prefs();
    let entry = all.entry(ext_id.to_string()).or_default();
    match option {
        "allowInIncognito" => entry.allow_in_incognito = enable,
        "allowFileAccess" => entry.allow_file_access = enable,
        _ => return Err(format!("Unknown extension option: {}", option)),
    }
    save_all_prefs(&all)?;
    let _ = sync_incognito_extensions_dir();
    Ok(())
}

pub fn remove_extension(ext_id: &str) -> Result<(), String> {
    let enabled_dir = get_extensions_dir().join(ext_id);
    let disabled_dir = get_disabled_extensions_dir().join(ext_id);
    if enabled_dir.exists() {
        fs::remove_dir_all(&enabled_dir).map_err(|e| format!("Remove failed: {}", e))?;
    }
    if disabled_dir.exists() {
        fs::remove_dir_all(&disabled_dir).map_err(|e| format!("Remove failed: {}", e))?;
    }
    let mut all = load_all_prefs();
    if all.remove(ext_id).is_some() {
        let _ = save_all_prefs(&all);
    }
    let _ = sync_incognito_extensions_dir();
    Ok(())
}
