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
    #[serde(rename = "canResume", default)]
    pub can_resume: bool,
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
        if item.state == "interrupted" && item.url.starts_with("http") {
            if let Some((_, partial_len)) = find_partial_download_file(&item.save_path) {
                item.can_resume = true;
                item.received_bytes = partial_len;
                item.file_exists = false;
            } else {
                item.can_resume = false;
            }
        } else {
            item.can_resume = false;
        }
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

fn encode_base64(bytes: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity((bytes.len() + 2) / 3 * 4);
    for chunk in bytes.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let n = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((n >> 18) & 63) as usize] as char);
        out.push(TABLE[((n >> 12) & 63) as usize] as char);
        if chunk.len() > 1 {
            out.push(TABLE[((n >> 6) & 63) as usize] as char);
        } else {
            out.push('=');
        }
        if chunk.len() > 2 {
            out.push(TABLE[(n & 63) as usize] as char);
        } else {
            out.push('=');
        }
    }
    out
}

/// Fetches a remote http/https PDF through Rust (bypasses browser CORS in PDF Studio).
pub fn fetch_remote_pdf_base64(url: &str) -> Result<(String, String), String> {
    let trimmed = url.trim();
    if !(trimmed.starts_with("http://") || trimmed.starts_with("https://")) {
        return Err("Only http/https URLs are supported".to_string());
    }
    let agent = ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_secs(15))
        .timeout_read(Duration::from_secs(60))
        .build();

    let resp = agent
        .get(trimmed)
        .set(
            "User-Agent",
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        )
        .set("Accept", "application/pdf,*/*")
        .call()
        .map_err(|e| match e {
            ureq::Error::Status(code, _) => format!("Server returned HTTP {}", code),
            ureq::Error::Transport(t) => format!("Network error: {}", t),
        })?;

    let content_type = resp.header("Content-Type").unwrap_or("").to_ascii_lowercase();
    let content_disp = resp.header("Content-Disposition").unwrap_or("").to_string();
    let max_bytes: u64 = 60 * 1024 * 1024;
    let mut bytes = Vec::new();
    resp.into_reader()
        .take(max_bytes + 1)
        .read_to_end(&mut bytes)
        .map_err(|e| format!("Failed to read PDF stream: {}", e))?;

    if bytes.len() as u64 > max_bytes {
        return Err("PDF is larger than 60 MB limit".to_string());
    }
    if bytes.is_empty() {
        return Err("Remote PDF response was empty".to_string());
    }
    // Check PDF magic header (%PDF-) or reject obvious HTML error/login pages
    let is_pdf_magic = bytes.len() >= 5 && &bytes[0..5] == b"%PDF-";
    if !is_pdf_magic && content_type.contains("text/html") {
        return Err("Server returned a webpage instead of a PDF (may require sign-in)".to_string());
    }

    let suggested_name = parse_content_disposition_filename(&content_disp).unwrap_or_default();
    Ok((encode_base64(&bytes), suggested_name))
}

fn decode_base64(input: &str) -> Result<Vec<u8>, String> {
    let mut out = Vec::with_capacity(input.len() * 3 / 4);
    let mut buf: u32 = 0;
    let mut bits: u8 = 0;
    for b in input.bytes() {
        let val = match b {
            b'A'..=b'Z' => b - b'A',
            b'a'..=b'z' => b - b'a' + 26,
            b'0'..=b'9' => b - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            b'=' => break,
            b' ' | b'\n' | b'\r' | b'\t' => continue,
            _ => return Err("Invalid base64 data".to_string()),
        };
        buf = (buf << 6) | (val as u32);
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push(((buf >> bits) & 0xFF) as u8);
        }
    }
    Ok(out)
}

/// Saves raw bytes (base64-encoded from UI shell, e.g. PDF Studio export) directly to disk
/// via Mark's native Downloads folder or Save As dialog, returning the completed record.
pub fn save_bytes_download(
    file_name: &str,
    base64_data: &str,
    ask_save: bool,
) -> Result<Option<DownloadItemRecord>, String> {
    let bytes = decode_base64(base64_data)?;
    if bytes.is_empty() {
        return Err("PDF data is empty".to_string());
    }

    let safe_name = if file_name.trim().is_empty() {
        "document.pdf".to_string()
    } else {
        let s = sanitize_filename(file_name.trim());
        if s.is_empty() {
            "document.pdf".to_string()
        } else if s.to_ascii_lowercase().ends_with(".pdf") {
            s
        } else {
            format!("{}.pdf", s)
        }
    };

    let suggested = resolve_safe_download_path(Path::new(&safe_name), "", "", "application/pdf");
    let suggested_str = suggested.to_string_lossy().to_string();

    let final_path = if ask_save {
        match prompt_save_file_dialog(&suggested) {
            Some(chosen) => {
                release_download_path(&suggested_str);
                reserve_download_path(&chosen);
                chosen
            }
            None => {
                release_download_path(&suggested_str);
                return Ok(None);
            }
        }
    } else {
        suggested
    };

    let final_str = final_path.to_string_lossy().to_string();
    let write_res = fs::write(&final_path, &bytes);
    release_download_path(&final_str);
    write_res.map_err(|e| format!("Failed to save file: {}", e))?;

    let final_file_name = final_path
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or(&safe_name)
        .to_string();
    let now = now_millis();
    let size = bytes.len() as i64;
    Ok(Some(DownloadItemRecord {
        id: format!("dl-pdf-{}-{}", std::process::id(), now),
        file_name: final_file_name,
        received_bytes: size,
        total_bytes: size,
        state: "completed".to_string(),
        is_paused: false,
        speed: 0.0,
        save_path: final_str,
        url: "mark://pdf".to_string(),
        start_time: now,
        completed_at: Some(now),
        file_exists: true,
        can_resume: false,
    }))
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

pub fn find_partial_download_file(save_path: &str) -> Option<(PathBuf, i64)> {
    let trimmed = save_path.trim();
    if trimmed.is_empty() {
        return None;
    }
    let path = PathBuf::from(trimmed);
    if let Ok(meta) = fs::metadata(&path) {
        if meta.is_file() && meta.len() > 0 {
            return Some((path, meta.len() as i64));
        }
    }
    let cr_str = if trimmed.to_ascii_lowercase().ends_with(".crdownload") {
        trimmed.to_string()
    } else {
        format!("{}.crdownload", trimmed)
    };
    let cr_path = PathBuf::from(cr_str);
    if let Ok(meta) = fs::metadata(&cr_path) {
        if meta.is_file() && meta.len() > 0 {
            return Some((cr_path, meta.len() as i64));
        }
    }
    None
}

/// Locates an existing partial file (including WebView2 `.crdownload`) and, when possible,
/// promotes `.crdownload` to its final path so resuming continues seamlessly into the target file.
pub fn prepare_resume_target(save_path: &str) -> Option<(PathBuf, i64)> {
    let (partial_path, len) = find_partial_download_file(save_path)?;
    let partial_str = partial_path.to_string_lossy().to_string();
    if partial_str.to_ascii_lowercase().ends_with(".crdownload") {
        let stripped = &partial_str[..partial_str.len() - ".crdownload".len()];
        if !stripped.is_empty() {
            let target = PathBuf::from(stripped);
            if !target.exists() && fs::rename(&partial_path, &target).is_ok() {
                return Some((target, len));
            }
        }
    }
    Some((partial_path, len))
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
    resume_offset: i64,
    known_total_bytes: i64,
    cancel_flag: Arc<AtomicBool>,
    pause_flag: Arc<AtomicBool>,
    on_progress: FProgress,
    on_done: FDone,
) where
    FProgress: Fn(DownloadItemRecord) + Send + 'static,
    FDone: Fn(DownloadItemRecord) + Send + 'static,
{
    use std::io::{Seek, SeekFrom};

    std::thread::spawn(move || {
        const UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
        const MAX_RETRIES: u32 = 15;
        const STABLE_BYTES_TO_RESET_RETRY: i64 = 256 * 1024;

        let start_ms = now_millis();
        let is_resuming_initial = resume_offset > 0 && override_path.is_some();
        let agent = ureq::AgentBuilder::new()
            .timeout_connect(Duration::from_secs(20))
            .timeout_read(Duration::from_secs(90))
            .redirects(10)
            .build();

        let make_request = |offset: i64| -> Result<ureq::Response, ureq::Error> {
            let mut req = agent
                .get(&url)
                .set("User-Agent", UA)
                .set("Accept-Encoding", "identity");
            if offset > 0 {
                req = req.set("Range", &format!("bytes={}-", offset));
            }
            req.call()
        };

        let parse_content_range_total = |resp: &ureq::Response| -> Option<i64> {
            let cr = resp.header("Content-Range")?;
            let total_str = cr.rsplit('/').next()?.trim();
            if total_str == "*" {
                return None;
            }
            total_str.parse::<i64>().ok().filter(|&v| v > 0)
        };

        let first_offset = if is_resuming_initial { resume_offset } else { 0 };
        let mut initial_resp_res = make_request(first_offset);
        let mut resume_already_done = false;
        let mut started_from_offset = first_offset;

        // Handle HTTP 416 Range Not Satisfiable (either already complete or stale range)
        if is_resuming_initial {
            if let Err(ureq::Error::Status(416, ref err_resp)) = initial_resp_res {
                if let Some(cr_total) = parse_content_range_total(err_resp) {
                    if resume_offset >= cr_total {
                        resume_already_done = true;
                    }
                }
                if !resume_already_done {
                    eprintln!("[Mark Downloads] HTTP 416 resuming {} at {}; retrying from byte 0", url, resume_offset);
                    started_from_offset = 0;
                    initial_resp_res = make_request(0);
                }
            }
        }

        if resume_already_done {
            let save_path = override_path.unwrap();
            let save_path_str = save_path.to_string_lossy().to_string();
            let file_name = save_path
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or("download")
                .to_string();
            let final_size = fs::metadata(&save_path)
                .map(|m| m.len() as i64)
                .unwrap_or(resume_offset);
            release_download_path(&save_path_str);
            on_done(DownloadItemRecord {
                id,
                file_name,
                received_bytes: final_size,
                total_bytes: final_size.max(known_total_bytes),
                state: "completed".to_string(),
                is_paused: false,
                speed: 0.0,
                save_path: save_path_str,
                url,
                start_time: start_ms,
                completed_at: Some(now_millis()),
                file_exists: true,
                can_resume: false,
            });
            return;
        }

        let initial_resp = match initial_resp_res {
            Ok(r) => r,
            Err(e) => {
                let saved_partial_path = override_path
                    .as_ref()
                    .map(|p| p.to_string_lossy().to_string())
                    .unwrap_or_default();
                if let Some(ref p) = override_path {
                    release_download_path(&p.to_string_lossy());
                }
                if cancel_flag.load(Ordering::Relaxed) {
                    on_done(DownloadItemRecord {
                        id,
                        file_name: "download".to_string(),
                        received_bytes: 0,
                        total_bytes: known_total_bytes,
                        state: "cancelled".to_string(),
                        is_paused: false,
                        speed: 0.0,
                        save_path: String::new(),
                        url,
                        start_time: start_ms,
                        completed_at: Some(now_millis()),
                        file_exists: false,
                        can_resume: false,
                    });
                    return;
                }
                if is_resuming_initial {
                    let fname = Path::new(&saved_partial_path)
                        .file_name()
                        .and_then(|s| s.to_str())
                        .unwrap_or("download")
                        .to_string();
                    let still_has_partial = find_partial_download_file(&saved_partial_path).is_some();
                    eprintln!("[Mark Downloads] Resume download failed ({}): {}", url, e);
                    on_done(DownloadItemRecord {
                        id,
                        file_name: fname,
                        received_bytes: resume_offset,
                        total_bytes: known_total_bytes,
                        state: "interrupted".to_string(),
                        is_paused: false,
                        speed: 0.0,
                        save_path: saved_partial_path,
                        url,
                        start_time: start_ms,
                        completed_at: Some(now_millis()),
                        file_exists: false,
                        can_resume: still_has_partial,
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
                    can_resume: false,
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
                can_resume: false,
            });
            return;
        }

        let initial_status = initial_resp.status();
        let resumed_accepted = started_from_offset > 0 && initial_status == 206;
        let content_disp = initial_resp.header("Content-Disposition").unwrap_or("").to_string();
        let mime = initial_resp.header("Content-Type").unwrap_or("").to_string();
        let mut total_bytes: i64 = if resumed_accepted {
            parse_content_range_total(&initial_resp)
                .or_else(|| {
                    initial_resp
                        .header("Content-Length")
                        .and_then(|v| v.parse::<i64>().ok())
                        .filter(|&cl| cl > 0)
                        .map(|cl| started_from_offset + cl)
                })
                .unwrap_or(known_total_bytes)
                .max(0)
        } else {
            let cl = initial_resp
                .header("Content-Length")
                .and_then(|v| v.parse::<i64>().ok())
                .unwrap_or(0)
                .max(0);
            if cl > 0 {
                cl
            } else {
                parse_content_range_total(&initial_resp).unwrap_or(known_total_bytes)
            }
        };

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

        let mut received: i64 = if resumed_accepted { started_from_offset } else { 0 };
        let open_res = if resumed_accepted {
            fs::OpenOptions::new()
                .read(true)
                .write(true)
                .create(true)
                .open(&save_path)
                .and_then(|mut f| {
                    f.seek(SeekFrom::Start(received as u64))?;
                    Ok(f)
                })
        } else {
            fs::File::create(&save_path)
        };

        let mut out_file = match open_res {
            Ok(f) => f,
            Err(e) => {
                release_download_path(&save_path_str);
                eprintln!("[Mark Downloads] Failed to open file {:?}: {}", save_path, e);
                let still_has_partial = find_partial_download_file(&save_path_str).is_some();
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
                    can_resume: still_has_partial,
                });
                return;
            }
        };

        on_progress(DownloadItemRecord {
            id: id.clone(),
            file_name: file_name.clone(),
            received_bytes: received,
            total_bytes,
            state: "progressing".to_string(),
            is_paused: false,
            speed: 0.0,
            save_path: save_path_str.clone(),
            url: url.clone(),
            start_time: start_ms,
            completed_at: None,
            file_exists: false,
            can_resume: false,
        });

        let mut reader = initial_resp.into_reader();
        let mut buf = vec![0u8; 256 * 1024];
        let mut retries: u32 = 0;
        let mut bytes_since_reconnect: i64 = 0;
        let mut speed_window_start = Instant::now();
        let mut speed_window_bytes: i64 = 0;
        let mut last_emit = Instant::now();

        let sleep_interruptible = |total_ms: u64, cancel: &AtomicBool| -> bool {
            let mut waited = 0u64;
            while waited < total_ms {
                if cancel.load(Ordering::Relaxed) {
                    return true;
                }
                let step = (total_ms - waited).min(100);
                std::thread::sleep(Duration::from_millis(step));
                waited += step;
            }
            cancel.load(Ordering::Relaxed)
        };

        // Reconnect using HTTP Range from exact byte offset `received`
        let try_reconnect = |out_file: &mut fs::File,
                             received: &mut i64,
                             total_bytes: &mut i64,
                             retries: &mut u32|
         -> Result<Box<dyn Read + Send + Sync>, String> {
            loop {
                if cancel_flag.load(Ordering::Relaxed) {
                    return Err("cancelled".to_string());
                }
                while pause_flag.load(Ordering::Relaxed) && !cancel_flag.load(Ordering::Relaxed) {
                    std::thread::sleep(Duration::from_millis(120));
                }
                if cancel_flag.load(Ordering::Relaxed) {
                    return Err("cancelled".to_string());
                }
                if *retries >= MAX_RETRIES {
                    return Err(format!(
                        "Stream stopped after {} retries ({} / {} bytes)",
                        MAX_RETRIES, *received, *total_bytes
                    ));
                }
                *retries += 1;
                let backoff_secs = (1u64 << (*retries - 1).min(4)).min(15);
                eprintln!(
                    "[Mark Downloads] Reconnecting {} at byte {} (attempt {}/{}, wait {}s)",
                    file_name, *received, *retries, MAX_RETRIES, backoff_secs
                );
                if sleep_interruptible(backoff_secs * 1000, &cancel_flag) {
                    return Err("cancelled".to_string());
                }

                match make_request(*received) {
                    Ok(resp) => {
                        let status = resp.status();
                        if *received > 0 && status == 206 {
                            if let Some(cr_total) = parse_content_range_total(&resp) {
                                *total_bytes = cr_total;
                            }
                            let _ = out_file.flush();
                            let _ = out_file.seek(SeekFrom::Start(*received as u64));
                            return Ok(resp.into_reader());
                        } else if status == 200 {
                            // Server ignored Range header; restart cleanly from byte 0
                            if *received > 0 {
                                let _ = out_file.set_len(0);
                                let _ = out_file.seek(SeekFrom::Start(0));
                                *received = 0;
                            }
                            if let Some(cl) = resp
                                .header("Content-Length")
                                .and_then(|v| v.parse::<i64>().ok())
                                .filter(|&v| v > 0)
                            {
                                *total_bytes = cl;
                            }
                            return Ok(resp.into_reader());
                        } else {
                            eprintln!("[Mark Downloads] Unexpected resume HTTP {}", status);
                        }
                    }
                    Err(e) => {
                        eprintln!("[Mark Downloads] Resume request failed: {}", e);
                    }
                }
            }
        };

        let mut interrupted_err: Option<String> = None;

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
                    can_resume: false,
                });
                return;
            }

            if pause_flag.load(Ordering::Relaxed) {
                let _ = out_file.flush();
                let paused_at = Instant::now();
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
                    can_resume: false,
                });
                while pause_flag.load(Ordering::Relaxed) && !cancel_flag.load(Ordering::Relaxed) {
                    std::thread::sleep(Duration::from_millis(120));
                }
                if cancel_flag.load(Ordering::Relaxed) {
                    continue;
                }
                // If paused long enough that the remote server may have closed the idle socket,
                // proactively reconnect with HTTP Range at `received`.
                if paused_at.elapsed() >= Duration::from_secs(10) && received > 0 {
                    retries = 0;
                    match try_reconnect(&mut out_file, &mut received, &mut total_bytes, &mut retries) {
                        Ok(new_reader) => {
                            reader = new_reader;
                            bytes_since_reconnect = 0;
                        }
                        Err(e) if e == "cancelled" => continue,
                        Err(e) => {
                            interrupted_err = Some(e);
                            break;
                        }
                    }
                }
                speed_window_start = Instant::now();
                speed_window_bytes = 0;
                last_emit = Instant::now();
                continue;
            }

            match reader.read(&mut buf) {
                Ok(0) => {
                    // If Content-Length is known and we haven't received all bytes yet,
                    // the stream ended prematurely — resume automatically via Range!
                    if total_bytes > 0 && received < total_bytes {
                        eprintln!(
                            "[Mark Downloads] Premature EOF on {} at {}/{} bytes; resuming...",
                            file_name, received, total_bytes
                        );
                        match try_reconnect(&mut out_file, &mut received, &mut total_bytes, &mut retries) {
                            Ok(new_reader) => {
                                reader = new_reader;
                                bytes_since_reconnect = 0;
                                speed_window_start = Instant::now();
                                speed_window_bytes = 0;
                                continue;
                            }
                            Err(e) if e == "cancelled" => continue,
                            Err(e) => {
                                interrupted_err = Some(e);
                                break;
                            }
                        }
                    }
                    break;
                }
                Ok(n) => {
                    if let Err(e) = out_file.write_all(&buf[..n]) {
                        interrupted_err = Some(format!("Write error: {}", e));
                        break;
                    }
                    received += n as i64;
                    bytes_since_reconnect += n as i64;
                    speed_window_bytes += n as i64;
                    if bytes_since_reconnect >= STABLE_BYTES_TO_RESET_RETRY {
                        retries = 0;
                    }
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
                            can_resume: false,
                        });
                    }
                }
                Err(e) => {
                    eprintln!(
                        "[Mark Downloads] Read error on {} at {}/{} bytes: {}; resuming...",
                        file_name, received, total_bytes, e
                    );
                    match try_reconnect(&mut out_file, &mut received, &mut total_bytes, &mut retries) {
                        Ok(new_reader) => {
                            reader = new_reader;
                            bytes_since_reconnect = 0;
                            speed_window_start = Instant::now();
                            speed_window_bytes = 0;
                            continue;
                        }
                        Err(re) if re == "cancelled" => continue,
                        Err(re) => {
                            interrupted_err = Some(re);
                            break;
                        }
                    }
                }
            }
        }

        let _ = out_file.flush();
        drop(out_file);
        release_download_path(&save_path_str);

        if let Some(err) = interrupted_err {
            eprintln!("[Mark Downloads] Download interrupted ({}): {}", file_name, err);
            let can_resume = url.starts_with("http") && find_partial_download_file(&save_path_str).is_some();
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
                can_resume,
            });
        } else {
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
                can_resume: false,
            });
        }
    });
}
