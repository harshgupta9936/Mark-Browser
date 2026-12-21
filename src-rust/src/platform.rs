use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct SessionStateFile {
    #[serde(default)]
    pub clean_exit: bool,
    #[serde(default)]
    pub tabs: Vec<serde_json::Value>,
    #[serde(default)]
    pub active_tab_id: Option<String>,
    #[serde(default)]
    pub updated_at: u64,
}

fn session_state_path() -> PathBuf {
    let local_app_data = std::env::var("LOCALAPPDATA").unwrap_or_else(|_| ".".to_string());
    let dir = PathBuf::from(local_app_data).join("MarkBrowser");
    let _ = fs::create_dir_all(&dir);
    dir.join("session_state.json")
}

pub fn init_crash_recovery_check() -> Option<SessionStateFile> {
    let path = session_state_path();
    let recovered = if let Ok(raw) = fs::read_to_string(&path) {
        if let Ok(state) = serde_json::from_str::<SessionStateFile>(&raw) {
            let has_web_tab = state.tabs.iter().any(|t| {
                t.get("url")
                    .and_then(|u| u.as_str())
                    .map(|s| !s.is_empty() && !s.starts_with("about:") && !s.starts_with("mark:"))
                    .unwrap_or(false)
            });
            if !state.clean_exit && has_web_tab {
                Some(state)
            } else {
                None
            }
        } else {
            None
        }
    } else {
        None
    };

    // Mark session active (unclean until Exit/CloseRequested sets clean_exit = true)
    let running = SessionStateFile {
        clean_exit: false,
        tabs: Vec::new(),
        active_tab_id: None,
        updated_at: crate::downloads::now_millis(),
    };
    if let Ok(json) = serde_json::to_string_pretty(&running) {
        let _ = fs::write(&path, json);
    }
    recovered
}

pub fn save_active_session(tabs: Vec<serde_json::Value>, active_tab_id: Option<String>) {
    let path = session_state_path();
    let state = SessionStateFile {
        clean_exit: false,
        tabs,
        active_tab_id,
        updated_at: crate::downloads::now_millis(),
    };
    if let Ok(json) = serde_json::to_string_pretty(&state) {
        let _ = fs::write(path, json);
    }
}

pub fn mark_clean_exit() {
    let path = session_state_path();
    let mut state = if let Ok(raw) = fs::read_to_string(&path) {
        serde_json::from_str::<SessionStateFile>(&raw).unwrap_or_default()
    } else {
        SessionStateFile::default()
    };
    state.clean_exit = true;
    state.updated_at = crate::downloads::now_millis();
    if let Ok(json) = serde_json::to_string_pretty(&state) {
        let _ = fs::write(path, json);
    }
}

fn reg_set_sz(subkey: &str, name: Option<&str>, val: &str) -> Result<(), String> {
    use windows::core::HSTRING;
    use windows::Win32::System::Registry::{
        RegCreateKeyExW, RegCloseKey, RegSetValueExW, HKEY, HKEY_CURRENT_USER, KEY_WRITE,
        REG_OPTION_NON_VOLATILE, REG_SZ,
    };

    unsafe {
        let mut hkey = HKEY::default();
        let sub_h = HSTRING::from(subkey);
        let status = RegCreateKeyExW(
            HKEY_CURRENT_USER,
            &sub_h,
            Some(0),
            None,
            REG_OPTION_NON_VOLATILE,
            KEY_WRITE,
            None,
            &mut hkey,
            None,
        );
        if status.is_err() {
            return Err(format!("RegCreateKeyExW failed for {}: {:?}", subkey, status));
        }

        let wide: Vec<u16> = val.encode_utf16().chain(std::iter::once(0)).collect();
        let bytes = std::slice::from_raw_parts(wide.as_ptr() as *const u8, wide.len() * 2);
        let name_h = name.map(HSTRING::from);
        let res = match &name_h {
            Some(nh) => RegSetValueExW(hkey, nh, Some(0), REG_SZ, Some(bytes)),
            None => RegSetValueExW(hkey, None, Some(0), REG_SZ, Some(bytes)),
        };
        let _ = RegCloseKey(hkey);
        if res.is_err() {
            return Err(format!("RegSetValueExW failed for {}: {:?}", subkey, res));
        }
    }
    Ok(())
}

pub fn register_default_browser(exe: &Path) -> Result<(), String> {
    let raw_exe = exe.to_string_lossy();
    let clean_exe = raw_exe.strip_prefix(r"\\?\").unwrap_or(&raw_exe);
    let command = format!("\"{}\" --url \"%1\"", clean_exe);
    let icon = format!("\"{}\",0", clean_exe);

    reg_set_sz(r"Software\Classes\MarkHTML", None, "Mark Browser Document")?;
    reg_set_sz(r"Software\Classes\MarkHTML", Some("URL Protocol"), "")?;
    reg_set_sz(r"Software\Classes\MarkHTML\DefaultIcon", None, &icon)?;
    reg_set_sz(r"Software\Classes\MarkHTML\shell\open\command", None, &command)?;

    let cap = r"Software\Clients\StartMenuInternet\MarkBrowser";
    reg_set_sz(cap, None, "Mark Browser")?;
    reg_set_sz(&format!(r"{}\DefaultIcon", cap), None, &icon)?;
    reg_set_sz(&format!(r"{}\shell\open\command", cap), None, &format!("\"{}\"", clean_exe))?;
    reg_set_sz(
        &format!(r"{}\Capabilities", cap),
        Some("ApplicationName"),
        "Mark Browser",
    )?;
    reg_set_sz(
        &format!(r"{}\Capabilities", cap),
        Some("ApplicationDescription"),
        "AI-Native Chromium Browser built with Rust",
    )?;
    reg_set_sz(
        &format!(r"{}\Capabilities", cap),
        Some("ApplicationIcon"),
        &icon,
    )?;
    reg_set_sz(
        &format!(r"{}\Capabilities\URLAssociations", cap),
        Some("http"),
        "MarkHTML",
    )?;
    reg_set_sz(
        &format!(r"{}\Capabilities\URLAssociations", cap),
        Some("https"),
        "MarkHTML",
    )?;
    reg_set_sz(
        &format!(r"{}\Capabilities\FileAssociations", cap),
        Some(".htm"),
        "MarkHTML",
    )?;
    reg_set_sz(
        &format!(r"{}\Capabilities\FileAssociations", cap),
        Some(".html"),
        "MarkHTML",
    )?;
    reg_set_sz(
        &format!(r"{}\Capabilities\FileAssociations", cap),
        Some(".pdf"),
        "MarkHTML",
    )?;
    reg_set_sz(
        r"Software\RegisteredApplications",
        Some("MarkBrowser"),
        r"Software\Clients\StartMenuInternet\MarkBrowser\Capabilities",
    )?;
    Ok(())
}

pub fn is_default_browser() -> bool {
    use windows::core::HSTRING;
    use windows::Win32::System::Registry::{
        RegCloseKey, RegOpenKeyExW, RegQueryValueExW, HKEY, HKEY_CURRENT_USER, KEY_READ, REG_SZ,
    };

    unsafe {
        let mut hkey = HKEY::default();
        let sub = HSTRING::from(
            r"Software\Microsoft\Windows\Shell\Associations\UrlAssociations\https\UserChoice",
        );
        if RegOpenKeyExW(HKEY_CURRENT_USER, &sub, Some(0), KEY_READ, &mut hkey).is_err() {
            return false;
        }
        let val_name = HSTRING::from("ProgId");
        let mut ty = REG_SZ;
        let mut buf = [0u16; 128];
        let mut len = (buf.len() * 2) as u32;
        let ok = RegQueryValueExW(
            hkey,
            &val_name,
            None,
            Some(&mut ty),
            Some(buf.as_mut_ptr() as *mut u8),
            Some(&mut len),
        )
        .is_ok();
        let _ = RegCloseKey(hkey);
        if ok && len >= 2 {
            let units = (len as usize / 2).saturating_sub(1);
            let s = String::from_utf16_lossy(&buf[..units]);
            return s == "MarkHTML";
        }
    }
    false
}

pub fn open_default_apps_settings(exe: &Path) -> Result<(), String> {
    register_default_browser(exe)?;
    use std::os::windows::process::CommandExt;
    let _ = std::process::Command::new("cmd")
        .args([
            "/C",
            "start",
            "",
            "ms-settings:defaultapps?registeredAppUser=MarkBrowser",
        ])
        .creation_flags(0x08000000)
        .spawn();
    Ok(())
}

pub fn create_pwa_shortcut(exe: &Path, url: &str, title: &str) -> Result<PathBuf, String> {
    use windows::core::{Interface, HSTRING, PCWSTR};
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, IPersistFile, CLSCTX_INPROC_SERVER,
        COINIT_APARTMENTTHREADED,
    };
    use windows::Win32::UI::Shell::{IShellLinkW, ShellLink};

    let raw_exe = exe.to_string_lossy();
    let clean_exe = raw_exe.strip_prefix(r"\\?\").unwrap_or(&raw_exe);

    let safe_title: String = title
        .chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '_',
            c if c.is_control() => ' ',
            _ => c,
        })
        .collect::<String>()
        .trim()
        .chars()
        .take(48)
        .collect();
    let safe_title = if safe_title.is_empty() {
        "Mark App".to_string()
    } else {
        safe_title
    };

    let user_profile = std::env::var("USERPROFILE").unwrap_or_else(|_| ".".to_string());
    let desktop_dir = PathBuf::from(user_profile).join("Desktop");
    let _ = fs::create_dir_all(&desktop_dir);
    let lnk_path = desktop_dir.join(format!("{}.lnk", safe_title));

    let args = format!(
        "--app=\"{}\" --app-title=\"{}\"",
        url.replace('"', ""),
        safe_title.replace('"', "")
    );

    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)
            .map_err(|e| format!("ShellLink create error: {:?}", e))?;
        link.SetPath(&HSTRING::from(clean_exe))
            .map_err(|e| format!("SetPath error: {:?}", e))?;
        link.SetArguments(&HSTRING::from(args.as_str()))
            .map_err(|e| format!("SetArguments error: {:?}", e))?;
        link.SetDescription(&HSTRING::from(format!("{} (Mark App)", safe_title).as_str()))
            .map_err(|e| format!("SetDescription error: {:?}", e))?;
        link.SetIconLocation(&HSTRING::from(clean_exe), 0)
            .map_err(|e| format!("SetIconLocation error: {:?}", e))?;

        let persist: IPersistFile = link.cast().map_err(|e| format!("IPersistFile cast: {:?}", e))?;
        let path_h = HSTRING::from(lnk_path.to_string_lossy().as_ref());
        persist
            .Save(PCWSTR::from_raw(path_h.as_ptr()), true)
            .map_err(|e| format!("Shortcut save error: {:?}", e))?;
    }

    Ok(lnk_path)
}

