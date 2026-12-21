use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
struct SitePrefsFile {
    #[serde(default)]
    zoom_by_host: HashMap<String, f64>,
    #[serde(default)]
    permissions_by_origin: HashMap<String, HashMap<String, String>>,
}

pub struct SitePrefsState {
    zoom_by_host: HashMap<String, f64>,
    permissions_by_origin: HashMap<String, HashMap<String, String>>,
}

fn get_prefs_path() -> PathBuf {
    let local_app_data = std::env::var("LOCALAPPDATA").unwrap_or_else(|_| ".".to_string());
    let dir = PathBuf::from(local_app_data).join("MarkBrowser");
    let _ = fs::create_dir_all(&dir);
    dir.join("site_prefs.json")
}

pub fn extract_host(url: &str) -> String {
    let trimmed = url.trim();
    if trimmed.is_empty() || trimmed.starts_with("about:") || trimmed.starts_with("mark:") {
        return String::new();
    }
    let after_scheme = trimmed
        .split_once("://")
        .map(|(_, rest)| rest)
        .unwrap_or(trimmed);
    let authority = after_scheme
        .split(['/', '?', '#'])
        .next()
        .unwrap_or("");
    let host_port = authority.rsplit('@').next().unwrap_or(authority);
    let host = if host_port.starts_with('[') {
        host_port
            .split(']')
            .next()
            .unwrap_or(host_port)
            .trim_start_matches('[')
    } else {
        host_port.split(':').next().unwrap_or(host_port)
    };
    host.to_ascii_lowercase()
}

pub fn extract_origin(url: &str) -> String {
    let trimmed = url.trim();
    if let Some((scheme, rest)) = trimmed.split_once("://") {
        let authority = rest.split(['/', '?', '#']).next().unwrap_or("");
        if !authority.is_empty() {
            return format!("{}://{}", scheme.to_ascii_lowercase(), authority.to_ascii_lowercase());
        }
    }
    extract_host(url)
}

impl SitePrefsState {
    pub fn load() -> Self {
        if let Ok(raw) = fs::read_to_string(get_prefs_path()) {
            if let Ok(parsed) = serde_json::from_str::<SitePrefsFile>(&raw) {
                return Self {
                    zoom_by_host: parsed.zoom_by_host,
                    permissions_by_origin: parsed.permissions_by_origin,
                };
            }
        }
        Self {
            zoom_by_host: HashMap::new(),
            permissions_by_origin: HashMap::new(),
        }
    }

    fn save(&self) {
        let data = SitePrefsFile {
            zoom_by_host: self.zoom_by_host.clone(),
            permissions_by_origin: self.permissions_by_origin.clone(),
        };
        if let Ok(json) = serde_json::to_string_pretty(&data) {
            let _ = fs::write(get_prefs_path(), json);
        }
    }

    pub fn get_zoom(&self, url: &str) -> f64 {
        let host = extract_host(url);
        if host.is_empty() {
            return 1.0;
        }
        *self.zoom_by_host.get(&host).unwrap_or(&1.0)
    }

    pub fn set_zoom(&mut self, url: &str, factor: f64) -> f64 {
        let clamped = (factor.clamp(0.25, 5.0) * 100.0).round() / 100.0;
        let host = extract_host(url);
        if !host.is_empty() {
            if (clamped - 1.0).abs() < 0.005 {
                self.zoom_by_host.remove(&host);
            } else {
                self.zoom_by_host.insert(host, clamped);
            }
            self.save();
        }
        clamped
    }

    pub fn get_permission(&self, url: &str, kind: &str) -> String {
        let origin = extract_origin(url);
        if origin.is_empty() {
            return "ask".to_string();
        }
        self.permissions_by_origin
            .get(&origin)
            .and_then(|m| m.get(kind))
            .cloned()
            .unwrap_or_else(|| "ask".to_string())
    }

    pub fn set_permission(&mut self, url: &str, kind: &str, state: &str) {
        let origin = extract_origin(url);
        if origin.is_empty() {
            return;
        }
        let norm = match state {
            "allow" | "deny" => state,
            _ => "ask",
        };
        if norm == "ask" {
            if let Some(map) = self.permissions_by_origin.get_mut(&origin) {
                map.remove(kind);
                if map.is_empty() {
                    self.permissions_by_origin.remove(&origin);
                }
            }
        } else {
            self.permissions_by_origin
                .entry(origin)
                .or_default()
                .insert(kind.to_string(), norm.to_string());
        }
        self.save();
    }

    pub fn get_site_info(&self, url: &str, cert_valid: bool) -> serde_json::Value {
        let host = extract_host(url);
        let origin = extract_origin(url);
        let is_https = url.trim().to_ascii_lowercase().starts_with("https://");
        let is_internal = url.is_empty() || url.starts_with("mark:") || url.starts_with("about:");
        let zoom = self.get_zoom(url);

        serde_json::json!({
            "url": url,
            "host": host,
            "origin": origin,
            "isHttps": is_https,
            "isInternal": is_internal,
            "certValid": is_https && cert_valid,
            "zoom": zoom,
            "permissions": {
                "camera": self.get_permission(url, "camera"),
                "microphone": self.get_permission(url, "microphone"),
                "geolocation": self.get_permission(url, "geolocation"),
                "notifications": self.get_permission(url, "notifications"),
                "clipboard": self.get_permission(url, "clipboard"),
            }
        })
    }

    pub fn get_all_site_prefs_json(&self) -> serde_json::Value {
        serde_json::json!({
            "zoomByHost": self.zoom_by_host,
            "permissionsByOrigin": self.permissions_by_origin,
        })
    }

    pub fn clear_all_permissions(&mut self) {
        self.permissions_by_origin.clear();
        self.save();
    }

    pub fn reset_host_zoom(&mut self, host: &str) {
        let key = host.trim().to_ascii_lowercase();
        self.zoom_by_host.remove(&key);
        self.save();
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BrowserPrefs {
    #[serde(default = "default_true")]
    pub password_autosave: bool,
    #[serde(default = "default_true")]
    pub general_autofill: bool,
    #[serde(default)]
    pub auto_dark_mode: bool,
    #[serde(default = "default_true")]
    pub tab_sleeping_enabled: bool,
    #[serde(default)]
    pub update_repo: String,
}

fn default_true() -> bool {
    true
}

impl Default for BrowserPrefs {
    fn default() -> Self {
        Self {
            password_autosave: true,
            general_autofill: true,
            auto_dark_mode: false,
            tab_sleeping_enabled: true,
            update_repo: String::new(),
        }
    }
}

fn get_browser_prefs_path() -> PathBuf {
    let local_app_data = std::env::var("LOCALAPPDATA").unwrap_or_else(|_| ".".to_string());
    let dir = PathBuf::from(local_app_data).join("MarkBrowser");
    let _ = fs::create_dir_all(&dir);
    dir.join("browser_prefs.json")
}

impl BrowserPrefs {
    pub fn load() -> Self {
        if let Ok(raw) = fs::read_to_string(get_browser_prefs_path()) {
            if let Ok(parsed) = serde_json::from_str::<BrowserPrefs>(&raw) {
                return parsed;
            }
        }
        Self::default()
    }

    pub fn save(&self) {
        if let Ok(json) = serde_json::to_string_pretty(self) {
            let _ = fs::write(get_browser_prefs_path(), json);
        }
    }
}

