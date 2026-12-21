use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

static ACTIVE_SAVE_PATHS: OnceLock<Mutex<HashSet<String>>> = OnceLock::new();

fn active_paths() -> &'static Mutex<HashSet<String>> {
    ACTIVE_SAVE_PATHS.get_or_init(|| Mutex::new(HashSet::new()))
}

pub fn release_download_path(save_path: &str) {
    if save_path.trim().is_empty() {
        return;
    }
    let key = save_path.to_ascii_lowercase();
    if let Ok(mut set) = active_paths().lock() {
        set.remove(&key);
    }
}

pub fn reserve_download_path(save_path: &Path) {
    let key = save_path.to_string_lossy().to_ascii_lowercase();
    if !key.is_empty() {
        if let Ok(mut set) = active_paths().lock() {
            set.insert(key);
        }
    }
}

fn get_prefs_file_path() -> PathBuf {
    let local_app_data = std::env::var("LOCALAPPDATA").unwrap_or_else(|_| ".".to_string());
    let dir = PathBuf::from(local_app_data).join("MarkBrowser");
    let _ = fs::create_dir_all(&dir);
    dir.join("download_prefs.json")
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
struct DownloadPrefsFile {
    #[serde(default)]
    ask_save_path: bool,
}

pub fn load_ask_save_path() -> bool {
    let Ok(raw) = fs::read_to_string(get_prefs_file_path()) else {
        return false;
    };
    serde_json::from_str::<DownloadPrefsFile>(&raw)
        .map(|p| p.ask_save_path)
        .unwrap_or(false)
}

pub fn save_ask_save_path(ask: bool) {
    let prefs = DownloadPrefsFile { ask_save_path: ask };
    if let Ok(json) = serde_json::to_string_pretty(&prefs) {
        let _ = fs::write(get_prefs_file_path(), json);
    }
}

/// Opens a native Windows Save As dialog pre-filled with `default_path`.
/// Returns `Some(chosen_path)` if confirmed, or `None` if the user cancelled.
pub fn prompt_save_file_dialog(default_path: &Path) -> Option<PathBuf> {
    use windows::core::{HSTRING, PWSTR};
    use windows::Win32::System::Com::{CoCreateInstance, CoTaskMemFree, CLSCTX_INPROC_SERVER};
    use windows::Win32::UI::Shell::{
        FileSaveDialog, IFileSaveDialog, IShellItem, SHCreateItemFromParsingName,
        SIGDN_FILESYSPATH,
    };

    unsafe {
        let dialog: IFileSaveDialog =
            CoCreateInstance(&FileSaveDialog, None, CLSCTX_INPROC_SERVER).ok()?;
        if let Some(parent) = default_path.parent() {
            let folder_h = HSTRING::from(parent.to_string_lossy().as_ref());
            if let Ok(folder_item) =
                SHCreateItemFromParsingName::<_, _, IShellItem>(&folder_h, None)
            {
                let _ = dialog.SetFolder(&folder_item);
            }
        }
        if let Some(fname) = default_path.file_name().and_then(|s| s.to_str()) {
            let name_h = HSTRING::from(fname);
            let _ = dialog.SetFileName(&name_h);
        }
        let _ = dialog.SetTitle(&HSTRING::from("Save Download As"));
        if dialog.Show(None).is_err() {
            return None;
        }
        let result_item = dialog.GetResult().ok()?;
        let pw: PWSTR = result_item.GetDisplayName(SIGDN_FILESYSPATH).ok()?;
        let chosen = pw.to_string().ok();
        CoTaskMemFree(Some(pw.0 as *const core::ffi::c_void));
        chosen.filter(|s| !s.trim().is_empty()).map(PathBuf::from)
    }
}

fn is_windows_reserved_name(stem: &str) -> bool {
    let up = stem.to_ascii_uppercase();
    matches!(
        up.as_str(),
        "CON" | "PRN" | "AUX" | "NUL"
            | "COM1" | "COM2" | "COM3" | "COM4" | "COM5" | "COM6" | "COM7" | "COM8" | "COM9"
            | "LPT1" | "LPT2" | "LPT3" | "LPT4" | "LPT5" | "LPT6" | "LPT7" | "LPT8" | "LPT9"
    )
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DownloadItemRecord {
    pub id: String,
    #[serde(rename = "fileName")]
    pub file_name: String,
    #[serde(rename = "receivedBytes")]
    pub received_bytes: i64,
    #[serde(rename = "totalBytes")]
    pub total_bytes: i64,
    pub state: String, // "progressing" | "completed" | "cancelled" | "interrupted" | "paused"
    #[serde(rename = "isPaused")]
    pub is_paused: bool,
    pub speed: f64,
    #[serde(rename = "savePath")]
    pub save_path: String,
    pub url: String,
    #[serde(rename = "startTime")]
    pub start_time: u64,
    #[serde(rename = "completedAt")]
    pub completed_at: Option<u64>,
    #[serde(rename = "fileExists")]
    pub file_exists: bool,
}

pub fn now_millis() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

pub fn get_downloads_dir() -> PathBuf {
    let base = std::env::var("USERPROFILE")
        .or_else(|_| std::env::var("HOME"))
        .unwrap_or_else(|_| ".".to_string());
    let dir = PathBuf::from(base).join("Downloads");
    let _ = fs::create_dir_all(&dir);
    dir
}

fn get_history_file_path() -> PathBuf {
    let local_app_data = std::env::var("LOCALAPPDATA").unwrap_or_else(|_| ".".to_string());
    let dir = PathBuf::from(local_app_data).join("MarkBrowser");
    let _ = fs::create_dir_all(&dir);
    dir.join("downloads_history.json")
}

pub fn load_history() -> Vec<DownloadItemRecord> {
    let path = get_history_file_path();
    let Ok(content) = fs::read_to_string(&path) else {
        return Vec::new();
    };
    let Ok(mut list) = serde_json::from_str::<Vec<DownloadItemRecord>>(&content) else {
        return Vec::new();
    };
    for item in &mut list {
        item.file_exists = !item.save_path.is_empty() && Path::new(&item.save_path).exists();
    }
    list
}

pub fn save_history(list: &[DownloadItemRecord]) {
    let path = get_history_file_path();
    if let Ok(json) = serde_json::to_string_pretty(list) {
        let _ = fs::write(path, json);
    }
}

fn parse_content_disposition_filename(header: &str) -> Option<String> {
    if header.trim().is_empty() {
        return None;
    }
    // Check RFC 5987 filename*=UTF-8''...
    for part in header.split(';') {
        let trimmed = part.trim();
        let lower = trimmed.to_ascii_lowercase();
        if lower.starts_with("filename*=") {
            let val = trimmed[10..].trim().trim_matches('"');
            let encoded = if let Some(idx) = val.find("''") {
                &val[idx + 2..]
            } else {
                val
            };
            let decoded = percent_decode(encoded);
            if !decoded.trim().is_empty() {
                return Some(decoded);
            }
        }
    }
    // Check filename="..." or filename=...
    for part in header.split(';') {
        let trimmed = part.trim();
        let lower = trimmed.to_ascii_lowercase();
        if lower.starts_with("filename=") {
            let val = trimmed[9..].trim().trim_matches('"').trim_matches('\'');
            if !val.is_empty() {
                return Some(percent_decode(val));
            }
        }
    }
    None
}

fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let (Some(h), Some(l)) = (hex_val(bytes[i + 1]), hex_val(bytes[i + 2])) {
                out.push((h << 4) | l);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).to_string()
}

fn hex_val(b: u8) -> Option<u8> {
    match b {
        b'0'..=b'9' => Some(b - b'0'),
        b'a'..=b'f' => Some(b - b'a' + 10),
        b'A'..=b'F' => Some(b - b'A' + 10),
        _ => None,
    }
}

fn ext_from_mime(mime: &str) -> Option<&'static str> {
    let m = mime.split(';').next().unwrap_or("").trim().to_ascii_lowercase();
    match m.as_str() {
        "video/mp4" => Some("mp4"),
        "video/x-matroska" => Some("mkv"),
        "video/webm" => Some("webm"),
        "video/quicktime" => Some("mov"),
        "video/x-msvideo" => Some("avi"),
        "audio/mpeg" => Some("mp3"),
        "audio/mp4" => Some("m4a"),
        "audio/wav" => Some("wav"),
        "audio/ogg" => Some("ogg"),
        "audio/flac" => Some("flac"),
        "application/pdf" => Some("pdf"),
        "application/zip" => Some("zip"),
        "application/x-zip-compressed" => Some("zip"),
        "application/x-rar-compressed" | "application/vnd.rar" => Some("rar"),
        "application/x-7z-compressed" => Some("7z"),
        "application/gzip" => Some("gz"),
        "image/png" => Some("png"),
        "image/jpeg" => Some("jpg"),
        "image/webp" => Some("webp"),
        "image/gif" => Some("gif"),
        "image/svg+xml" => Some("svg"),
        "text/plain" => Some("txt"),
        "application/json" => Some("json"),
        _ => None,
    }
}

fn sanitize_filename(raw: &str) -> String {
    let cleaned: String = raw
        .chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '_',
            c if c.is_control() => '_',
            _ => c,
        })
        .collect();
    cleaned.trim().trim_matches('.').to_string()
}

pub fn resolve_safe_download_path(
    proposed_path: &Path,
    uri: &str,
    content_disposition: &str,
    mime_type: &str,
) -> PathBuf {
    let downloads_dir = get_downloads_dir();

    let proposed_name = proposed_path
        .file_name()
        .and_then(|s| s.to_str())
        .map(|s| s.to_string())
        .unwrap_or_default();

    let disp_name = parse_content_disposition_filename(content_disposition);
    let url_tail = uri
        .split('#')
        .next()
        .unwrap_or(uri)
        .split('?')
        .next()
        .unwrap_or(uri)
        .rsplit('/')
        .next()
        .unwrap_or("")
        .to_string();

    let raw_name = if let Some(dn) = disp_name {
        dn
    } else if !proposed_name.is_empty() && proposed_name.chars().count() <= 140 {
        proposed_name
    } else if !url_tail.is_empty() && url_tail.chars().count() <= 100 {
        percent_decode(&url_tail)
    } else if !proposed_name.is_empty() {
        proposed_name
    } else {
        "download".to_string()
    };

    let sanitized = sanitize_filename(&raw_name);
    let sanitized = if sanitized.is_empty() {
        "download".to_string()
    } else {
        sanitized
    };

    let temp_p = Path::new(&sanitized);
    let mut stem = temp_p
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("download")
        .to_string();
    let mut ext = temp_p
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_string();

    if ext.is_empty() || ext.chars().count() > 12 {
        if let Some(inferred) = ext_from_mime(mime_type) {
            ext = inferred.to_string();
        } else if ext.chars().count() > 12 {
            ext.clear();
        }
    }

    // Clamp overly long token/URL filenames (e.g., 1000+ char googleusercontent CDN paths)
    // so NTFS 255-char component limit and Windows MAX_PATH never reject the download.
    if stem.chars().count() > 80 {
        let short_prefix: String = stem.chars().take(36).collect();
        stem = if uri.contains("video-downloads.googleusercontent.com") {
            format!("video_{}", short_prefix)
        } else {
            format!("file_{}", short_prefix)
        };
    }
    stem = stem.trim().trim_end_matches('.').to_string();
    if stem.is_empty() {
        stem = "download".to_string();
    }
    if is_windows_reserved_name(&stem) {
        stem = format!("_{}", stem);
    }

    let make_candidate = |suffix: Option<usize>| -> PathBuf {
        let file = match (suffix, ext.is_empty()) {
            (None, true) => stem.clone(),
            (None, false) => format!("{}.{}", stem, ext),
            (Some(n), true) => format!("{} ({})", stem, n),
            (Some(n), false) => format!("{} ({}).{}", stem, n, ext),
        };
        downloads_dir.join(file)
    };

    // Atomically reserve the path across parallel downloads, also checking .crdownload partials
    if let Ok(mut reserved) = active_paths().lock() {
        for suffix in std::iter::once(None).chain((1..1000).map(Some)) {
            let candidate = make_candidate(suffix);
            let crdownload = PathBuf::from(format!("{}.crdownload", candidate.display()));
            let key = candidate.to_string_lossy().to_ascii_lowercase();
            if !candidate.exists() && !crdownload.exists() && !reserved.contains(&key) {
                reserved.insert(key);
                return candidate;
            }
        }
        let fallback = make_candidate(Some(now_millis() as usize));
        reserved.insert(fallback.to_string_lossy().to_ascii_lowercase());
        return fallback;
    }

    make_candidate(Some(now_millis() as usize))
}

pub fn erase_partial_download_files(save_path: &str) {
    if save_path.trim().is_empty() {
        return;
    }
    let path = PathBuf::from(save_path);
    let crdownload = PathBuf::from(format!("{}.crdownload", save_path));
    let _ = fs::remove_file(&path);
    let _ = fs::remove_file(&crdownload);

    // WebView2 releases the .crdownload file handle asynchronously after Cancel(),
    // so retry deletion briefly on a background thread.
    std::thread::spawn(move || {
        for delay_ms in [150u64, 350u64, 800u64] {
            std::thread::sleep(std::time::Duration::from_millis(delay_ms));
            let _ = fs::remove_file(&crdownload);
            let _ = fs::remove_file(&path);
        }
    });
}

pub fn open_downloads_folder() -> String {
    let dir = get_downloads_dir();
    let dir_str = dir.to_string_lossy().to_string();
    let _ = std::process::Command::new("explorer.exe")
        .arg(&dir_str)
        .spawn();
    dir_str
}

pub fn show_in_folder(save_path: &str) -> bool {
    let p = Path::new(save_path);
    if p.exists() {
        let _ = std::process::Command::new("explorer.exe")
            .arg(format!("/select,{}", save_path))
            .spawn();
        true
    } else {
        open_downloads_folder();
        false
    }
}

pub fn open_downloaded_file(save_path: &str) -> String {
    let p = Path::new(save_path);
    if !p.exists() {
        return "File no longer exists on disk".to_string();
    }
    use std::os::windows::process::CommandExt;
    let _ = std::process::Command::new("cmd")
        .args(["/C", "start", "", save_path])
        .creation_flags(0x08000000)
        .spawn();
    String::new()
}

pub fn start_direct_download<FProgress, FDone>(
    id: String,
    url: String,
    override_path: Option<PathBuf>,
    cancel_flag: Arc<AtomicBool>,
    pause_flag: Arc<AtomicBool>,
    on_progress: FProgress,
    on_done: FDone,
) where
    FProgress: Fn(DownloadItemRecord) + Send + 'static,
    FDone: Fn(DownloadItemRecord) + Send + 'static,
{
    std::thread::spawn(move || {
        let start_ms = now_millis();
        let agent = ureq::AgentBuilder::new()
            .timeout_connect(Duration::from_secs(15))
            .timeout_read(Duration::from_secs(60))
            .redirects(10)
            .build();

        let resp = match agent
            .get(&url)
            .set(
                "User-Agent",
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
            )
            .call()
        {
            Ok(r) => r,
            Err(e) => {
                if let Some(ref p) = override_path {
                    release_download_path(&p.to_string_lossy());
                }
                if cancel_flag.load(Ordering::Relaxed) {
                    on_done(DownloadItemRecord {
                        id,
                        file_name: "download".to_string(),
                        received_bytes: 0,
                        total_bytes: 0,
                        state: "cancelled".to_string(),
                        is_paused: false,
                        speed: 0.0,
                        save_path: String::new(),
                        url,
                        start_time: start_ms,
                        completed_at: Some(now_millis()),
                        file_exists: false,
                    });
                    return;
                }
                let err_path = resolve_safe_download_path(Path::new(""), &url, "", "");
                let err_path_str = err_path.to_string_lossy().to_string();
                release_download_path(&err_path_str);
                let fname = err_path
                    .file_name()
                    .and_then(|s| s.to_str())
                    .unwrap_or("download")
                    .to_string();
                eprintln!("[Mark Downloads] Direct download failed ({}): {}", url, e);
                on_done(DownloadItemRecord {
                    id,
                    file_name: fname,
                    received_bytes: 0,
                    total_bytes: 0,
                    state: "interrupted".to_string(),
                    is_paused: false,
                    speed: 0.0,
                    save_path: err_path_str,
                    url,
                    start_time: start_ms,
                    completed_at: Some(now_millis()),
                    file_exists: false,
                });
                return;
            }
        };

        if cancel_flag.load(Ordering::Relaxed) {
            if let Some(ref p) = override_path {
                release_download_path(&p.to_string_lossy());
            }
            on_done(DownloadItemRecord {
                id,
                file_name: "download".to_string(),
                received_bytes: 0,
                total_bytes: 0,
                state: "cancelled".to_string(),
                is_paused: false,
                speed: 0.0,
                save_path: String::new(),
                url,
                start_time: start_ms,
                completed_at: Some(now_millis()),
                file_exists: false,
            });
            return;
        }

        let content_disp = resp.header("Content-Disposition").unwrap_or("").to_string();
        let mime = resp.header("Content-Type").unwrap_or("").to_string();
        let total_bytes: i64 = resp
            .header("Content-Length")
            .and_then(|v| v.parse::<i64>().ok())
            .unwrap_or(0)
            .max(0);

        let save_path = match override_path {
            Some(chosen) => chosen,
            None => resolve_safe_download_path(Path::new(""), &url, &content_disp, &mime),
        };
        let file_name = save_path
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("download")
            .to_string();
        let save_path_str = save_path.to_string_lossy().to_string();

        let mut out_file = match fs::File::create(&save_path) {
            Ok(f) => f,
            Err(e) => {
                release_download_path(&save_path_str);
                eprintln!("[Mark Downloads] Failed to create file {:?}: {}", save_path, e);
                on_done(DownloadItemRecord {
                    id,
                    file_name,
                    received_bytes: 0,
                    total_bytes,
                    state: "interrupted".to_string(),
                    is_paused: false,
                    speed: 0.0,
                    save_path: save_path_str,
                    url,
                    start_time: start_ms,
                    completed_at: Some(now_millis()),
                    file_exists: false,
                });
                return;
            }
        };

        on_progress(DownloadItemRecord {
            id: id.clone(),
            file_name: file_name.clone(),
            received_bytes: 0,
            total_bytes,
            state: "progressing".to_string(),
            is_paused: false,
            speed: 0.0,
            save_path: save_path_str.clone(),
            url: url.clone(),
            start_time: start_ms,
            completed_at: None,
            file_exists: false,
        });

        let mut reader = resp.into_reader();
        let mut buf = [0u8; 64 * 1024];
        let mut received: i64 = 0;
        let mut speed_window_start = Instant::now();
        let mut speed_window_bytes: i64 = 0;
        let mut last_emit = Instant::now();

        loop {
            if cancel_flag.load(Ordering::Relaxed) {
                drop(out_file);
                let _ = fs::remove_file(&save_path);
                release_download_path(&save_path_str);
                on_done(DownloadItemRecord {
                    id,
                    file_name,
                    received_bytes: received,
                    total_bytes,
                    state: "cancelled".to_string(),
                    is_paused: false,
                    speed: 0.0,
                    save_path: save_path_str,
                    url,
                    start_time: start_ms,
                    completed_at: Some(now_millis()),
                    file_exists: false,
                });
                return;
            }

            if pause_flag.load(Ordering::Relaxed) {
                on_progress(DownloadItemRecord {
                    id: id.clone(),
                    file_name: file_name.clone(),
                    received_bytes: received,
                    total_bytes,
                    state: "paused".to_string(),
                    is_paused: true,
                    speed: 0.0,
                    save_path: save_path_str.clone(),
                    url: url.clone(),
                    start_time: start_ms,
                    completed_at: None,
                    file_exists: false,
                });
                while pause_flag.load(Ordering::Relaxed) && !cancel_flag.load(Ordering::Relaxed) {
                    std::thread::sleep(Duration::from_millis(120));
                }
                if cancel_flag.load(Ordering::Relaxed) {
                    continue;
                }
                speed_window_start = Instant::now();
                speed_window_bytes = 0;
                last_emit = Instant::now();
                continue;
            }

            match reader.read(&mut buf) {
                Ok(0) => break,
                Ok(n) => {
                    if let Err(e) = out_file.write_all(&buf[..n]) {
                        drop(out_file);
                        release_download_path(&save_path_str);
                        eprintln!("[Mark Downloads] Write error: {}", e);
                        on_done(DownloadItemRecord {
                            id,
                            file_name,
                            received_bytes: received,
                            total_bytes,
                            state: "interrupted".to_string(),
                            is_paused: false,
                            speed: 0.0,
                            save_path: save_path_str,
                            url,
                            start_time: start_ms,
                            completed_at: Some(now_millis()),
                            file_exists: false,
                        });
                        return;
                    }
                    received += n as i64;
                    speed_window_bytes += n as i64;
                    if last_emit.elapsed().as_millis() >= 200 {
                        let secs = speed_window_start.elapsed().as_secs_f64().max(0.1);
                        let speed = speed_window_bytes as f64 / secs;
                        if secs >= 2.0 {
                            speed_window_start = Instant::now();
                            speed_window_bytes = 0;
                        }
                        last_emit = Instant::now();
                        on_progress(DownloadItemRecord {
                            id: id.clone(),
                            file_name: file_name.clone(),
                            received_bytes: received,
                            total_bytes,
                            state: "progressing".to_string(),
                            is_paused: false,
                            speed,
                            save_path: save_path_str.clone(),
                            url: url.clone(),
                            start_time: start_ms,
                            completed_at: None,
                            file_exists: false,
                        });
                    }
                }
                Err(e) => {
                    drop(out_file);
                    release_download_path(&save_path_str);
                    eprintln!("[Mark Downloads] Read error: {}", e);
                    on_done(DownloadItemRecord {
                        id,
                        file_name,
                        received_bytes: received,
                        total_bytes,
                        state: "interrupted".to_string(),
                        is_paused: false,
                        speed: 0.0,
                        save_path: save_path_str,
                        url,
                        start_time: start_ms,
                        completed_at: Some(now_millis()),
                        file_exists: false,
                    });
                    return;
                }
            }
        }

        let _ = out_file.flush();
        drop(out_file);
        release_download_path(&save_path_str);
        on_done(DownloadItemRecord {
            id,
            file_name,
            received_bytes: received,
            total_bytes: if total_bytes > 0 { total_bytes } else { received },
            state: "completed".to_string(),
            is_paused: false,
            speed: 0.0,
            save_path: save_path_str,
            url,
            start_time: start_ms,
            completed_at: Some(now_millis()),
            file_exists: true,
        });
    });
}
