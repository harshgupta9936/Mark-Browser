#![windows_subsystem = "windows"]

mod ai;
mod downloads;
mod extensions;
mod platform;
mod shields;
mod site_prefs;

use std::borrow::Cow;
use std::cell::RefCell;
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::rc::Rc;
use tao::{
    event::{ElementState, Event, MouseButton, StartCause, WindowEvent},
    event_loop::{ControlFlow, EventLoopBuilder},
    platform::windows::WindowExtWindows,
    window::WindowBuilder,
};
use wry::{
    http::{header::CONTENT_TYPE, Request, Response},
    NewWindowResponse, PageLoadEvent, Rect, WebView, WebViewBuilder, WebViewBuilderExtWindows,
    WebViewExtWindows,
};
use windows_sys::Win32::Graphics::Gdi::{
    CombineRgn, CreateRectRgn, CreateRoundRectRgn, CreateSolidBrush, DeleteObject,
    GetMonitorInfoW, MonitorFromWindow, SetWindowRgn, MONITORINFO, MONITOR_DEFAULTTONEAREST,
    RGN_DIFF, RGN_OR,
};
use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
use windows_sys::Win32::UI::WindowsAndMessaging::{
    GetWindowLongW, GetWindowPlacement, LoadIconW, SendMessageW, SetClassLongPtrW, SetWindowLongW,
    SetWindowPlacement, SetWindowPos, GCLP_HBRBACKGROUND, GWL_EXSTYLE, GWL_STYLE, HWND_TOP,
    ICON_BIG, ICON_SMALL, SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOOWNERZORDER,
    SWP_NOSIZE, SWP_NOZORDER, SWP_SHOWWINDOW, WINDOWPLACEMENT, WM_SETICON, WS_CAPTION,
    WS_EX_CLIENTEDGE, WS_EX_DLGMODALFRAME, WS_EX_STATICEDGE, WS_EX_WINDOWEDGE, WS_MAXIMIZE,
    WS_MAXIMIZEBOX, WS_MINIMIZEBOX, WS_POPUP, WS_SYSMENU, WS_THICKFRAME, WS_VISIBLE,
};
use webview2_com::Microsoft::Web::WebView2::Win32::{
    ICoreWebView2, ICoreWebView2CookieList, ICoreWebView2CookieManager,
    ICoreWebView2DownloadOperation, ICoreWebView2Environment, ICoreWebView2Profile2,
    ICoreWebView2Profile3, ICoreWebView2Profile5, ICoreWebView2Profile6, ICoreWebView2Profile7,
    ICoreWebView2Settings4, ICoreWebView2Settings5, ICoreWebView2_13, ICoreWebView2_16, ICoreWebView2_19,
    ICoreWebView2_3, ICoreWebView2_4, ICoreWebView2_7, ICoreWebView2_8,
    COREWEBVIEW2_BROWSING_DATA_KINDS,
    COREWEBVIEW2_BROWSING_DATA_KINDS_ALL_DOM_STORAGE,
    COREWEBVIEW2_BROWSING_DATA_KINDS_BROWSING_HISTORY,
    COREWEBVIEW2_BROWSING_DATA_KINDS_CACHE_STORAGE, COREWEBVIEW2_BROWSING_DATA_KINDS_COOKIES,
    COREWEBVIEW2_BROWSING_DATA_KINDS_DISK_CACHE,
    COREWEBVIEW2_BROWSING_DATA_KINDS_DOWNLOAD_HISTORY,
    COREWEBVIEW2_DOWNLOAD_INTERRUPT_REASON, COREWEBVIEW2_DOWNLOAD_INTERRUPT_REASON_USER_CANCELED,
    COREWEBVIEW2_DOWNLOAD_INTERRUPT_REASON_USER_PAUSED, COREWEBVIEW2_DOWNLOAD_STATE,
    COREWEBVIEW2_DOWNLOAD_STATE_COMPLETED, COREWEBVIEW2_DOWNLOAD_STATE_INTERRUPTED,
    COREWEBVIEW2_DOWNLOAD_STATE_IN_PROGRESS, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW,
    COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL, COREWEBVIEW2_PERMISSION_KIND_CAMERA,
    COREWEBVIEW2_PERMISSION_KIND_CLIPBOARD_READ, COREWEBVIEW2_PERMISSION_KIND_GEOLOCATION,
    COREWEBVIEW2_PERMISSION_KIND_MICROPHONE, COREWEBVIEW2_PERMISSION_KIND_NOTIFICATIONS,
    COREWEBVIEW2_PERMISSION_STATE_ALLOW, COREWEBVIEW2_PERMISSION_STATE_DEFAULT,
    COREWEBVIEW2_PERMISSION_STATE_DENY, COREWEBVIEW2_PRINT_DIALOG_KIND_BROWSER,
    COREWEBVIEW2_TRACKING_PREVENTION_LEVEL_BALANCED, COREWEBVIEW2_TRACKING_PREVENTION_LEVEL_NONE,
    COREWEBVIEW2_TRACKING_PREVENTION_LEVEL_STRICT, COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL,
    COREWEBVIEW2_WEB_RESOURCE_CONTEXT_DOCUMENT, COREWEBVIEW2_WEB_RESOURCE_CONTEXT_IMAGE,
    COREWEBVIEW2_WEB_RESOURCE_CONTEXT_MEDIA, COREWEBVIEW2_WEB_RESOURCE_CONTEXT_SCRIPT,
    COREWEBVIEW2_WEB_RESOURCE_CONTEXT_STYLESHEET,
    COREWEBVIEW2_WEB_RESOURCE_CONTEXT_XML_HTTP_REQUEST,
};
use webview2_com::{
    take_pwstr, BrowserExtensionEnableCompletedHandler, BrowserExtensionRemoveCompletedHandler,
    BytesReceivedChangedEventHandler, CallDevToolsProtocolMethodCompletedHandler,
    ClearBrowsingDataCompletedHandler, DownloadStartingEventHandler, GetCookiesCompletedHandler,
    HistoryChangedEventHandler, IsDocumentPlayingAudioChangedEventHandler,
    NavigationCompletedEventHandler, NavigationStartingEventHandler,
    PermissionRequestedEventHandler, PrintToPdfCompletedHandler,
    ProfileAddBrowserExtensionCompletedHandler, ProfileGetBrowserExtensionsCompletedHandler,
    StateChangedEventHandler, TrySuspendCompletedHandler, WebResourceRequestedEventHandler,
    ZoomFactorChangedEventHandler,
};
use windows::core::{Interface, HSTRING, PWSTR};

#[derive(serde::Deserialize, Debug, Clone)]
struct OverlayRect {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
    #[serde(default)]
    radius: Option<f64>,
}

#[derive(serde::Deserialize, Debug, Clone)]
struct LayoutPane {
    #[serde(rename = "tabId")]
    tab_id: String,
    url: String,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
    visible: bool,
    #[serde(default)]
    focused: bool,
}

#[derive(Debug)]
enum UserEvent {
    Minimize,
    Maximize,
    Close,
    ForceClose,
    GetWindowState,
    Navigate { tab_id: String, url: String },
    SwitchTab { tab_id: String, url: String },
    PaneFocused { tab_id: String },
    GlobalPointerDown,
    CloseTab { tab_id: String },
    SetTabMuted { tab_id: String, muted: bool },
    SetContentBounds { x: f64, y: f64, width: f64, height: f64 },
    SetContentVisible(bool),
    SetLayout(Vec<LayoutPane>),
    SetOverlay { active: bool, rects: Vec<OverlayRect> },
    GoBack { tab_id: Option<String> },
    GoForward { tab_id: Option<String> },
    MouseBack { tab_id: String },
    MouseForward { tab_id: String },
    HistoryChanged { tab_id: String },
    ReturnToHome { tab_id: String },
    Reload { tab_id: Option<String> },
    OpenNewTab(String),
    TitleChanged { tab_id: String, title: String },
    LoadingChanged { tab_id: String, url: String, is_loading: bool },
    ThemeColorChanged { tab_id: String, color: String },
    InstallExtension { ext_id: String },
    ExtensionInstallResult { ext_id: String, result: Result<extensions::ExtensionMeta, String> },
    GetExtensions,
    ToggleExtension { ext_id: String, enable: bool },
    SetExtensionOption { ext_id: String, option: String, enable: bool },
    RemoveExtension { ext_id: String },
    OpenIncognito,
    OpenExtensionPopup { ext_id: String },
    OpenExtensionPopupResolved { ext_id: String, url: String, commands_json: String },
    ResizeExtensionPopup { width: f64, height: f64 },
    CloseExtensionPopup,
    SetExtensionShortcut { ext_id: String, command: String, shortcut: String },
    TriggerExtensionShortcut { shortcut: String },
    SetHydeHidden { hidden: Option<bool> },
    HtmlFullscreenChanged { tab_id: String, is_fullscreen: bool },
    ExecExtensionScript { ext_id: String, files: Vec<String> },
    ToggleShields(bool),
    SetShieldsLevel(String),
    SetShieldsConfig {
        is_enabled: Option<bool>,
        blocking_level: Option<String>,
        is_youtube_shield_enabled: Option<bool>,
        block_third_party_cookies: Option<bool>,
        block_fingerprinting: Option<bool>,
        upgrade_https: Option<bool>,
        send_dnt: Option<bool>,
        send_gpc: Option<bool>,
    },
    GetShieldsStatus,
    AddShieldExclusion(String),
    RemoveShieldExclusion(String),
    ShieldsBlocked { total_blocked: u64, url: String },
    ReloadShieldsRules(String),
    ClearBrowsingData {
        time_range: String,
        history: bool,
        cookies: bool,
        cache: bool,
        downloads: bool,
        keep_logins: bool,
    },
    ClearBrowsingDataDone(bool),
    PrintPage { tab_id: Option<String> },
    SavePageAsPdf { tab_id: Option<String> },
    SavePageAsPdfDone { path: String, success: bool },
    SetZoom { tab_id: Option<String>, zoom: f64 },
    ZoomDelta { tab_id: Option<String>, delta: f64 },
    ZoomFactorChanged { tab_id: String, zoom: f64 },
    NavigationSecurityUpdate { tab_id: String, url: String, cert_valid: bool },
    GetSiteInfo { url: String },
    SetSitePermission { url: String, kind: String, state: String },
    GetDefaultBrowserStatus,
    SetDefaultBrowser,
    GetCrashRecovery,
    SaveSessionTabs { tabs: Vec<serde_json::Value>, active_tab_id: Option<String> },
    DismissCrashRecovery,
    InstallPageAsApp { url: String, title: String },
    CopyToClipboard(String),
    ReadClipboardText { request_id: String },
    FindInPage { text: String, forward: bool, find_next: bool },
    StopFindInPage,
    FoundInPage { active: i32, total: i32 },
    QueryMedia,
    QueryMediaTabResult { request_id: u64, tab_id: String, json: String },
    ExtractTabsText { request_id: String, tab_ids: Vec<String>, script: String },
    ExtractTabTextResult { request_id: String, tab_id: String, json: String },
    GetAskSavePath,
    SetAskSavePath(bool),
    ControlMedia { tab_id: String, script: String },
    TriggerPiP { tab_id: Option<String> },
    GetDownloads,
    StartDownload { url: String },
    SavePdfDownload { request_id: String, file_name: String, base64_data: String },
    FetchRemotePdf { request_id: String, url: String },
    FetchRemotePdfFinished { request_id: String, result: serde_json::Value },
    SearchSelection { text: String },
    PauseDownload { id: String },
    ResumeDownload { id: String },
    ResumeHistoryDownload { id: String, force_restart: bool },
    CancelDownload { id: String },
    CloseTabFromPage { tab_id: String },
    OpenDownloadedFile { path: String },
    ShowDownloadedItemInFolder { path: String },
    OpenDownloadsFolder,
    ClearDownloadHistory,
    RemoveDownloadHistoryItem { id: String },
    WebViewDownloadStarted {
        tab_id: String,
        record: downloads::DownloadItemRecord,
    },
    WebViewDownloadProgress {
        id: String,
        received_bytes: i64,
        total_bytes: i64,
        speed: f64,
    },
    WebViewDownloadStateChanged {
        id: String,
    },
    DirectDownloadProgress(downloads::DownloadItemRecord),
    DirectDownloadComplete(downloads::DownloadItemRecord),
    SuspendIdleTabs,
    TabSuspended { tab_id: String, ok: bool },
    AudioPlayingChanged { tab_id: String, is_playing: bool },
    GetBrowserPrefs,
    SetBrowserPrefs {
        password_autosave: Option<bool>,
        general_autofill: Option<bool>,
        auto_dark_mode: Option<bool>,
        tab_sleeping_enabled: Option<bool>,
        update_repo: Option<String>,
    },
    GetAllSitePrefs,
    ResetSiteZoom { host: String },
    ClearAllSitePermissions,
    CheckForUpdates { repo: String },
    UpdateCheckFinished(serde_json::Value),
    GetAiConfig,
    SaveAiConfig { config: serde_json::Value },
    AiChatRequest { request_id: String, payload: serde_json::Value },
    AiChatFinished { request_id: String, result: serde_json::Value },
    Log(String),
}

#[derive(serde::Deserialize, Debug, Default)]
struct IpcMessage {
    action: String,
    #[serde(default)]
    url: Option<String>,
    #[serde(default)]
    site: Option<String>,
    #[serde(default, rename = "tabId")]
    tab_id: Option<String>,
    #[serde(default, rename = "extId")]
    ext_id: Option<String>,
    #[serde(default)]
    enable: Option<bool>,
    #[serde(default, rename = "forceRestart")]
    force_restart: Option<bool>,
    #[serde(default)]
    option: Option<String>,
    #[serde(default)]
    muted: Option<bool>,
    #[serde(default)]
    level: Option<String>,
    #[serde(default)]
    x: Option<f64>,
    #[serde(default)]
    y: Option<f64>,
    #[serde(default)]
    width: Option<f64>,
    #[serde(default)]
    height: Option<f64>,
    #[serde(default)]
    visible: Option<bool>,
    #[serde(default)]
    active: Option<bool>,
    #[serde(default)]
    rects: Option<Vec<OverlayRect>>,
    #[serde(default)]
    panes: Option<Vec<LayoutPane>>,
    #[serde(default)]
    message: Option<String>,
    #[serde(default)]
    text: Option<String>,
    #[serde(default)]
    color: Option<String>,
    #[serde(default)]
    forward: Option<bool>,
    #[serde(default, rename = "findNext")]
    find_next: Option<bool>,
    #[serde(default)]
    script: Option<String>,
    #[serde(default)]
    id: Option<String>,
    #[serde(default)]
    path: Option<String>,
    #[serde(default)]
    zoom: Option<f64>,
    #[serde(default)]
    delta: Option<f64>,
    #[serde(default)]
    kind: Option<String>,
    #[serde(default)]
    state: Option<String>,
    #[serde(default)]
    command: Option<String>,
    #[serde(default)]
    shortcut: Option<String>,
    #[serde(default)]
    title: Option<String>,
    #[serde(default, rename = "timeRange")]
    time_range: Option<String>,
    #[serde(default)]
    history: Option<bool>,
    #[serde(default)]
    cookies: Option<bool>,
    #[serde(default)]
    cache: Option<bool>,
    #[serde(default)]
    downloads: Option<bool>,
    #[serde(default, rename = "keepLogins")]
    keep_logins: Option<bool>,
    #[serde(default)]
    tabs: Option<Vec<serde_json::Value>>,
    #[serde(default, rename = "activeTabId")]
    active_tab_id: Option<String>,
    #[serde(default, rename = "requestId")]
    request_id: Option<String>,
    #[serde(default, rename = "tabIds")]
    tab_ids: Option<Vec<String>>,
    #[serde(default, rename = "isEnabled")]
    is_enabled: Option<bool>,
    #[serde(default, rename = "blockingLevel")]
    blocking_level: Option<String>,
    #[serde(default, rename = "isYouTubeShieldEnabled")]
    is_youtube_shield_enabled: Option<bool>,
    #[serde(default, rename = "blockThirdPartyCookies")]
    block_third_party_cookies: Option<bool>,
    #[serde(default, rename = "blockFingerprinting")]
    block_fingerprinting: Option<bool>,
    #[serde(default, rename = "upgradeHttps")]
    upgrade_https: Option<bool>,
    #[serde(default, rename = "sendDnt")]
    send_dnt: Option<bool>,
    #[serde(default, rename = "sendGpc")]
    send_gpc: Option<bool>,
    #[serde(default, rename = "passwordAutosave")]
    password_autosave: Option<bool>,
    #[serde(default, rename = "generalAutofill")]
    general_autofill: Option<bool>,
    #[serde(default, rename = "autoDarkMode")]
    auto_dark_mode: Option<bool>,
    #[serde(default, rename = "tabSleepingEnabled")]
    tab_sleeping_enabled: Option<bool>,
    #[serde(default, rename = "updateRepo")]
    update_repo: Option<String>,
    #[serde(default)]
    host: Option<String>,
    #[serde(default)]
    repo: Option<String>,
    #[serde(default)]
    config: Option<serde_json::Value>,
    #[serde(default)]
    payload: Option<serde_json::Value>,
    #[serde(default, rename = "fileName")]
    file_name: Option<String>,
    #[serde(default, rename = "base64Data")]
    base64_data: Option<String>,
}

fn get_mime_type(path: &Path) -> &'static str {
    match path.extension().and_then(|s| s.to_str()) {
        Some("html") => "text/html; charset=utf-8",
        Some("js") | Some("mjs") => "text/javascript; charset=utf-8",
        Some("css") => "text/css; charset=utf-8",
        Some("json") => "application/json",
        Some("png") => "image/png",
        Some("jpg") | Some("jpeg") => "image/jpeg",
        Some("svg") => "image/svg+xml",
        Some("ico") => "image/x-icon",
        Some("woff2") => "font/woff2",
        Some("woff") => "font/woff",
        Some("ttf") => "font/ttf",
        _ => "application/octet-stream",
    }
}

fn escape_js(s: &str) -> String {
    s.replace('\\', "\\\\")
        .replace('\'', "\\'")
        .replace('\n', "\\n")
        .replace('\r', "")
}

unsafe fn launch_via_explorer_com(exe: &Path, args: &str, cwd: &Path) -> windows::core::Result<()> {
    use windows::core::BSTR;
    use windows::Win32::Foundation::HWND;
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, IDispatch, IServiceProvider, CLSCTX_ALL,
        COINIT_APARTMENTTHREADED,
    };
    use windows::Win32::System::Variant::VARIANT;
    use windows::Win32::UI::Shell::{
        IShellBrowser, IShellDispatch2, IShellFolderViewDual, IShellWindows, ShellWindows,
        SID_STopLevelBrowser, SVGIO_BACKGROUND, SWC_DESKTOP, SWFO_NEEDDISPATCH,
    };
    use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

    let _ = unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED) };
    let shell_windows: IShellWindows = unsafe { CoCreateInstance(&ShellWindows, None, CLSCTX_ALL)? };
    let empty = VARIANT::default();
    let mut hwnd = 0i32;
    let disp: IDispatch = unsafe {
        shell_windows.FindWindowSW(&empty, &empty, SWC_DESKTOP, &mut hwnd, SWFO_NEEDDISPATCH)?
    };
    let _ = hwnd;
    let sp: IServiceProvider = disp.cast()?;
    let browser: IShellBrowser = unsafe { sp.QueryService(&SID_STopLevelBrowser)? };
    let view = unsafe { browser.QueryActiveShellView()? };
    let view_disp: IDispatch = unsafe { view.GetItemObject(SVGIO_BACKGROUND)? };
    let folder_view: IShellFolderViewDual = view_disp.cast()?;
    let app_disp = unsafe { folder_view.Application()? };
    let shell: IShellDispatch2 = app_disp.cast()?;

    let raw_exe = exe.to_string_lossy();
    let clean_exe = raw_exe.strip_prefix(r"\\?\").unwrap_or(&raw_exe);
    let raw_cwd = cwd.to_string_lossy();
    let clean_cwd = raw_cwd.strip_prefix(r"\\?\").unwrap_or(&raw_cwd);

    let file_bstr = BSTR::from(clean_exe);
    let args_v = VARIANT::from(BSTR::from(args));
    let dir_v = VARIANT::from(BSTR::from(clean_cwd));
    let op_v = VARIANT::from(BSTR::from("open"));
    let show_v = VARIANT::from(SW_SHOWNORMAL.0);
    let _ = HWND::default();

    unsafe { shell.ShellExecute(&file_bstr, &args_v, &dir_v, &op_v, &show_v) }
}

fn launch_standalone_with_args(exe: &Path, args: &[&str]) {
    let cwd = std::env::current_dir().unwrap_or_else(|_| exe.parent().unwrap_or_else(|| Path::new(".")).to_path_buf());
    let arg_str = args
        .iter()
        .map(|a| {
            if a.contains(' ') {
                if let Some((k, v)) = a.split_once('=') {
                    format!("{}=\"{}\"", k, v.trim_matches('"'))
                } else {
                    format!("\"{}\"", a.trim_matches('"'))
                }
            } else {
                (*a).to_string()
            }
        })
        .collect::<Vec<_>>()
        .join(" ");

    // Tier 1: Launch via Explorer's desktop COM object so explorer.exe is the parent process
    // and the new window is completely outside any Cargo/Node/Terminal Job Object.
    match unsafe { launch_via_explorer_com(exe, &arg_str, &cwd) } {
        Ok(()) => {
            println!("[Mark] Launched standalone window ({}) via Explorer shell.", arg_str);
            return;
        }
        Err(e) => {
            println!("[Mark] Explorer COM launch unavailable ({:?}), using detached spawn fallback.", e);
        }
    }

    // Tier 2/3: Fallback detached process spawn (try breakaway from job first, then detached process group)
    use std::os::windows::process::CommandExt;
    use std::process::Stdio;
    const DETACHED_PROCESS: u32 = 0x00000008;
    const CREATE_NEW_PROCESS_GROUP: u32 = 0x00000200;
    const CREATE_BREAKAWAY_FROM_JOB: u32 = 0x01000000;

    let try_spawn = |flags: u32| {
        std::process::Command::new(exe)
            .args(args)
            .current_dir(&cwd)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .creation_flags(flags)
            .spawn()
    };

    if try_spawn(DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP | CREATE_BREAKAWAY_FROM_JOB).is_err() {
        let _ = try_spawn(DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP);
    }
}

fn apply_password_autosave(webview: &WebView, is_incognito: bool, prefs: &site_prefs::BrowserPrefs) {
    let pw_enabled = !is_incognito && prefs.password_autosave;
    let af_enabled = prefs.general_autofill;
    unsafe {
        let core = webview.webview();
        if let Ok(settings) = core.Settings() {
            if let Ok(settings4) = settings.cast::<ICoreWebView2Settings4>() {
                let _ = settings4.SetIsGeneralAutofillEnabled(af_enabled);
                let _ = settings4.SetIsPasswordAutosaveEnabled(pw_enabled);
            }
        }
        if let Ok(wv13) = core.cast::<ICoreWebView2_13>() {
            if let Ok(profile) = wv13.Profile() {
                if let Ok(profile6) = profile.cast::<ICoreWebView2Profile6>() {
                    let _ = profile6.SetIsGeneralAutofillEnabled(af_enabled);
                    let _ = profile6.SetIsPasswordAutosaveEnabled(pw_enabled);
                }
            }
        }
    }
}

fn auto_dark_mode_script(enable: bool) -> String {
    let flag = if enable { "true" } else { "false" };
    format!(
        r#"(() => {{
  const ID = '__mark_auto_dark_style';
  const existing = document.getElementById(ID);
  if (!{flag}) {{ if (existing) existing.remove(); return; }}
  const host = (location.hostname || '').toLowerCase();
  if (!host || host.includes('youtube.com') || host === 'localhost') return;
  const isDark = (c) => {{
    const m = (c || '').match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
    if (!m) return false;
    if (m[4] !== undefined && parseFloat(m[4]) === 0) return false;
    return (0.299 * +m[1] + 0.587 * +m[2] + 0.114 * +m[3]) < 110;
  }};
  const rootBg = getComputedStyle(document.documentElement).backgroundColor;
  const bodyBg = document.body ? getComputedStyle(document.body).backgroundColor : '';
  if (isDark(bodyBg) || isDark(rootBg)) {{ if (existing) existing.remove(); return; }}
  if (existing) return;
  const style = document.createElement('style');
  style.id = ID;
  style.textContent = `
    html {{ filter: invert(0.92) hue-rotate(180deg) !important; background: #111 !important; }}
    img, video, picture, canvas, svg, iframe, [style*="background-image"] {{ filter: invert(1) hue-rotate(180deg) !important; }}
  `;
  (document.head || document.documentElement).appendChild(style);
}})();"#,
        flag = flag
    )
}

fn parse_semver(v: &str) -> (u32, u32, u32) {
    let clean = v.trim().trim_start_matches(['v', 'V']);
    let mut parts = clean.split('.').map(|p| {
        p.chars()
            .take_while(|c| c.is_ascii_digit())
            .collect::<String>()
            .parse::<u32>()
            .unwrap_or(0)
    });
    (
        parts.next().unwrap_or(0),
        parts.next().unwrap_or(0),
        parts.next().unwrap_or(0),
    )
}

fn check_github_release(repo: &str) -> serde_json::Value {
    const CURRENT: &str = "1.1.0";
    let trimmed = repo.trim().trim_matches('/');
    let normalized = trimmed
        .strip_prefix("https://github.com/")
        .or_else(|| trimmed.strip_prefix("http://github.com/"))
        .unwrap_or(trimmed);
    if normalized.is_empty() || !normalized.contains('/') || normalized.split('/').count() != 2 {
        return serde_json::json!({
            "status": "not_configured",
            "currentVersion": CURRENT,
            "error": "Enter a GitHub repo in Settings (e.g. owner/mark-browser) to check releases."
        });
    }
    let api_url = format!("https://api.github.com/repos/{}/releases/latest", normalized);
    let agent = ureq::AgentBuilder::new()
        .timeout_connect(std::time::Duration::from_secs(10))
        .timeout_read(std::time::Duration::from_secs(10))
        .build();
    match agent
        .get(&api_url)
        .set("User-Agent", "MarkBrowser/1.1.0")
        .set("Accept", "application/vnd.github+json")
        .call()
    {
        Ok(resp) => match resp.into_string().map_err(|e| e.to_string()).and_then(|s| {
            serde_json::from_str::<serde_json::Value>(&s).map_err(|e| e.to_string())
        }) {
            Ok(data) => {
                let tag = data
                    .get("tag_name")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string();
                let html_url = data
                    .get("html_url")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string();
                let notes = data
                    .get("body")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .chars()
                    .take(400)
                    .collect::<String>();
                if tag.is_empty() {
                    return serde_json::json!({
                        "status": "up_to_date",
                        "currentVersion": CURRENT,
                        "latestVersion": CURRENT,
                    });
                }
                let newer = parse_semver(&tag) > parse_semver(CURRENT);
                serde_json::json!({
                    "status": if newer { "update_available" } else { "up_to_date" },
                    "currentVersion": CURRENT,
                    "latestVersion": tag.trim_start_matches(['v', 'V']),
                    "releaseUrl": html_url,
                    "notes": notes,
                })
            }
            Err(e) => serde_json::json!({
                "status": "error",
                "currentVersion": CURRENT,
                "error": format!("Invalid response from GitHub: {}", e),
            }),
        },
        Err(e) => serde_json::json!({
            "status": "error",
            "currentVersion": CURRENT,
            "error": format!("Could not check updates: {}", e),
        }),
    }
}

fn is_google_or_youtube_domain(domain: &str) -> bool {
    let d = domain.trim_start_matches('.').to_ascii_lowercase();
    if d.is_empty() {
        return false;
    }
    let matches_suffix = |root: &str| d == root || d.ends_with(&format!(".{}", root));
    if matches_suffix("youtube.com")
        || matches_suffix("youtu.be")
        || matches_suffix("googlevideo.com")
        || matches_suffix("googleusercontent.com")
        || matches_suffix("gstatic.com")
    {
        return true;
    }
    let labels: Vec<&str> = d.split('.').collect();
    if labels.len() >= 2 && labels[labels.len() - 2] == "google" {
        return true;
    }
    if labels.len() >= 3
        && labels[labels.len() - 3] == "google"
        && matches!(labels[labels.len() - 2], "co" | "com" | "org" | "net")
    {
        return true;
    }
    false
}

fn is_preserved_login_cookie(
    domain: &str,
    name: &str,
    is_http_only: bool,
    open_hosts: &[String],
) -> bool {
    if is_google_or_youtube_domain(domain) {
        return true;
    }
    let norm_domain = domain.trim_start_matches('.').to_ascii_lowercase();
    if !norm_domain.is_empty()
        && open_hosts.iter().any(|h| {
            h == &norm_domain
                || h.ends_with(&format!(".{}", norm_domain))
                || norm_domain.ends_with(&format!(".{}", h))
        })
    {
        return true;
    }
    if is_http_only || name.starts_with("__Host-") || name.starts_with("__Secure-") {
        return true;
    }
    let lower_name = name.to_ascii_lowercase();
    [
        "session",
        "sess",
        "auth",
        "token",
        "login",
        "logged_in",
        "sid",
        "jwt",
        "account",
        "remember",
        "user_id",
        "csrf",
        "xsrf",
        "oauth",
    ]
    .iter()
    .any(|kw| lower_name.contains(kw))
}

struct ActiveDownloadEntry {
    record: downloads::DownloadItemRecord,
    webview_op: Option<ICoreWebView2DownloadOperation>,
    cancel_flag: Option<std::sync::Arc<std::sync::atomic::AtomicBool>>,
    pause_flag: Option<std::sync::Arc<std::sync::atomic::AtomicBool>>,
    owner_tab_id: Option<String>,
}

fn active_downloading_records(
    active_downloads: &HashMap<String, ActiveDownloadEntry>,
) -> Vec<downloads::DownloadItemRecord> {
    let mut list: Vec<downloads::DownloadItemRecord> = active_downloads
        .values()
        .filter(|e| e.record.state == "progressing" || e.record.state == "paused")
        .map(|e| e.record.clone())
        .collect();
    list.sort_by(|a, b| b.start_time.cmp(&a.start_time).then_with(|| b.id.cmp(&a.id)));
    list
}

#[allow(clippy::too_many_arguments)]
fn execute_browser_exit(
    active_downloads: &mut HashMap<String, ActiveDownloadEntry>,
    tab_webviews: &mut HashMap<String, WebView>,
    ext_popup_webview: &mut Option<WebView>,
    is_incognito: bool,
    is_app_mode: bool,
    incognito_cleanup_dir: &Option<PathBuf>,
    control_flow: &mut ControlFlow,
) {
    println!("[Mark] Closing browser.");
    for (_, entry) in active_downloads.drain() {
        if let Some(op) = entry.webview_op {
            unsafe {
                let _ = op.Cancel();
            }
        }
        if let Some(flag) = entry.cancel_flag {
            flag.store(true, std::sync::atomic::Ordering::Relaxed);
        }
        if let Some(pflag) = entry.pause_flag {
            pflag.store(false, std::sync::atomic::Ordering::Relaxed);
        }
        downloads::release_download_path(&entry.record.save_path);
        downloads::erase_partial_download_files(&entry.record.save_path);
    }
    if !is_incognito && !is_app_mode {
        platform::mark_clean_exit();
    }
    if let Some(dir) = incognito_cleanup_dir {
        tab_webviews.clear();
        *ext_popup_webview = None;
        use std::os::windows::process::CommandExt;
        let dir_str = dir.to_string_lossy().to_string();
        let _ = std::process::Command::new("cmd")
            .args([
                "/C",
                &format!("ping -n 3 127.0.0.1 >NUL & rmdir /S /Q \"{}\"", dir_str),
            ])
            .creation_flags(0x08000000)
            .spawn();
    }
    *control_flow = ControlFlow::Exit;
}

#[allow(clippy::too_many_arguments)]
fn handle_close_request(
    window: &tao::window::Window,
    ui_webview: &WebView,
    active_downloads: &mut HashMap<String, ActiveDownloadEntry>,
    tab_webviews: &mut HashMap<String, WebView>,
    ext_popup_webview: &mut Option<WebView>,
    is_incognito: bool,
    is_app_mode: bool,
    incognito_cleanup_dir: &Option<PathBuf>,
    control_flow: &mut ControlFlow,
) {
    let active = active_downloading_records(active_downloads);
    if active.is_empty() {
        execute_browser_exit(
            active_downloads,
            tab_webviews,
            ext_popup_webview,
            is_incognito,
            is_app_mode,
            incognito_cleanup_dir,
            control_flow,
        );
        return;
    }

    let _ = window.set_minimized(false);
    window.set_focus();
    let payload = serde_json::json!({
        "count": active.len(),
        "items": active,
    });
    if let Ok(json) = serde_json::to_string(&payload) {
        let js = format!(
            "if (window.markAPI && window.markAPI.__onClosePromptRequest) {{ window.markAPI.__onClosePromptRequest({}); }}",
            json
        );
        let _ = ui_webview.evaluate_script(&js);
    }
}

#[derive(Clone, Copy)]
struct SavedFullscreenState {
    style: i32,
    ex_style: i32,
    placement: WINDOWPLACEMENT,
}

fn enter_borderless_fullscreen(window: &tao::window::Window) -> (SavedFullscreenState, i32, i32) {
    unsafe {
        let hwnd = window.hwnd();
        let mut placement: WINDOWPLACEMENT = std::mem::zeroed();
        placement.length = std::mem::size_of::<WINDOWPLACEMENT>() as u32;
        let _ = GetWindowPlacement(hwnd, &mut placement);
        let style = GetWindowLongW(hwnd, GWL_STYLE);
        let ex_style = GetWindowLongW(hwnd, GWL_EXSTYLE);
        let saved = SavedFullscreenState {
            style,
            ex_style,
            placement,
        };

        let fs_style = (style as u32
            & !(WS_CAPTION
                | WS_THICKFRAME
                | WS_MINIMIZEBOX
                | WS_MAXIMIZEBOX
                | WS_SYSMENU
                | WS_MAXIMIZE))
            | WS_POPUP
            | WS_VISIBLE;
        let fs_ex_style = ex_style as u32
            & !(WS_EX_DLGMODALFRAME | WS_EX_WINDOWEDGE | WS_EX_CLIENTEDGE | WS_EX_STATICEDGE);

        let monitor = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST);
        let mut mi: MONITORINFO = std::mem::zeroed();
        mi.cbSize = std::mem::size_of::<MONITORINFO>() as u32;
        let _ = GetMonitorInfoW(monitor, &mut mi);
        let rc = mi.rcMonitor;
        let w = (rc.right - rc.left).max(300);
        let h = (rc.bottom - rc.top).max(200);

        SetWindowLongW(hwnd, GWL_STYLE, fs_style as i32);
        SetWindowLongW(hwnd, GWL_EXSTYLE, fs_ex_style as i32);
        SetWindowPos(
            hwnd,
            HWND_TOP,
            rc.left,
            rc.top,
            w,
            h,
            SWP_FRAMECHANGED | SWP_SHOWWINDOW | SWP_NOOWNERZORDER,
        );
        (saved, w, h)
    }
}

fn exit_borderless_fullscreen(window: &tao::window::Window, saved: Option<SavedFullscreenState>) {
    if let Some(st) = saved {
        unsafe {
            let hwnd = window.hwnd();
            SetWindowLongW(hwnd, GWL_STYLE, st.style);
            SetWindowLongW(hwnd, GWL_EXSTYLE, st.ex_style);
            let _ = SetWindowPlacement(hwnd, &st.placement);
            SetWindowPos(
                hwnd,
                0,
                0,
                0,
                0,
                0,
                SWP_FRAMECHANGED | SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE,
            );
        }
    }
}

const MARK_BROWSER_ARGS: &str = "--autoplay-policy=no-user-gesture-required --enable-features=OverlayScrollbar --process-per-site";

fn set_tab_memory_level(wv: &WebView, low: bool) {
    unsafe {
        if let Ok(wv19) = wv.webview().cast::<ICoreWebView2_19>() {
            let level = if low {
                COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW
            } else {
                COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL
            };
            let _ = wv19.SetMemoryUsageTargetLevel(level);
        }
    }
}

fn park_tab_webview(
    tid: &str,
    wv: &WebView,
    hidden_since: &mut HashMap<String, std::time::Instant>,
) {
    set_tab_memory_level(wv, true);
    hidden_since
        .entry(tid.to_string())
        .or_insert_with(std::time::Instant::now);
}

fn wake_tab_webview(
    tid: &str,
    wv: &WebView,
    suspended_tabs: &mut std::collections::HashSet<String>,
    hidden_since: &mut HashMap<String, std::time::Instant>,
) -> bool {
    hidden_since.remove(tid);
    let was_suspended = suspended_tabs.remove(tid);
    unsafe {
        if let Ok(wv3) = wv.webview().cast::<ICoreWebView2_3>() {
            let mut is_susp = windows::core::BOOL(0);
            if was_suspended || (wv3.IsSuspended(&mut is_susp).is_ok() && is_susp.as_bool()) {
                let _ = wv3.Resume();
            }
        }
    }
    set_tab_memory_level(wv, false);
    was_suspended
}

fn notify_tab_sleep(ui_webview: &WebView, tid: &str, sleeping: bool) {
    let esc = escape_js(tid);
    let js = format!(
        "if (window.markAPI && window.markAPI.__onTabSleepChanged) {{ window.markAPI.__onTabSleepChanged('{}', {}); }}",
        esc, sleeping
    );
    let _ = ui_webview.evaluate_script(&js);
}

fn apply_tracking_prevention(ui_webview: &WebView, st: &shields::ShieldsState) {
    unsafe {
        if let Ok(wv13) = ui_webview.webview().cast::<ICoreWebView2_13>() {
            if let Ok(profile) = wv13.Profile() {
                if let Ok(profile3) = profile.cast::<ICoreWebView2Profile3>() {
                    let level = if !st.is_enabled || st.blocking_level == "allow" || !st.block_third_party_cookies {
                        COREWEBVIEW2_TRACKING_PREVENTION_LEVEL_NONE
                    } else if st.blocking_level == "aggressive" {
                        COREWEBVIEW2_TRACKING_PREVENTION_LEVEL_STRICT
                    } else {
                        COREWEBVIEW2_TRACKING_PREVENTION_LEVEL_BALANCED
                    };
                    let _ = profile3.SetPreferredTrackingPreventionLevel(level);
                }
            }
        }
    }
}

fn shields_status_json(st: &shields::ShieldsState) -> serde_json::Value {
    serde_json::json!({
        "isEnabled": st.is_enabled,
        "blockingLevel": st.blocking_level,
        "isYouTubeShieldEnabled": st.is_youtube_shield_enabled,
        "blockThirdPartyCookies": st.block_third_party_cookies,
        "blockFingerprinting": st.block_fingerprinting,
        "upgradeHttps": st.upgrade_https,
        "sendDnt": st.send_dnt,
        "sendGpc": st.send_gpc,
        "totalBlocked": st.total_blocked,
        "excludedSites": st.excluded_sites
    })
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let raw_args: Vec<String> = std::env::args().skip(1).collect();
    let is_incognito = raw_args.iter().any(|a| a == "--incognito");
    let app_url: Option<String> = raw_args
        .iter()
        .find_map(|a| a.strip_prefix("--app=").map(|s| s.trim_matches('"').to_string()));
    let app_title: Option<String> = raw_args
        .iter()
        .find_map(|a| a.strip_prefix("--app-title=").map(|s| s.trim_matches('"').to_string()));
    let is_app_mode = app_url.is_some();

    let mut initial_url: Option<String> = raw_args
        .iter()
        .find_map(|a| a.strip_prefix("--url=").map(|s| s.trim_matches('"').to_string()));
    if initial_url.is_none() && !is_app_mode {
        for a in &raw_args {
            if !a.starts_with("--")
                && (a.starts_with("http://")
                    || a.starts_with("https://")
                    || a.starts_with("file://")
                    || a.to_ascii_lowercase().ends_with(".html")
                    || a.to_ascii_lowercase().ends_with(".htm")
                    || a.to_ascii_lowercase().ends_with(".pdf"))
            {
                let u = if a.starts_with("http://") || a.starts_with("https://") || a.starts_with("file://") {
                    a.clone()
                } else {
                    format!("file:///{}", a.replace('\\', "/"))
                };
                initial_url = Some(u);
                break;
            }
        }
    }

    println!(
        "[Mark] Starting Native Chromium Browser{} (Powered by Rust)...",
        if is_incognito {
            " [Incognito]"
        } else if is_app_mode {
            " [App]"
        } else {
            ""
        }
    );

    let mut pending_crash_recovery = if !is_incognito && !is_app_mode {
        platform::init_crash_recovery_check()
    } else {
        None
    };

    // 1. Initialize Brave Adblock Engine & Site Prefs (Native Rust)
    let shields_state = Rc::new(RefCell::new(shields::ShieldsState::new()));
    let site_prefs_state = Rc::new(RefCell::new(site_prefs::SitePrefsState::load()));
    println!("[Mark] Brave adblock engine initialized.");

    // 2. Setup Tao Event Loop
    let event_loop = EventLoopBuilder::<UserEvent>::with_user_event().build();
    let proxy = event_loop.create_proxy();

    let proxy_shields = proxy.clone();
    shields::fetch_filter_lists_background(move |rules| {
        let _ = proxy_shields.send_event(UserEvent::ReloadShieldsRules(rules));
    });

    // 3. Create Native Desktop Window (Frameless so only Mark's custom TopBar is shown)
    let window_title = if is_incognito {
        "Mark — Incognito".to_string()
    } else if let Some(ref atitle) = app_title {
        atitle.clone()
    } else {
        "Mark — AI-Native Browser (Chromium / Rust)".to_string()
    };
    let window = WindowBuilder::new()
        .with_title(&window_title)
        .with_inner_size(tao::dpi::LogicalSize::new(1440.0, 920.0))
        .with_resizable(true)
        .with_decorations(false)
        .with_visible(true)
        .build(&event_loop)?;

    window.set_visible(true);
    window.set_focus();

    unsafe {
        let hwnd = window.hwnd();
        let dark_brush = CreateSolidBrush(0x000D_0A0C);
        SetClassLongPtrW(hwnd, GCLP_HBRBACKGROUND, dark_brush);
        let hinst = GetModuleHandleW(std::ptr::null());
        let hicon = LoadIconW(hinst, 1 as *const u16);
        if hicon != 0 {
            SendMessageW(hwnd, WM_SETICON, ICON_BIG as usize, hicon);
            SendMessageW(hwnd, WM_SETICON, ICON_SMALL as usize, hicon);
        }
    }

    let window_id = window.id();
    println!("[Mark] Desktop window initialized: {:?}", window_id);

    // 4. Resolve path to React UI dist directory (exe directory first for standalone installed app)
    let cwd = std::env::current_dir()?;
    let exe_dir = std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(|d| d.to_path_buf()));
    let mut dist_candidates = Vec::new();
    if let Some(ref ed) = exe_dir {
        dist_candidates.push(ed.join("dist"));
        dist_candidates.push(ed.to_path_buf());
    }
    dist_candidates.push(cwd.join("dist"));
    dist_candidates.push(cwd.join("..").join("dist"));

    let dist_dir = dist_candidates
        .into_iter()
        .find(|p| p.join("index.html").exists())
        .unwrap_or_else(|| exe_dir.map(|d| d.join("dist")).unwrap_or_else(|| cwd.join("dist")));

    println!("[Mark] Serving UI assets from: {:?}", dist_dir);

    // 5. IPC Message Handler
    let ipc_proxy = proxy.clone();
    let ipc_handler = move |req: Request<String>| {
        let body = req.body().trim();
        if let Ok(msg) = serde_json::from_str::<IpcMessage>(body) {
            match msg.action.as_str() {
                "Minimize" => {
                    let _ = ipc_proxy.send_event(UserEvent::Minimize);
                }
                "Maximize" => {
                    let _ = ipc_proxy.send_event(UserEvent::Maximize);
                }
                "Close" => {
                    let _ = ipc_proxy.send_event(UserEvent::Close);
                }
                "ForceClose" => {
                    let _ = ipc_proxy.send_event(UserEvent::ForceClose);
                }
                "GetWindowState" => {
                    let _ = ipc_proxy.send_event(UserEvent::GetWindowState);
                }
                "SetFocusedTab" => {
                    if let Some(tab_id) = msg.tab_id {
                        let _ = ipc_proxy.send_event(UserEvent::PaneFocused { tab_id });
                    }
                }
                "Navigate" => {
                    let url = msg.url.unwrap_or_default();
                    let tab_id = msg.tab_id.unwrap_or_else(|| "active".to_string());
                    let _ = ipc_proxy.send_event(UserEvent::Navigate { tab_id, url });
                }
                "SwitchTab" => {
                    let tab_id = msg.tab_id.unwrap_or_else(|| "active".to_string());
                    let url = msg.url.unwrap_or_default();
                    let _ = ipc_proxy.send_event(UserEvent::SwitchTab { tab_id, url });
                }
                "CloseTab" => {
                    let tab_id = msg.tab_id.unwrap_or_default();
                    let _ = ipc_proxy.send_event(UserEvent::CloseTab { tab_id });
                }
                "SetTabMuted" => {
                    let tab_id = msg.tab_id.unwrap_or_default();
                    let muted = msg.muted.unwrap_or(false);
                    let _ = ipc_proxy.send_event(UserEvent::SetTabMuted { tab_id, muted });
                }
                "SetBounds" => {
                    let x = msg.x.unwrap_or(224.0);
                    let y = msg.y.unwrap_or(44.0);
                    let width = msg.width.unwrap_or(1216.0);
                    let height = msg.height.unwrap_or(876.0);
                    let _ = ipc_proxy.send_event(UserEvent::SetContentBounds { x, y, width, height });
                }
                "SetVisible" => {
                    let visible = msg.visible.unwrap_or(false);
                    let _ = ipc_proxy.send_event(UserEvent::SetContentVisible(visible));
                }
                "SetLayout" => {
                    let panes = msg.panes.unwrap_or_default();
                    let _ = ipc_proxy.send_event(UserEvent::SetLayout(panes));
                }
                "SetOverlay" => {
                    let active = msg.active.unwrap_or(false);
                    let rects = msg.rects.unwrap_or_default();
                    let _ = ipc_proxy.send_event(UserEvent::SetOverlay { active, rects });
                }
                "GoBack" => {
                    let _ = ipc_proxy.send_event(UserEvent::GoBack { tab_id: msg.tab_id });
                }
                "GoForward" => {
                    let _ = ipc_proxy.send_event(UserEvent::GoForward { tab_id: msg.tab_id });
                }
                "Reload" => {
                    let _ = ipc_proxy.send_event(UserEvent::Reload { tab_id: msg.tab_id });
                }
                "OpenNewTab" => {
                    let url = msg.url.unwrap_or_default();
                    let _ = ipc_proxy.send_event(UserEvent::OpenNewTab(url));
                }
                "InstallExtension" => {
                    if let Some(ext_id) = msg.ext_id {
                        let _ = ipc_proxy.send_event(UserEvent::InstallExtension { ext_id });
                    }
                }
                "GetExtensions" => {
                    let _ = ipc_proxy.send_event(UserEvent::GetExtensions);
                }
                "ToggleExtension" => {
                    if let Some(ext_id) = msg.ext_id {
                        let enable = msg.enable.unwrap_or(true);
                        let _ = ipc_proxy.send_event(UserEvent::ToggleExtension { ext_id, enable });
                    }
                }
                "SetExtensionOption" => {
                    if let (Some(ext_id), Some(option)) = (msg.ext_id, msg.option) {
                        let enable = msg.enable.unwrap_or(false);
                        let _ = ipc_proxy.send_event(UserEvent::SetExtensionOption { ext_id, option, enable });
                    }
                }
                "SetExtensionShortcut" => {
                    if let (Some(ext_id), Some(command), Some(shortcut)) = (msg.ext_id, msg.command, msg.shortcut) {
                        let _ = ipc_proxy.send_event(UserEvent::SetExtensionShortcut { ext_id, command, shortcut });
                    }
                }
                "TriggerExtensionShortcut" => {
                    if let Some(shortcut) = msg.shortcut {
                        let _ = ipc_proxy.send_event(UserEvent::TriggerExtensionShortcut { shortcut });
                    }
                }
                "RemoveExtension" => {
                    if let Some(ext_id) = msg.ext_id {
                        let _ = ipc_proxy.send_event(UserEvent::RemoveExtension { ext_id });
                    }
                }
                "OpenIncognito" => {
                    let _ = ipc_proxy.send_event(UserEvent::OpenIncognito);
                }
                "OpenExtensionPopup" => {
                    if let Some(ext_id) = msg.ext_id {
                        let _ = ipc_proxy.send_event(UserEvent::OpenExtensionPopup { ext_id });
                    }
                }
                "CloseExtensionPopup" => {
                    let _ = ipc_proxy.send_event(UserEvent::CloseExtensionPopup);
                }
                "ToggleShields" => {
                    let enable = msg.enable.unwrap_or(true);
                    let _ = ipc_proxy.send_event(UserEvent::ToggleShields(enable));
                }
                "SetShieldsLevel" => {
                    let level = msg.level.unwrap_or_else(|| "standard".to_string());
                    let _ = ipc_proxy.send_event(UserEvent::SetShieldsLevel(level));
                }
                "SetShieldsConfig" => {
                    let _ = ipc_proxy.send_event(UserEvent::SetShieldsConfig {
                        is_enabled: msg.is_enabled,
                        blocking_level: msg.blocking_level,
                        is_youtube_shield_enabled: msg.is_youtube_shield_enabled,
                        block_third_party_cookies: msg.block_third_party_cookies,
                        block_fingerprinting: msg.block_fingerprinting,
                        upgrade_https: msg.upgrade_https,
                        send_dnt: msg.send_dnt,
                        send_gpc: msg.send_gpc,
                    });
                }
                "GetShieldsStatus" => {
                    let _ = ipc_proxy.send_event(UserEvent::GetShieldsStatus);
                }
                "AddShieldExclusion" => {
                    if let Some(site) = msg.site {
                        let _ = ipc_proxy.send_event(UserEvent::AddShieldExclusion(site));
                    }
                }
                "RemoveShieldExclusion" => {
                    if let Some(site) = msg.site {
                        let _ = ipc_proxy.send_event(UserEvent::RemoveShieldExclusion(site));
                    }
                }
                "ClearBrowsingData" => {
                    let _ = ipc_proxy.send_event(UserEvent::ClearBrowsingData {
                        time_range: msg.time_range.unwrap_or_else(|| "all".to_string()),
                        history: msg.history.unwrap_or(false),
                        cookies: msg.cookies.unwrap_or(false),
                        cache: msg.cache.unwrap_or(false),
                        downloads: msg.downloads.unwrap_or(false),
                        keep_logins: msg.keep_logins.unwrap_or(true),
                    });
                }
                "PrintPage" => {
                    let _ = ipc_proxy.send_event(UserEvent::PrintPage { tab_id: msg.tab_id });
                }
                "SavePageAsPdf" => {
                    let _ = ipc_proxy.send_event(UserEvent::SavePageAsPdf { tab_id: msg.tab_id });
                }
                "SetZoom" => {
                    if let Some(zoom) = msg.zoom {
                        let _ = ipc_proxy.send_event(UserEvent::SetZoom {
                            tab_id: msg.tab_id,
                            zoom,
                        });
                    }
                }
                "ZoomDelta" => {
                    if let Some(delta) = msg.delta {
                        let _ = ipc_proxy.send_event(UserEvent::ZoomDelta {
                            tab_id: msg.tab_id,
                            delta,
                        });
                    }
                }
                "GetSiteInfo" => {
                    let _ = ipc_proxy.send_event(UserEvent::GetSiteInfo {
                        url: msg.url.unwrap_or_default(),
                    });
                }
                "SetSitePermission" => {
                    if let (Some(url), Some(kind), Some(state)) = (msg.url, msg.kind, msg.state) {
                        let _ = ipc_proxy.send_event(UserEvent::SetSitePermission { url, kind, state });
                    }
                }
                "GetDefaultBrowserStatus" => {
                    let _ = ipc_proxy.send_event(UserEvent::GetDefaultBrowserStatus);
                }
                "SetDefaultBrowser" => {
                    let _ = ipc_proxy.send_event(UserEvent::SetDefaultBrowser);
                }
                "GetCrashRecovery" => {
                    let _ = ipc_proxy.send_event(UserEvent::GetCrashRecovery);
                }
                "SaveSessionTabs" => {
                    if let Some(tabs) = msg.tabs {
                        let _ = ipc_proxy.send_event(UserEvent::SaveSessionTabs {
                            tabs,
                            active_tab_id: msg.active_tab_id,
                        });
                    }
                }
                "DismissCrashRecovery" => {
                    let _ = ipc_proxy.send_event(UserEvent::DismissCrashRecovery);
                }
                "InstallPageAsApp" => {
                    if let Some(url) = msg.url {
                        let title = msg.title.unwrap_or_else(|| "Mark App".to_string());
                        let _ = ipc_proxy.send_event(UserEvent::InstallPageAsApp { url, title });
                    }
                }
                "CopyText" => {
                    if let Some(text) = msg.text {
                        let _ = ipc_proxy.send_event(UserEvent::CopyToClipboard(text));
                    }
                }
                "ReadClipboardText" => {
                    let request_id = msg.request_id.unwrap_or_default();
                    let _ = ipc_proxy.send_event(UserEvent::ReadClipboardText { request_id });
                }
                "FindInPage" => {
                    let text = msg.text.unwrap_or_default();
                    let forward = msg.forward.unwrap_or(true);
                    let find_next = msg.find_next.unwrap_or(false);
                    let _ = ipc_proxy.send_event(UserEvent::FindInPage { text, forward, find_next });
                }
                "StopFindInPage" => {
                    let _ = ipc_proxy.send_event(UserEvent::StopFindInPage);
                }
                "QueryMedia" => {
                    let _ = ipc_proxy.send_event(UserEvent::QueryMedia);
                }
                "ExtractTabsText" => {
                    if let (Some(request_id), Some(tab_ids), Some(script)) =
                        (msg.request_id, msg.tab_ids, msg.script)
                    {
                        let _ = ipc_proxy.send_event(UserEvent::ExtractTabsText {
                            request_id,
                            tab_ids,
                            script,
                        });
                    }
                }
                "GetAskSavePath" => {
                    let _ = ipc_proxy.send_event(UserEvent::GetAskSavePath);
                }
                "SetAskSavePath" => {
                    let val = msg.enable.unwrap_or(false);
                    let _ = ipc_proxy.send_event(UserEvent::SetAskSavePath(val));
                }
                "GetBrowserPrefs" => {
                    let _ = ipc_proxy.send_event(UserEvent::GetBrowserPrefs);
                }
                "SetBrowserPrefs" => {
                    let _ = ipc_proxy.send_event(UserEvent::SetBrowserPrefs {
                        password_autosave: msg.password_autosave,
                        general_autofill: msg.general_autofill,
                        auto_dark_mode: msg.auto_dark_mode,
                        tab_sleeping_enabled: msg.tab_sleeping_enabled,
                        update_repo: msg.update_repo,
                    });
                }
                "GetAllSitePrefs" => {
                    let _ = ipc_proxy.send_event(UserEvent::GetAllSitePrefs);
                }
                "ResetSiteZoom" => {
                    if let Some(host) = msg.host {
                        let _ = ipc_proxy.send_event(UserEvent::ResetSiteZoom { host });
                    }
                }
                "ClearAllSitePermissions" => {
                    let _ = ipc_proxy.send_event(UserEvent::ClearAllSitePermissions);
                }
                "CheckForUpdates" => {
                    let _ = ipc_proxy.send_event(UserEvent::CheckForUpdates {
                        repo: msg.repo.unwrap_or_default(),
                    });
                }
                "GetAiConfig" => {
                    let _ = ipc_proxy.send_event(UserEvent::GetAiConfig);
                }
                "SaveAiConfig" => {
                    if let Some(config) = msg.config {
                        let _ = ipc_proxy.send_event(UserEvent::SaveAiConfig { config });
                    }
                }
                "AiChatRequest" => {
                    let request_id = msg.request_id.unwrap_or_default();
                    let payload = msg.payload.unwrap_or(serde_json::Value::Null);
                    let _ = ipc_proxy.send_event(UserEvent::AiChatRequest { request_id, payload });
                }
                "ControlMedia" => {
                    let tab_id = msg.tab_id.unwrap_or_default();
                    let script = msg.script.unwrap_or_default();
                    let _ = ipc_proxy.send_event(UserEvent::ControlMedia { tab_id, script });
                }
                "TriggerPiP" => {
                    let _ = ipc_proxy.send_event(UserEvent::TriggerPiP { tab_id: msg.tab_id });
                }
                "GetDownloads" => {
                    let _ = ipc_proxy.send_event(UserEvent::GetDownloads);
                }
                "SavePdfDownload" => {
                    let request_id = msg.request_id.unwrap_or_default();
                    let file_name = msg.file_name.unwrap_or_else(|| "document.pdf".to_string());
                    let base64_data = msg.base64_data.unwrap_or_default();
                    let _ = ipc_proxy.send_event(UserEvent::SavePdfDownload {
                        request_id,
                        file_name,
                        base64_data,
                    });
                }
                "FetchRemotePdf" => {
                    let request_id = msg.request_id.unwrap_or_default();
                    let url = msg.url.unwrap_or_default();
                    let _ = ipc_proxy.send_event(UserEvent::FetchRemotePdf { request_id, url });
                }
                "StartDownload" => {
                    if let Some(url) = msg.url {
                        let _ = ipc_proxy.send_event(UserEvent::StartDownload { url });
                    }
                }
                "PauseDownload" => {
                    if let Some(id) = msg.id {
                        let _ = ipc_proxy.send_event(UserEvent::PauseDownload { id });
                    }
                }
                "ResumeDownload" => {
                    if let Some(id) = msg.id {
                        let _ = ipc_proxy.send_event(UserEvent::ResumeDownload { id });
                    }
                }
                "ResumeHistoryDownload" => {
                    if let Some(id) = msg.id {
                        let force_restart = msg.force_restart.unwrap_or(false);
                        let _ = ipc_proxy.send_event(UserEvent::ResumeHistoryDownload { id, force_restart });
                    }
                }
                "CancelDownload" => {
                    if let Some(id) = msg.id {
                        let _ = ipc_proxy.send_event(UserEvent::CancelDownload { id });
                    }
                }
                "OpenDownloadedFile" => {
                    if let Some(path) = msg.path {
                        let _ = ipc_proxy.send_event(UserEvent::OpenDownloadedFile { path });
                    }
                }
                "ShowDownloadedItemInFolder" => {
                    if let Some(path) = msg.path {
                        let _ = ipc_proxy.send_event(UserEvent::ShowDownloadedItemInFolder { path });
                    }
                }
                "OpenDownloadsFolder" => {
                    let _ = ipc_proxy.send_event(UserEvent::OpenDownloadsFolder);
                }
                "ClearDownloadHistory" => {
                    let _ = ipc_proxy.send_event(UserEvent::ClearDownloadHistory);
                }
                "RemoveDownloadHistoryItem" => {
                    if let Some(id) = msg.id {
                        let _ = ipc_proxy.send_event(UserEvent::RemoveDownloadHistoryItem { id });
                    }
                }
                "Log" => {
                    let message = msg.message.unwrap_or_default();
                    let _ = ipc_proxy.send_event(UserEvent::Log(message));
                }
                _ => {}
            }
        } else {
            match body {
                "minimize" => { let _ = ipc_proxy.send_event(UserEvent::Minimize); }
                "maximize" => { let _ = ipc_proxy.send_event(UserEvent::Maximize); }
                "close" => { let _ = ipc_proxy.send_event(UserEvent::Close); }
                "forceClose" => { let _ = ipc_proxy.send_event(UserEvent::ForceClose); }
                _ => {}
            }
        }
    };

    // 6. Custom Protocol Handler for mark://localhost/
    let dist_for_protocol = dist_dir.clone();
    let protocol_handler = move |_id: wry::WebViewId, request: Request<Vec<u8>>| {
        let uri_path = request.uri().path();
        let relative_path = uri_path.trim_start_matches('/');
        let target_path = if relative_path.is_empty() || relative_path == "index.html" {
            dist_for_protocol.join("index.html")
        } else {
            dist_for_protocol.join(relative_path)
        };

        if target_path.exists() && target_path.is_file() {
            if let Ok(content) = fs::read(&target_path) {
                let mime = get_mime_type(&target_path);
                return Response::builder()
                    .header(CONTENT_TYPE, mime)
                    .header("Access-Control-Allow-Origin", "*")
                    .body(Cow::Owned(content))
                    .unwrap_or_else(|_| {
                        Response::builder()
                            .status(500)
                            .body(Cow::Borrowed(b"500 Internal Error" as &[u8]))
                            .unwrap()
                    });
            }
        }

        Response::builder()
            .status(404)
            .header(CONTENT_TYPE, "text/plain; charset=utf-8")
            .body(Cow::Borrowed(b"404 Not Found" as &[u8]))
            .unwrap()
    };

    // 7. Inject Native Mark Browser API
    let init_script = r#"
        (function() {
            const api = {
                platform: 'win32',
                isIncognito: __MARK_IS_INCOGNITO__,
                isAppMode: __MARK_IS_APP_MODE__,
                appUrl: __MARK_APP_URL__,
                appTitle: __MARK_APP_TITLE__,
                initialUrl: __MARK_INITIAL_URL__,
                minimize: () => window.ipc.postMessage(JSON.stringify({ action: 'Minimize' })),
                maximize: () => window.ipc.postMessage(JSON.stringify({ action: 'Maximize' })),
                close: () => window.ipc.postMessage(JSON.stringify({ action: 'Close' })),
                forceClose: () => window.ipc.postMessage(JSON.stringify({ action: 'ForceClose' })),
                __closePromptListeners: new Set(),
                onClosePromptRequest: (cb) => {
                    api.__closePromptListeners.add(cb);
                    return () => api.__closePromptListeners.delete(cb);
                },
                __onClosePromptRequest: (info) => {
                    api.__closePromptListeners.forEach((cb) => {
                        try { cb(info); } catch {}
                    });
                },
                __isMaximized: false,
                __windowStateListeners: new Set(),
                __windowStateResolvers: [],
                isMaximized: () => {
                    return new Promise((resolve) => {
                        api.__windowStateResolvers.push(resolve);
                        window.ipc.postMessage(JSON.stringify({ action: 'GetWindowState' }));
                        setTimeout(() => {
                            const idx = api.__windowStateResolvers.indexOf(resolve);
                            if (idx !== -1) {
                                api.__windowStateResolvers.splice(idx, 1);
                                resolve(!!api.__isMaximized);
                            }
                        }, 500);
                    });
                },
                onShortcut: () => () => {},
                onWindowStateChange: (cb) => {
                    api.__windowStateListeners.add(cb);
                    return () => api.__windowStateListeners.delete(cb);
                },
                __onWindowStateChange: (state) => {
                    api.__isMaximized = !!(state && state.isMaximized);
                    while (api.__windowStateResolvers.length > 0) {
                        const r = api.__windowStateResolvers.shift();
                        try { r(api.__isMaximized); } catch {}
                    }
                    for (const cb of api.__windowStateListeners) {
                        try { cb({ isMaximized: api.__isMaximized }); } catch {}
                    }
                },
                onOpenNewTab: (cb) => {
                    window.__onOpenNewTab = cb;
                    return () => { window.__onOpenNewTab = null; };
                },
                __navBackListeners: new Set(),
                __navForwardListeners: new Set(),
                onNavigateBack: (cb) => {
                    api.__navBackListeners.add(cb);
                    return () => api.__navBackListeners.delete(cb);
                },
                onNavigateForward: (cb) => {
                    api.__navForwardListeners.add(cb);
                    return () => api.__navForwardListeners.delete(cb);
                },
                __onNavigateBack: () => {
                    for (const cb of api.__navBackListeners) {
                        try { cb(); } catch {}
                    }
                },
                __onNavigateForward: () => {
                    for (const cb of api.__navForwardListeners) {
                        try { cb(); } catch {}
                    }
                },
                __shieldsListeners: new Set(),
                __shieldsResolvers: [],
                __shieldsState: {
                    isEnabled: true,
                    blockingLevel: 'standard',
                    isYouTubeShieldEnabled: true,
                    blockThirdPartyCookies: true,
                    blockFingerprinting: true,
                    upgradeHttps: true,
                    sendDnt: true,
                    sendGpc: true,
                    totalBlocked: 0,
                    excludedSites: []
                },
                getShieldsStatus: () => {
                    return new Promise((resolve) => {
                        api.__shieldsResolvers.push(resolve);
                        window.ipc.postMessage(JSON.stringify({ action: 'GetShieldsStatus' }));
                        setTimeout(() => {
                            const idx = api.__shieldsResolvers.indexOf(resolve);
                            if (idx !== -1) {
                                api.__shieldsResolvers.splice(idx, 1);
                                resolve(api.__shieldsState);
                            }
                        }, 1000);
                    });
                },
                toggleShields: (enable) => {
                    window.ipc.postMessage(JSON.stringify({ action: 'ToggleShields', enable: !!enable }));
                },
                setShieldsLevel: (level) => {
                    api.__shieldsState.blockingLevel = level || 'standard';
                    if (level !== 'allow') api.__shieldsState.isEnabled = true;
                    window.ipc.postMessage(JSON.stringify({ action: 'SetShieldsLevel', level: level || 'standard' }));
                },
                getShieldsConfig: () => api.getShieldsStatus(),
                setShieldsConfig: async (cfg) => {
                    if (!cfg || typeof cfg !== 'object') return { success: true };
                    api.__shieldsState = { ...api.__shieldsState, ...cfg };
                    window.ipc.postMessage(JSON.stringify({
                        action: 'SetShieldsConfig',
                        isEnabled: typeof cfg.isEnabled === 'boolean' ? cfg.isEnabled : undefined,
                        blockingLevel: typeof cfg.blockingLevel === 'string' ? cfg.blockingLevel : undefined,
                        isYouTubeShieldEnabled: typeof cfg.isYouTubeShieldEnabled === 'boolean' ? cfg.isYouTubeShieldEnabled : undefined,
                        blockThirdPartyCookies: typeof cfg.blockThirdPartyCookies === 'boolean' ? cfg.blockThirdPartyCookies : undefined,
                        blockFingerprinting: typeof cfg.blockFingerprinting === 'boolean' ? cfg.blockFingerprinting : undefined,
                        upgradeHttps: typeof cfg.upgradeHttps === 'boolean' ? cfg.upgradeHttps : undefined,
                        sendDnt: typeof cfg.sendDnt === 'boolean' ? cfg.sendDnt : undefined,
                        sendGpc: typeof cfg.sendGpc === 'boolean' ? cfg.sendGpc : undefined
                    }));
                    return { success: true };
                },
                addShieldExclusion: async (site) => {
                    window.ipc.postMessage(JSON.stringify({ action: 'AddShieldExclusion', site }));
                    const next = Array.from(new Set([...(api.__shieldsState.excludedSites || []), site]));
                    api.__shieldsState.excludedSites = next;
                    return { success: true, excludedSites: next };
                },
                removeShieldExclusion: async (site) => {
                    window.ipc.postMessage(JSON.stringify({ action: 'RemoveShieldExclusion', site }));
                    const next = (api.__shieldsState.excludedSites || []).filter(s => s !== site);
                    api.__shieldsState.excludedSites = next;
                    return { success: true, excludedSites: next };
                },
                onShieldsUpdate: (cb) => {
                    api.__shieldsListeners.add(cb);
                    return () => api.__shieldsListeners.delete(cb);
                },
                __onShieldsUpdate: (stats) => {
                    api.__shieldsState = { ...api.__shieldsState, ...stats };
                    while (api.__shieldsResolvers.length > 0) {
                        const r = api.__shieldsResolvers.shift();
                        try { r(api.__shieldsState); } catch {}
                    }
                    for (const cb of api.__shieldsListeners) {
                        try { cb(api.__shieldsState); } catch {}
                    }
                },
                getHistory: async () => {
                    try {
                        return JSON.parse(localStorage.getItem('mark_history') || '[]');
                    } catch { return []; }
                },
                addHistoryItem: async (item) => {
                    try {
                        if (api.isIncognito) return false;
                        if (!item || !item.url || item.url.startsWith('about:') || item.url.startsWith('mark:')) return false;
                        const hist = JSON.parse(localStorage.getItem('mark_history') || '[]');
                        const now = Date.now();
                        if (hist.length > 0 && hist[0].url === item.url && (now - (hist[0].timestamp || 0)) < 15000) {
                            if (item.title && item.title !== item.url && item.title !== 'Loading...') {
                                hist[0].title = item.title;
                            }
                            if (item.favicon) hist[0].favicon = item.favicon;
                            hist[0].timestamp = now;
                        } else {
                            hist.unshift({
                                ...item,
                                title: item.title || item.url,
                                id: `${now}-${Math.random().toString(36).slice(2, 7)}`,
                                timestamp: now
                            });
                            if (hist.length > 500) hist.pop();
                        }
                        localStorage.setItem('mark_history', JSON.stringify(hist));
                        return true;
                    } catch { return false; }
                },
                clearHistory: async () => {
                    localStorage.removeItem('mark_history');
                    return true;
                },
                removeHistoryItem: async (id) => {
                    try {
                        let hist = JSON.parse(localStorage.getItem('mark_history') || '[]');
                        hist = hist.filter(h => h.id !== id);
                        localStorage.setItem('mark_history', JSON.stringify(hist));
                        return true;
                    } catch { return false; }
                },
                deleteHistoryItem: async (id) => api.removeHistoryItem(id),
                __clearDataResolvers: [],
                clearBrowsingData: (options) => {
                    const opts = options || { timeRange: 'all', history: true, cookies: true, cache: true, downloads: false };
                    try {
                        if (opts.history) {
                            if (opts.timeRange === 'all') {
                                localStorage.removeItem('mark_history');
                            } else {
                                const minsMap = { '15m': 15, '1h': 60, '24h': 1440, '7d': 10080, '4w': 40320 };
                                const mins = minsMap[opts.timeRange] || 60;
                                const cutoff = Date.now() - mins * 60 * 1000;
                                const hist = JSON.parse(localStorage.getItem('mark_history') || '[]');
                                localStorage.setItem('mark_history', JSON.stringify(hist.filter(h => (h.timestamp || 0) < cutoff)));
                            }
                        }
                    } catch {}
                    return new Promise((resolve) => {
                        api.__clearDataResolvers.push(resolve);
                        window.ipc.postMessage(JSON.stringify({
                            action: 'ClearBrowsingData',
                            timeRange: opts.timeRange || 'all',
                            history: !!opts.history,
                            cookies: !!opts.cookies,
                            cache: !!opts.cache,
                            downloads: !!opts.downloads,
                            keepLogins: opts.keepLogins !== false
                        }));
                        setTimeout(() => {
                            const idx = api.__clearDataResolvers.indexOf(resolve);
                            if (idx !== -1) {
                                api.__clearDataResolvers.splice(idx, 1);
                                resolve({ success: true });
                            }
                        }, 4000);
                    });
                },
                __onClearBrowsingDataDone: (ok) => {
                    while (api.__clearDataResolvers.length > 0) {
                        const r = api.__clearDataResolvers.shift();
                        try { r({ success: !!ok }); } catch {}
                    }
                },
                printPage: (tabId) => {
                    window.ipc.postMessage(JSON.stringify({ action: 'PrintPage', tabId: tabId || '' }));
                },
                savePageAsPdf: (tabId) => {
                    window.ipc.postMessage(JSON.stringify({ action: 'SavePageAsPdf', tabId: tabId || '' }));
                },
                setZoom: (tabId, zoom) => {
                    window.ipc.postMessage(JSON.stringify({ action: 'SetZoom', tabId: tabId || '', zoom }));
                },
                zoomDelta: (tabId, delta) => {
                    window.ipc.postMessage(JSON.stringify({ action: 'ZoomDelta', tabId: tabId || '', delta }));
                },
                __siteInfoResolvers: [],
                getSiteInfo: (url) => {
                    return new Promise((resolve) => {
                        api.__siteInfoResolvers.push(resolve);
                        window.ipc.postMessage(JSON.stringify({ action: 'GetSiteInfo', url: url || '' }));
                        setTimeout(() => {
                            const idx = api.__siteInfoResolvers.indexOf(resolve);
                            if (idx !== -1) {
                                api.__siteInfoResolvers.splice(idx, 1);
                                resolve(null);
                            }
                        }, 1500);
                    });
                },
                __onSiteInfo: (info) => {
                    while (api.__siteInfoResolvers.length > 0) {
                        const r = api.__siteInfoResolvers.shift();
                        try { r(info); } catch {}
                    }
                },
                setSitePermission: async (url, kind, state) => {
                    window.ipc.postMessage(JSON.stringify({ action: 'SetSitePermission', url, kind, state }));
                    return true;
                },
                __defaultBrowserResolvers: [],
                getDefaultBrowserStatus: () => {
                    return new Promise((resolve) => {
                        api.__defaultBrowserResolvers.push(resolve);
                        window.ipc.postMessage(JSON.stringify({ action: 'GetDefaultBrowserStatus' }));
                        setTimeout(() => {
                            const idx = api.__defaultBrowserResolvers.indexOf(resolve);
                            if (idx !== -1) {
                                api.__defaultBrowserResolvers.splice(idx, 1);
                                resolve({ isDefault: false });
                            }
                        }, 1000);
                    });
                },
                __onDefaultBrowserStatus: (res) => {
                    while (api.__defaultBrowserResolvers.length > 0) {
                        const r = api.__defaultBrowserResolvers.shift();
                        try { r(res || { isDefault: false }); } catch {}
                    }
                },
                setDefaultBrowser: async () => {
                    window.ipc.postMessage(JSON.stringify({ action: 'SetDefaultBrowser' }));
                    return { success: true };
                },
                __crashRecoveryResolvers: [],
                getCrashRecovery: () => {
                    return new Promise((resolve) => {
                        api.__crashRecoveryResolvers.push(resolve);
                        window.ipc.postMessage(JSON.stringify({ action: 'GetCrashRecovery' }));
                        setTimeout(() => {
                            const idx = api.__crashRecoveryResolvers.indexOf(resolve);
                            if (idx !== -1) {
                                api.__crashRecoveryResolvers.splice(idx, 1);
                                resolve(null);
                            }
                        }, 1000);
                    });
                },
                __onCrashRecovery: (data) => {
                    while (api.__crashRecoveryResolvers.length > 0) {
                        const r = api.__crashRecoveryResolvers.shift();
                        try { r(data || null); } catch {}
                    }
                },
                saveSessionTabs: (tabs, activeTabId) => {
                    if (api.isIncognito || api.isAppMode) return;
                    window.ipc.postMessage(JSON.stringify({ action: 'SaveSessionTabs', tabs, activeTabId }));
                },
                dismissCrashRecovery: () => {
                    window.ipc.postMessage(JSON.stringify({ action: 'DismissCrashRecovery' }));
                },
                installPageAsApp: async (data) => {
                    if (!data || !data.url) return { success: false, error: 'Missing URL' };
                    window.ipc.postMessage(JSON.stringify({ action: 'InstallPageAsApp', url: data.url, title: data.title || 'Mark App' }));
                    return { success: true };
                },
                openIncognito: () => {
                    window.ipc.postMessage(JSON.stringify({ action: 'OpenIncognito' }));
                },
                __downloadsResolvers: [],
                __downloadProgressListeners: new Set(),
                __downloadCompleteListeners: new Set(),
                getDownloads: () => {
                    return new Promise((resolve) => {
                        api.__downloadsResolvers.push(resolve);
                        window.ipc.postMessage(JSON.stringify({ action: 'GetDownloads' }));
                        setTimeout(() => {
                            const idx = api.__downloadsResolvers.indexOf(resolve);
                            if (idx !== -1) {
                                api.__downloadsResolvers.splice(idx, 1);
                                resolve({ active: [], history: [] });
                            }
                        }, 1500);
                    });
                },
                __onDownloadsList: (data) => {
                    while (api.__downloadsResolvers.length > 0) {
                        const r = api.__downloadsResolvers.shift();
                        try { r(data || { active: [], history: [] }); } catch {}
                    }
                },
                onDownloadProgress: (cb) => {
                    api.__downloadProgressListeners.add(cb);
                    return () => api.__downloadProgressListeners.delete(cb);
                },
                __onDownloadProgress: (item) => {
                    for (const cb of api.__downloadProgressListeners) {
                        try { cb(item); } catch {}
                    }
                },
                onDownloadComplete: (cb) => {
                    api.__downloadCompleteListeners.add(cb);
                    return () => api.__downloadCompleteListeners.delete(cb);
                },
                __onDownloadComplete: (item) => {
                    for (const cb of api.__downloadCompleteListeners) {
                        try { cb(item); } catch {}
                    }
                },
                __downloadTabStartedListeners: new Set(),
                onDownloadTabStarted: (cb) => {
                    api.__downloadTabStartedListeners.add(cb);
                    return () => api.__downloadTabStartedListeners.delete(cb);
                },
                __onDownloadTabStarted: (tabId) => {
                    for (const cb of api.__downloadTabStartedListeners) {
                        try { cb(tabId); } catch {}
                    }
                },
                startDownload: async (url) => {
                    if (!url) return false;
                    window.ipc.postMessage(JSON.stringify({ action: 'StartDownload', url }));
                    return true;
                },
                __pdfSavePending: new Map(),
                __pdfSaveCounter: 0,
                savePdfDownload: (fileName, base64Data) => new Promise((resolve) => {
                    const requestId = `pdfsave-${Date.now()}-${++api.__pdfSaveCounter}`;
                    const timer = setTimeout(() => {
                        api.__pdfSavePending.delete(requestId);
                        resolve({ ok: false, error: 'Save timed out' });
                    }, 30000);
                    api.__pdfSavePending.set(requestId, { resolve, timer });
                    window.ipc.postMessage(JSON.stringify({
                        action: 'SavePdfDownload',
                        requestId,
                        fileName,
                        base64Data
                    }));
                }),
                __onPdfSaveResult: (requestId, res) => {
                    const entry = api.__pdfSavePending.get(requestId);
                    if (entry) {
                        clearTimeout(entry.timer);
                        api.__pdfSavePending.delete(requestId);
                        try { entry.resolve(res); } catch {}
                    }
                },
                __pdfFetchPending: new Map(),
                __pdfFetchCounter: 0,
                fetchRemotePdf: (url) => new Promise((resolve) => {
                    const requestId = `pdffetch-${Date.now()}-${++api.__pdfFetchCounter}`;
                    const timer = setTimeout(() => {
                        api.__pdfFetchPending.delete(requestId);
                        resolve({ ok: false, error: 'Fetching PDF timed out' });
                    }, 65000);
                    api.__pdfFetchPending.set(requestId, { resolve, timer });
                    window.ipc.postMessage(JSON.stringify({
                        action: 'FetchRemotePdf',
                        requestId,
                        url
                    }));
                }),
                __onPdfFetchResult: (requestId, res) => {
                    const entry = api.__pdfFetchPending.get(requestId);
                    if (entry) {
                        clearTimeout(entry.timer);
                        api.__pdfFetchPending.delete(requestId);
                        try { entry.resolve(res); } catch {}
                    }
                },
                pauseDownload: async (id) => {
                    window.ipc.postMessage(JSON.stringify({ action: 'PauseDownload', id }));
                    return true;
                },
                resumeDownload: async (id) => {
                    window.ipc.postMessage(JSON.stringify({ action: 'ResumeDownload', id }));
                    return true;
                },
                resumeHistoryDownload: async (id, forceRestart = false) => {
                    window.ipc.postMessage(JSON.stringify({ action: 'ResumeHistoryDownload', id, forceRestart: !!forceRestart }));
                    return true;
                },
                cancelDownload: async (id) => {
                    window.ipc.postMessage(JSON.stringify({ action: 'CancelDownload', id }));
                    return true;
                },
                openDownloadedFile: async (path) => {
                    window.ipc.postMessage(JSON.stringify({ action: 'OpenDownloadedFile', path }));
                    return '';
                },
                showDownloadedItemInFolder: async (path) => {
                    window.ipc.postMessage(JSON.stringify({ action: 'ShowDownloadedItemInFolder', path }));
                    return true;
                },
                openDownloadsFolder: async () => {
                    window.ipc.postMessage(JSON.stringify({ action: 'OpenDownloadsFolder' }));
                    return '';
                },
                clearDownloadHistory: async () => {
                    window.ipc.postMessage(JSON.stringify({ action: 'ClearDownloadHistory' }));
                    return true;
                },
                removeDownloadHistoryItem: async (id) => {
                    window.ipc.postMessage(JSON.stringify({ action: 'RemoveDownloadHistoryItem', id }));
                    return true;
                },
                __askSaveResolvers: [],
                getAskSavePath: () => {
                    return new Promise((resolve) => {
                        api.__askSaveResolvers.push(resolve);
                        window.ipc.postMessage(JSON.stringify({ action: 'GetAskSavePath' }));
                        setTimeout(() => {
                            const idx = api.__askSaveResolvers.indexOf(resolve);
                            if (idx !== -1) {
                                api.__askSaveResolvers.splice(idx, 1);
                                resolve(false);
                            }
                        }, 1500);
                    });
                },
                __onAskSavePath: (val) => {
                    while (api.__askSaveResolvers.length > 0) {
                        const r = api.__askSaveResolvers.shift();
                        try { r(!!val); } catch {}
                    }
                },
                setAskSavePath: (ask) => {
                    window.ipc.postMessage(JSON.stringify({ action: 'SetAskSavePath', enable: !!ask }));
                },
                __extractResolvers: new Map(),
                extractTabsText: (tabIds, script) => {
                    const reqId = 'ext-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7);
                    return new Promise((resolve) => {
                        const timer = setTimeout(() => {
                            if (api.__extractResolvers.has(reqId)) {
                                api.__extractResolvers.delete(reqId);
                                resolve({});
                            }
                        }, 3500);
                        api.__extractResolvers.set(reqId, (res) => {
                            clearTimeout(timer);
                            resolve(res || {});
                        });
                        window.ipc.postMessage(JSON.stringify({
                            action: 'ExtractTabsText',
                            requestId: reqId,
                            tabIds: Array.isArray(tabIds) ? tabIds : [],
                            script: String(script || '')
                        }));
                    });
                },
                __onExtractTabsTextResult: (reqId, results) => {
                    const cb = api.__extractResolvers.get(reqId);
                    if (cb) {
                        api.__extractResolvers.delete(reqId);
                        try { cb(results || {}); } catch {}
                    }
                },
                __browserPrefsResolvers: [],
                getBrowserPrefs: () => new Promise((resolve) => {
                    api.__browserPrefsResolvers.push(resolve);
                    window.ipc.postMessage(JSON.stringify({ action: 'GetBrowserPrefs' }));
                    setTimeout(() => {
                        const idx = api.__browserPrefsResolvers.indexOf(resolve);
                        if (idx !== -1) { api.__browserPrefsResolvers.splice(idx, 1); resolve(null); }
                    }, 1500);
                }),
                __onBrowserPrefs: (prefs) => {
                    while (api.__browserPrefsResolvers.length > 0) {
                        const r = api.__browserPrefsResolvers.shift();
                        try { r(prefs); } catch {}
                    }
                },
                setBrowserPrefs: (prefs) => {
                    window.ipc.postMessage(JSON.stringify(Object.assign({ action: 'SetBrowserPrefs' }, prefs || {})));
                },
                __allSitePrefsResolvers: [],
                getAllSitePrefs: () => new Promise((resolve) => {
                    api.__allSitePrefsResolvers.push(resolve);
                    window.ipc.postMessage(JSON.stringify({ action: 'GetAllSitePrefs' }));
                    setTimeout(() => {
                        const idx = api.__allSitePrefsResolvers.indexOf(resolve);
                        if (idx !== -1) { api.__allSitePrefsResolvers.splice(idx, 1); resolve({ zoomByHost: {}, permissionsByOrigin: {} }); }
                    }, 1500);
                }),
                __onAllSitePrefs: (data) => {
                    while (api.__allSitePrefsResolvers.length > 0) {
                        const r = api.__allSitePrefsResolvers.shift();
                        try { r(data); } catch {}
                    }
                },
                resetSiteZoom: (host) => {
                    window.ipc.postMessage(JSON.stringify({ action: 'ResetSiteZoom', host }));
                },
                clearAllSitePermissions: () => {
                    window.ipc.postMessage(JSON.stringify({ action: 'ClearAllSitePermissions' }));
                },
                __updateResolvers: [],
                checkForUpdates: (repo) => new Promise((resolve) => {
                    api.__updateResolvers.push(resolve);
                    window.ipc.postMessage(JSON.stringify({ action: 'CheckForUpdates', repo: String(repo || '') }));
                    setTimeout(() => {
                        const idx = api.__updateResolvers.indexOf(resolve);
                        if (idx !== -1) { api.__updateResolvers.splice(idx, 1); resolve({ status: 'error', currentVersion: '1.1.0', error: 'Update check timed out' }); }
                    }, 12000);
                }),
                __onUpdateCheckResult: (res) => {
                    while (api.__updateResolvers.length > 0) {
                        const r = api.__updateResolvers.shift();
                        try { r(res); } catch {}
                    }
                },
                __aiConfigResolvers: [],
                __aiChatPending: new Map(),
                __aiReqCounter: 0,
                getAiConfig: () => new Promise((resolve) => {
                    api.__aiConfigResolvers.push(resolve);
                    window.ipc.postMessage(JSON.stringify({ action: 'GetAiConfig' }));
                    setTimeout(() => {
                        const idx = api.__aiConfigResolvers.indexOf(resolve);
                        if (idx !== -1) {
                            api.__aiConfigResolvers.splice(idx, 1);
                            resolve(null);
                        }
                    }, 5000);
                }),
                saveAiConfig: (config) => {
                    window.ipc.postMessage(JSON.stringify({ action: 'SaveAiConfig', config }));
                    return Promise.resolve(true);
                },
                __onAiConfig: (cfg) => {
                    while (api.__aiConfigResolvers.length > 0) {
                        const r = api.__aiConfigResolvers.shift();
                        try { r(cfg); } catch {}
                    }
                },
                aiChat: (payload) => new Promise((resolve) => {
                    const requestId = `ai-${Date.now()}-${++api.__aiReqCounter}`;
                    const timer = setTimeout(() => {
                        api.__aiChatPending.delete(requestId);
                        resolve({ ok: false, error: 'AI request timed out after 100 seconds.' });
                    }, 100000);
                    api.__aiChatPending.set(requestId, { resolve, timer });
                    window.ipc.postMessage(JSON.stringify({ action: 'AiChatRequest', requestId, payload }));
                }),
                __onAiChatResult: (requestId, res) => {
                    const entry = api.__aiChatPending.get(requestId);
                    if (entry) {
                        clearTimeout(entry.timer);
                        api.__aiChatPending.delete(requestId);
                        try { entry.resolve(res); } catch {}
                    }
                },
                __tabSleepListeners: new Set(),
                onTabSleepChanged: (cb) => {
                    api.__tabSleepListeners.add(cb);
                    return () => api.__tabSleepListeners.delete(cb);
                },
                __onTabSleepChanged: (tabId, isSleeping) => {
                    for (const cb of api.__tabSleepListeners) {
                        try { cb(tabId, !!isSleeping); } catch {}
                    }
                },
                __searchSelectionListeners: new Set(),
                onSearchSelection: (cb) => {
                    api.__searchSelectionListeners.add(cb);
                    return () => api.__searchSelectionListeners.delete(cb);
                },
                __onSearchSelection: (text) => {
                    for (const cb of api.__searchSelectionListeners) {
                        try { cb(text); } catch {}
                    }
                },
                __clipReadPending: new Map(),
                __clipReadCounter: 0,
                readClipboardText: () => new Promise((resolve) => {
                    const requestId = `clip-${Date.now()}-${++api.__clipReadCounter}`;
                    const timer = setTimeout(() => {
                        api.__clipReadPending.delete(requestId);
                        resolve('');
                    }, 1500);
                    api.__clipReadPending.set(requestId, { resolve, timer });
                    window.ipc.postMessage(JSON.stringify({ action: 'ReadClipboardText', requestId }));
                }),
                __onClipboardText: (requestId, text) => {
                    const entry = api.__clipReadPending.get(requestId);
                    if (entry) {
                        clearTimeout(entry.timer);
                        api.__clipReadPending.delete(requestId);
                        try { entry.resolve(typeof text === 'string' ? text : ''); } catch {}
                    }
                },
                getNewTabOverrideUrl: async () => null,
                getPathForFile: () => '',
                openLocalFile: () => {},
                copyText: (text) => {
                    if (typeof text === 'string') {
                        window.ipc.postMessage(JSON.stringify({ action: 'CopyText', text }));
                    }
                    try { navigator.clipboard?.writeText(text)?.catch?.(() => {}); } catch {}
                },
                __foundListeners: new Set(),
                findInPage: (text, opts) => {
                    window.ipc.postMessage(JSON.stringify({
                        action: 'FindInPage',
                        text: text || '',
                        forward: opts && opts.forward !== undefined ? !!opts.forward : true,
                        findNext: !!(opts && opts.findNext)
                    }));
                },
                stopFindInPage: () => {
                    window.ipc.postMessage(JSON.stringify({ action: 'StopFindInPage' }));
                },
                onFoundInPage: (cb) => {
                    api.__foundListeners.add(cb);
                    return () => api.__foundListeners.delete(cb);
                },
                __onFoundInPage: (res) => {
                    for (const cb of api.__foundListeners) {
                        try { cb(res); } catch {}
                    }
                },
                __mediaResolvers: [],
                __mediaAudioListeners: new Set(),
                onMediaAudioChanged: (cb) => {
                    api.__mediaAudioListeners.add(cb);
                    return () => api.__mediaAudioListeners.delete(cb);
                },
                __onMediaAudioChanged: (hasPlaying) => {
                    for (const cb of api.__mediaAudioListeners) {
                        try { cb(!!hasPlaying); } catch {}
                    }
                },
                queryMedia: () => {
                    return new Promise((resolve) => {
                        api.__mediaResolvers.push(resolve);
                        window.ipc.postMessage(JSON.stringify({ action: 'QueryMedia' }));
                        setTimeout(() => {
                            const idx = api.__mediaResolvers.indexOf(resolve);
                            if (idx !== -1) {
                                api.__mediaResolvers.splice(idx, 1);
                                resolve(null);
                            }
                        }, 1200);
                    });
                },
                __onMediaResult: (info) => {
                    while (api.__mediaResolvers.length > 0) {
                        const r = api.__mediaResolvers.shift();
                        try { r(info); } catch {}
                    }
                },
                controlMedia: (tabId, script) => {
                    window.ipc.postMessage(JSON.stringify({ action: 'ControlMedia', tabId, script }));
                },
                triggerPiP: (tabId) => {
                    window.ipc.postMessage(JSON.stringify({ action: 'TriggerPiP', tabId: tabId || '' }));
                },
                webviewPreloadPath: '',

                // Native Chromium Multi-WebView Tab Controls
                __activeOverlays: new Map(),
                __wantContentVisible: false,
                setContentBounds: (bounds) => {
                    window.ipc.postMessage(JSON.stringify({
                        action: 'SetBounds',
                        x: bounds.x,
                        y: bounds.y,
                        width: bounds.width,
                        height: bounds.height
                    }));
                },
                setContentVisible: (visible) => {
                    api.__wantContentVisible = !!visible;
                    window.ipc.postMessage(JSON.stringify({
                        action: 'SetVisible',
                        visible: api.__wantContentVisible
                    }));
                },
                setLayout: (panes) => {
                    api.__wantContentVisible = Array.isArray(panes) && panes.some(p => p.visible);
                    window.ipc.postMessage(JSON.stringify({
                        action: 'SetLayout',
                        panes: panes || []
                    }));
                },
                setOverlayOpen: (key, isOpen, rectOrRects) => {
                    if (isOpen) {
                        const list = Array.isArray(rectOrRects)
                            ? rectOrRects
                            : [rectOrRects || { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight }];
                        api.__activeOverlays.set(key, list);
                    } else {
                        api.__activeOverlays.delete(key);
                    }
                    const rects = Array.from(api.__activeOverlays.values()).flat();
                    window.ipc.postMessage(JSON.stringify({
                        action: 'SetOverlay',
                        active: rects.length > 0,
                        rects
                    }));
                },
                navigateTab: (tabId, url) => {
                    window.ipc.postMessage(JSON.stringify({
                        action: 'Navigate',
                        tabId: tabId,
                        url: url
                    }));
                },
                switchTab: (tabId, url) => {
                    window.ipc.postMessage(JSON.stringify({
                        action: 'SwitchTab',
                        tabId: tabId,
                        url: url || ''
                    }));
                },
                closeTab: (tabId) => {
                    window.ipc.postMessage(JSON.stringify({
                        action: 'CloseTab',
                        tabId: tabId
                    }));
                },
                setTabMuted: (tabId, muted) => {
                    window.ipc.postMessage(JSON.stringify({
                        action: 'SetTabMuted',
                        tabId: tabId,
                        muted: !!muted
                    }));
                },
                goBack: (tabId) => window.ipc.postMessage(JSON.stringify({ action: 'GoBack', tabId: tabId || undefined })),
                goForward: (tabId) => window.ipc.postMessage(JSON.stringify({ action: 'GoForward', tabId: tabId || undefined })),
                reload: (tabId) => window.ipc.postMessage(JSON.stringify({ action: 'Reload', tabId: tabId || undefined })),
                setFocusedTab: (tabId) => window.ipc.postMessage(JSON.stringify({ action: 'SetFocusedTab', tabId })),

                // Registered callbacks for Rust child webview updates
                __tabListeners: new Set(),
                onTabUpdate: (cb) => {
                    api.__tabListeners.add(cb);
                    return () => api.__tabListeners.delete(cb);
                },
                __onTabUpdate: (tabId, data) => {
                    for (const cb of api.__tabListeners) {
                        try { cb(tabId, data); } catch (e) { console.error(e); }
                    }
                },
                __tabFocusListeners: new Set(),
                onTabFocus: (cb) => {
                    api.__tabFocusListeners.add(cb);
                    return () => api.__tabFocusListeners.delete(cb);
                },
                __onTabFocus: (tabId) => {
                    for (const cb of api.__tabFocusListeners) {
                        try { cb(tabId); } catch (e) { console.error(e); }
                    }
                },
                __returnHomeListeners: new Set(),
                onReturnToHome: (cb) => {
                    api.__returnHomeListeners.add(cb);
                    return () => api.__returnHomeListeners.delete(cb);
                },
                __onReturnToHome: (tabId) => {
                    for (const cb of api.__returnHomeListeners) {
                        try { cb(tabId); } catch (e) { console.error(e); }
                    }
                },
                __closeTabListeners: new Set(),
                onCloseTab: (cb) => {
                    api.__closeTabListeners.add(cb);
                    return () => api.__closeTabListeners.delete(cb);
                },
                __onCloseTab: (tabId) => {
                    for (const cb of api.__closeTabListeners) {
                        try { cb(tabId); } catch (e) { console.error(e); }
                    }
                },
                __globalPointerListeners: new Set(),
                onGlobalPointerDown: (cb) => {
                    api.__globalPointerListeners.add(cb);
                    return () => api.__globalPointerListeners.delete(cb);
                },
                __onGlobalPointerDown: () => {
                    for (const cb of api.__globalPointerListeners) {
                        try { cb(); } catch (e) { console.error(e); }
                    }
                },

                // Native Chrome Extensions Bridge
                __extPendingResolvers: new Map(),
                __extListResolvers: [],
                __extUpdateListeners: new Set(),
                onExtensionsUpdate: (cb) => {
                    api.__extUpdateListeners.add(cb);
                    return () => api.__extUpdateListeners.delete(cb);
                },
                getExtensions: () => {
                    return new Promise((resolve) => {
                        api.__extListResolvers.push(resolve);
                        window.ipc.postMessage(JSON.stringify({ action: 'GetExtensions' }));
                        setTimeout(() => {
                            const idx = api.__extListResolvers.indexOf(resolve);
                            if (idx !== -1) {
                                api.__extListResolvers.splice(idx, 1);
                                resolve([]);
                            }
                        }, 3000);
                    });
                },
                installExtensionFromStore: (idOrUrl) => {
                    const m = (idOrUrl || '').match(/([a-p]{32})/i);
                    const extId = m ? m[1].toLowerCase() : (idOrUrl || '').trim();
                    return new Promise((resolve) => {
                        if (!extId || extId.length !== 32) {
                            resolve({ success: false, error: 'Invalid Chrome extension ID or URL' });
                            return;
                        }
                        api.__extPendingResolvers.set(extId, resolve);
                        window.ipc.postMessage(JSON.stringify({ action: 'InstallExtension', extId }));
                    });
                },
                toggleExtension: async (extId, enable) => {
                    window.ipc.postMessage(JSON.stringify({ action: 'ToggleExtension', extId, enable: !!enable }));
                    return { success: true, enabled: !!enable };
                },
                setExtensionOption: async (extId, option, enable) => {
                    window.ipc.postMessage(JSON.stringify({ action: 'SetExtensionOption', extId, option, enable: !!enable }));
                    return { success: true, enabled: !!enable };
                },
                setExtensionShortcut: async (extId, command, shortcut) => {
                    window.ipc.postMessage(JSON.stringify({ action: 'SetExtensionShortcut', extId, command, shortcut: shortcut || '' }));
                    return true;
                },
                removeExtension: async (extId) => {
                    window.ipc.postMessage(JSON.stringify({ action: 'RemoveExtension', extId }));
                    return { success: true };
                },
                openExtensionPopup: async (extId) => {
                    api.__extPopupOpenedAt = Date.now();
                    window.ipc.postMessage(JSON.stringify({ action: 'OpenExtensionPopup', extId }));
                    return { success: true };
                },
                closeExtensionPopup: () => {
                    window.ipc.postMessage(JSON.stringify({ action: 'CloseExtensionPopup' }));
                },
                __onExtensionsList: (list) => {
                    while (api.__extListResolvers.length > 0) {
                        const r = api.__extListResolvers.shift();
                        try { r(list); } catch (e) { console.error(e); }
                    }
                    for (const cb of api.__extUpdateListeners) {
                        try { cb(list); } catch (e) { console.error(e); }
                    }
                },
                __onExtensionInstallResult: (extId, res) => {
                    const r = api.__extPendingResolvers.get(extId);
                    if (r) {
                        api.__extPendingResolvers.delete(extId);
                        try { r(res); } catch (e) { console.error(e); }
                    }
                }
            };

            window.markAPI = api;
            window.electronAPI = api; // Backwards-compatible alias for any remaining call sites

            // Global interception of target="_blank" and window.open across frames
            window.addEventListener('message', (e) => {
                if (e.data && e.data.type === 'mark:open-tab' && e.data.url) {
                    if (window.__onOpenNewTab) {
                        window.__onOpenNewTab(e.data.url);
                    }
                }
            });

            // Prevent native XBUTTON down navigation and close open extension popup on shell clicks
            window.addEventListener('mousedown', (e) => {
                if (e.button === 3 || e.button === 4) {
                    e.preventDefault();
                }
                if (api.__extPopupOpenedAt && Date.now() - api.__extPopupOpenedAt > 250) {
                    api.__extPopupOpenedAt = 0;
                    api.closeExtensionPopup();
                }
            }, true);

            // Auto-hide minimal overlay scrollbar state for UI shell
            let uiScrollTimer = null;
            const markUiScrolling = () => {
                document.documentElement.classList.add('mark-scrolling');
                if (uiScrollTimer) clearTimeout(uiScrollTimer);
                uiScrollTimer = setTimeout(() => {
                    document.documentElement.classList.remove('mark-scrolling');
                }, 900);
            };
            window.addEventListener('wheel', markUiScrolling, { passive: true, capture: true });
            window.addEventListener('scroll', markUiScrolling, { passive: true, capture: true });
            window.addEventListener('mousemove', (e) => {
                const nearEdge = e.clientX >= window.innerWidth - 16 || e.clientY >= window.innerHeight - 16;
                document.documentElement.classList.toggle('mark-scrollbar-hover', nearEdge);
            }, { passive: true });

            // Forward extension keyboard shortcuts (e.g. Ctrl+M for Hyde) from UI shell
            window.addEventListener('keydown', (e) => {
                const tag = e.target && e.target.tagName;
                if (tag === 'INPUT' || tag === 'TEXTAREA') return;
                if (e.target && e.target.closest && e.target.closest('[data-recording-shortcut="true"]')) return;
                if ((e.ctrlKey || e.altKey) && !['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) {
                    const parts = [];
                    if (e.ctrlKey) parts.push('Ctrl');
                    if (e.altKey) parts.push('Alt');
                    if (e.shiftKey) parts.push('Shift');
                    const k = e.key.length === 1 ? e.key.toUpperCase() : e.key;
                    parts.push(k);
                    const combo = parts.join('+');
                    if (!['Ctrl+C','Ctrl+V','Ctrl+X','Ctrl+A','Ctrl+Z','Ctrl+Y','Ctrl+F','Ctrl+T','Ctrl+W','Ctrl+L','Ctrl+R','Ctrl+K','Ctrl+H','Ctrl+J','Ctrl+P','Ctrl+O','Ctrl+S','Ctrl+N'].includes(combo)) {
                        window.ipc.postMessage(JSON.stringify({ action: 'TriggerExtensionShortcut', shortcut: combo }));
                    }
                }
            }, true);

            console.log('[Mark] Native Chromium / Rust API ready.');
        })();
    "#;

    // 8. Configure Profile & Extensions Directories in %LOCALAPPDATA%\MarkBrowser
    let local_app_data = std::env::var("LOCALAPPDATA").unwrap_or_else(|_| ".".to_string());
    let data_dir = if is_incognito {
        PathBuf::from(&local_app_data)
            .join("MarkBrowser")
            .join(format!("IncognitoProfile_{}", std::process::id()))
    } else {
        PathBuf::from(&local_app_data).join("MarkBrowser").join("ChromiumProfile")
    };
    let _ = fs::create_dir_all(&data_dir);
    let incognito_cleanup_dir = if is_incognito { Some(data_dir.clone()) } else { None };
    let extensions_dir = if is_incognito {
        extensions::sync_incognito_extensions_dir()
    } else {
        extensions::get_extensions_dir()
    };

    let init_script_resolved = init_script
        .replace(
            "__MARK_IS_INCOGNITO__",
            if is_incognito { "true" } else { "false" },
        )
        .replace(
            "__MARK_IS_APP_MODE__",
            if is_app_mode { "true" } else { "false" },
        )
        .replace(
            "__MARK_APP_URL__",
            &serde_json::to_string(&app_url.clone().unwrap_or_default()).unwrap_or_else(|_| "\"\"".to_string()),
        )
        .replace(
            "__MARK_APP_TITLE__",
            &serde_json::to_string(&app_title.clone().unwrap_or_else(|| "Mark App".to_string())).unwrap_or_else(|_| "\"Mark App\"".to_string()),
        )
        .replace(
            "__MARK_INITIAL_URL__",
            &serde_json::to_string(&initial_url.clone().unwrap_or_default()).unwrap_or_else(|_| "\"\"".to_string()),
        );

    let mut web_context = wry::WebContext::new(Some(data_dir));

    // 9. Build UI WebView (Shell containing React TopBar, Sidebar, Omnibar, Modals)
    let ui_builder = WebViewBuilder::new_with_web_context(&mut web_context)
        .with_transparent(true)
        .with_clipboard(true)
        .with_default_context_menus(false)
        .with_back_forward_navigation_gestures(false)
        .with_devtools(true)
        .with_additional_browser_args(MARK_BROWSER_ARGS)
        .with_browser_extensions_enabled(true)
        .with_extensions_path(extensions_dir.clone())
        .with_custom_protocol("mark".into(), protocol_handler)
        .with_initialization_script(&init_script_resolved)
        .with_ipc_handler(ipc_handler)
        .with_url("mark://localhost/index.html");

    let browser_prefs_state = Rc::new(RefCell::new(site_prefs::BrowserPrefs::load()));
    let ui_webview = ui_builder.build(&window)?;
    unsafe {
        if let Ok(settings) = ui_webview.webview().Settings() {
            if let Ok(settings5) = settings.cast::<ICoreWebView2Settings5>() {
                // Disable compositor pinch-zoom on the UI shell so two-finger trackpad pinch
                // events reach PDF Studio (and never awkwardly zoom the whole browser chrome).
                let _ = settings5.SetIsPinchZoomEnabled(false);
            }
        }
    }
    apply_tracking_prevention(&ui_webview, &shields_state.borrow());
    apply_password_autosave(&ui_webview, is_incognito, &browser_prefs_state.borrow());
    {
        use webview2_com::Microsoft::Web::WebView2::Win32::{
            COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN, COREWEBVIEW2_KEY_EVENT_KIND_SYSTEM_KEY_DOWN,
        };
        let proxy_acc = proxy.clone();
        let mut acc_tok: i64 = 0;
        let _ = unsafe {
            ui_webview.controller().add_AcceleratorKeyPressed(
                &webview2_com::AcceleratorKeyPressedEventHandler::create(Box::new(move |_, args| {
                    let Some(args) = args else { return Ok(()); };
                    let mut vkey: u32 = 0;
                    let mut kind = Default::default();
                    let _ = args.VirtualKey(&mut vkey);
                    let _ = args.KeyEventKind(&mut kind);
                    let is_down = kind == COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN
                        || kind == COREWEBVIEW2_KEY_EVENT_KIND_SYSTEM_KEY_DOWN;
                    if is_down && (vkey == 0xA6 || vkey == 0xA7) {
                        let _ = args.SetHandled(true);
                        if vkey == 0xA6 {
                            let _ = proxy_acc.send_event(UserEvent::GoBack { tab_id: None });
                        } else {
                            let _ = proxy_acc.send_event(UserEvent::GoForward { tab_id: None });
                        }
                    }
                    Ok(())
                })),
                &mut acc_tok,
            )
        };
    }

    // 10. Native Chromium Tab Management State
    let mut content_bounds = Rect {
        position: wry::dpi::Position::Logical(wry::dpi::LogicalPosition::new(224.0, 44.0)),
        size: wry::dpi::Size::Logical(wry::dpi::LogicalSize::new(1440.0 - 224.0, 920.0 - 44.0)),
    };
    let mut tab_webviews: HashMap<String, WebView> = HashMap::new();
    let mut detached_download_webviews: HashMap<String, WebView> = HashMap::new();
    let mut tab_hidden_since: HashMap<String, std::time::Instant> = HashMap::new();
    let mut suspended_tabs: std::collections::HashSet<String> = std::collections::HashSet::new();
    let mut audible_tabs: std::collections::HashSet<String> = std::collections::HashSet::new();
    let mut muted_tabs: std::collections::HashSet<String> = std::collections::HashSet::new();
    {
        let proxy_sleep = proxy.clone();
        std::thread::spawn(move || loop {
            std::thread::sleep(std::time::Duration::from_secs(15));
            if proxy_sleep.send_event(UserEvent::SuspendIdleTabs).is_err() {
                break;
            }
        });
    }
    let mut visible_panes: Vec<(String, Rect)> = Vec::new();
    let mut overlay_active: bool = false;
    let mut overlay_rects: Vec<OverlayRect> = Vec::new();
    let mut last_maximized: bool = window.is_maximized();
    let mut last_mouse_nav = std::time::Instant::now() - std::time::Duration::from_secs(2);
    let mut ext_popup_webview: Option<WebView> = None;
    let mut active_tab_id: String = String::new();
    let mut is_content_visible: bool = false;
    let mut media_req_id: u64 = 0;
    let mut media_pending_remaining: usize = 0;
    let mut media_best_result: Option<serde_json::Value> = None;
    let mut pending_extractions: HashMap<String, (usize, serde_json::Map<String, serde_json::Value>)> = HashMap::new();
    let ask_save_path = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(
        downloads::load_ask_save_path(),
    ));
    let mut hyde_hidden: bool = false;

    let mut active_downloads: HashMap<String, ActiveDownloadEntry> = HashMap::new();
    let webview_dl_ops: Rc<RefCell<HashMap<String, ICoreWebView2DownloadOperation>>> =
        Rc::new(RefCell::new(HashMap::new()));
    let mut download_history: Vec<downloads::DownloadItemRecord> = if is_incognito {
        Vec::new()
    } else {
        downloads::load_history()
    };
    let mut direct_dl_seq: u64 = 0;
    let mut tab_urls: HashMap<String, String> = HashMap::new();
    let mut tab_titles: HashMap<String, String> = HashMap::new();
    let mut tab_blocked_counts: HashMap<String, u64> = HashMap::new();
    let mut tab_cert_valid: HashMap<String, bool> = HashMap::new();
    let mut html_fullscreen_tab: Option<String> = None;
    let mut saved_fullscreen_state: Option<SavedFullscreenState> = None;
    let https_upgrade_attempts: Rc<RefCell<HashMap<String, (String, String)>>> =
        Rc::new(RefCell::new(HashMap::new()));
    let http_fallback_hosts: Rc<RefCell<std::collections::HashSet<String>>> =
        Rc::new(RefCell::new(std::collections::HashSet::new()));

    let ui_has_custom_rgn = std::sync::atomic::AtomicBool::new(false);
    let apply_zorder_and_rgn = move |ui_wv: &WebView,
                                tab_wvs: &HashMap<String, WebView>,
                                ext_popup: &Option<WebView>,
                                vis_panes: &[(String, Rect)],
                                ov_active: bool,
                                ov_rects: &[OverlayRect],
                                win: &tao::window::Window| {
        unsafe {
            let ui_hwnd = ui_wv.hwnd().0 as _;
            if ov_active && !ov_rects.is_empty() && !vis_panes.is_empty() {
                let scale = win.scale_factor();
                let win_size = win.inner_size();
                let win_w = win_size.width as i32;
                let win_h = win_size.height as i32;

                // Keep entire UI window except visible child webview holes, then punch back in all active overlays
                let combined = CreateRectRgn(0, 0, win_w.max(1), win_h.max(1));
                for (_tid, p_rect) in vis_panes {
                    let ppos = p_rect.position.to_physical::<i32>(scale);
                    let psize = p_rect.size.to_physical::<i32>(scale);
                    let hole = CreateRectRgn(
                        ppos.x,
                        ppos.y,
                        ppos.x + psize.width.max(1),
                        ppos.y + psize.height.max(1),
                    );
                    CombineRgn(combined, combined, hole, RGN_DIFF);
                    DeleteObject(hole as _);
                }

                for r in ov_rects {
                    let x1 = (r.x * scale).floor() as i32;
                    let y1 = (r.y * scale).floor() as i32;
                    let x2 = ((r.x + r.width) * scale).ceil() as i32;
                    let y2 = ((r.y + r.height) * scale).ceil() as i32;
                    let w = x2.max(x1 + 1);
                    let h = y2.max(y1 + 1);
                    let rad = r.radius.unwrap_or(0.0);
                    let ov_rgn = if rad > 0.5 {
                        let d = (rad * 2.0 * scale).round() as i32;
                        CreateRoundRectRgn(x1, y1, w, h, d, d)
                    } else {
                        CreateRectRgn(x1, y1, w, h)
                    };
                    CombineRgn(combined, combined, ov_rgn, RGN_OR);
                    DeleteObject(ov_rgn as _);
                }

                // Keep UI HWND cleanly above child panes while an overlay menu is active without Z-order ping-pong
                let was_custom = ui_has_custom_rgn.swap(true, std::sync::atomic::Ordering::Relaxed);
                SetWindowRgn(ui_hwnd, combined, 1);
                if !was_custom {
                    SetWindowPos(
                        ui_hwnd,
                        HWND_TOP,
                        0,
                        0,
                        0,
                        0,
                        SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
                    );
                }
            } else {
                let was_custom = ui_has_custom_rgn.swap(false, std::sync::atomic::Ordering::Relaxed);
                if was_custom {
                    SetWindowRgn(ui_hwnd, 0, 1);
                }
                if !vis_panes.is_empty() {
                    for (tid, _) in vis_panes {
                        if let Some(wv) = tab_wvs.get(tid) {
                            SetWindowPos(
                                wv.hwnd().0 as _,
                                HWND_TOP,
                                0,
                                0,
                                0,
                                0,
                                SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
                            );
                        }
                    }
                } else if was_custom {
                    SetWindowPos(
                        ui_hwnd,
                        HWND_TOP,
                        0,
                        0,
                        0,
                        0,
                        SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
                    );
                }
            }
            if let Some(popup_wv) = ext_popup {
                SetWindowPos(
                    popup_wv.hwnd().0 as _,
                    HWND_TOP,
                    0,
                    0,
                    0,
                    0,
                    SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
                );
            }
        }
    };

    println!("[Mark] Native Chromium UI initialized. Ready for tab rendering.");

    let child_webstore_script = r#"
        (function() {
            const host = window.location.hostname || '';

            // 0. Live Theme Color Observer (detects in-page Dark/Light mode switches like Wikipedia & GitHub)
            const detectThemeColor = () => {
                try {
                    const isValid = (c) => {
                        if (!c || typeof c !== 'string') return false;
                        const t = c.trim().toLowerCase();
                        if (!t || t === 'transparent' || t === 'inherit' || t === 'initial' || t === 'unset') return false;
                        if (t.startsWith('rgba') && (t.includes(', 0)') || t.includes(',0)'))) return false;
                        return true;
                    };
                    if (host.includes('youtube.com')) {
                        const masthead = document.querySelector('ytd-masthead, #masthead, #masthead-container');
                        if (masthead) {
                            const mBg = getComputedStyle(masthead).backgroundColor;
                            if (isValid(mBg)) return mBg;
                        }
                        const isDark = document.querySelector('html[dark], ytd-app[dark]') ||
                            document.documentElement?.hasAttribute('dark');
                        return isDark ? '#0f0f0f' : '#ffffff';
                    }
                    try {
                        let curr = document.elementFromPoint(Math.floor(window.innerWidth / 2), 6);
                        while (curr) {
                            const bg = getComputedStyle(curr).backgroundColor;
                            if (isValid(bg)) return bg;
                            curr = curr.parentElement;
                        }
                    } catch {}
                    const topEl = document.querySelector('header, [role="banner"], nav, .mw-page-container, .navbar, .top-bar');
                    if (topEl) {
                        const bg = getComputedStyle(topEl).backgroundColor;
                        if (isValid(bg)) return bg;
                    }
                    if (document.body) {
                        const bg = getComputedStyle(document.body).backgroundColor;
                        if (isValid(bg)) return bg;
                    }
                    if (document.documentElement) {
                        const bg = getComputedStyle(document.documentElement).backgroundColor;
                        if (isValid(bg)) return bg;
                    }
                    return null;
                } catch { return null; }
            };

            let lastSentColor = '';
            let themeTimer = null;
            const scheduleThemeCheck = () => {
                if (themeTimer) clearTimeout(themeTimer);
                themeTimer = setTimeout(() => {
                    const color = detectThemeColor();
                    if (color && color !== lastSentColor && window.ipc) {
                        lastSentColor = color;
                        window.ipc.postMessage(JSON.stringify({ action: 'ThemeColor', color }));
                    }
                }, 120);
            };

            window.addEventListener('DOMContentLoaded', () => {
                scheduleThemeCheck();
                try {
                    const obs = new MutationObserver(() => scheduleThemeCheck());
                    obs.observe(document.documentElement, {
                        attributes: true,
                        attributeFilter: ['class', 'dark', 'data-theme', 'data-color-mode', 'style']
                    });
                    if (document.body) {
                        obs.observe(document.body, {
                            attributes: true,
                            attributeFilter: ['class', 'dark', 'data-theme', 'style']
                        });
                    }
                } catch {}
            });
            window.addEventListener('click', scheduleThemeCheck, true);
            window.addEventListener('pointerdown', () => {
                try {
                    if (window.ipc) {
                        window.ipc.postMessage(JSON.stringify({ action: 'PanePointerDown' }));
                    }
                } catch {}
            }, true);
            window.addEventListener('focus', () => {
                try {
                    if (window.ipc) {
                        window.ipc.postMessage(JSON.stringify({ action: 'PaneFocused' }));
                    }
                } catch {}
            }, true);

            // Overlay minimal scrollbar (no up/down arrows, visible only on hover or scroll)
            const injectScrollbarStyle = () => {
                try {
                    if (document.getElementById('mark-overlay-scrollbar-style')) return;
                    const style = document.createElement('style');
                    style.id = 'mark-overlay-scrollbar-style';
                    style.textContent = `
                        html, body, * {
                            scrollbar-width: thin;
                        }
                        ::-webkit-scrollbar {
                            width: 10px !important;
                            height: 10px !important;
                            background: transparent !important;
                        }
                        ::-webkit-scrollbar-button,
                        ::-webkit-scrollbar-button:single-button,
                        ::-webkit-scrollbar-button:start,
                        ::-webkit-scrollbar-button:end {
                            display: none !important;
                            width: 0 !important;
                            height: 0 !important;
                        }
                        ::-webkit-scrollbar-track,
                        ::-webkit-scrollbar-track-piece,
                        ::-webkit-scrollbar-corner {
                            background: transparent !important;
                            border: none !important;
                        }
                        ::-webkit-scrollbar-thumb {
                            background-color: transparent !important;
                            border: 2px solid transparent !important;
                            border-radius: 9999px !important;
                            background-clip: content-box !important;
                            min-height: 36px !important;
                            box-shadow: none !important;
                        }
                        html.mark-scrolling ::-webkit-scrollbar-thumb,
                        html.mark-scrollbar-hover ::-webkit-scrollbar-thumb {
                            background-color: rgba(140, 140, 152, 0.48) !important;
                        }
                        ::-webkit-scrollbar-thumb:hover,
                        ::-webkit-scrollbar-thumb:active {
                            background-color: rgba(160, 160, 175, 0.78) !important;
                        }
                    `;
                    (document.head || document.documentElement).appendChild(style);
                } catch {}
            };
            if (document.documentElement) {
                injectScrollbarStyle();
            } else {
                window.addEventListener('DOMContentLoaded', injectScrollbarStyle, { once: true });
            }
            let scrollHideTimer = null;
            const markPageScrolling = () => {
                if (document.documentElement) {
                    document.documentElement.classList.add('mark-scrolling');
                }
                if (scrollHideTimer) clearTimeout(scrollHideTimer);
                scrollHideTimer = setTimeout(() => {
                    if (document.documentElement) {
                        document.documentElement.classList.remove('mark-scrolling');
                    }
                }, 900);
            };
            window.addEventListener('wheel', markPageScrolling, { passive: true, capture: true });
            window.addEventListener('scroll', markPageScrolling, { passive: true, capture: true });
            window.addEventListener('touchmove', markPageScrolling, { passive: true, capture: true });
            window.addEventListener('mousemove', (e) => {
                if (!document.documentElement) return;
                const nearScrollbar = e.clientX >= window.innerWidth - 18 || e.clientY >= window.innerHeight - 18;
                document.documentElement.classList.toggle('mark-scrollbar-hover', nearScrollbar);
            }, { passive: true });
            window.addEventListener('mouseleave', () => {
                if (document.documentElement) {
                    document.documentElement.classList.remove('mark-scrollbar-hover');
                }
            }, { passive: true });
            let lastMouseNavAt = 0;
            const triggerMouseNav = (action, e) => {
                const now = Date.now();
                if (e) {
                    e.preventDefault();
                    e.stopPropagation();
                }
                if (now - lastMouseNavAt < 200) return;
                lastMouseNavAt = now;
                try {
                    if (window.ipc) {
                        window.ipc.postMessage(JSON.stringify({ action }));
                    }
                } catch {}
            };
            const handleChildMouseNav = (e) => {
                if (e.button === 3) {
                    triggerMouseNav('MouseBack', e);
                } else if (e.button === 4) {
                    triggerMouseNav('MouseForward', e);
                }
            };
            window.addEventListener('mousedown', (e) => {
                if (e.button === 3 || e.button === 4) {
                    e.preventDefault();
                    e.stopPropagation();
                }
            }, true);
            window.addEventListener('mouseup', handleChildMouseNav, true);
            window.addEventListener('pointerup', handleChildMouseNav, true);
            window.addEventListener('auxclick', handleChildMouseNav, true);

            // Browser-wide selection right-click overlay menu (Copy & Web Search) inside Shadow DOM
            (() => {
                let hostEl = null;
                let closeFn = null;
                const removeMenu = () => {
                    if (hostEl && hostEl.parentNode) hostEl.parentNode.removeChild(hostEl);
                    hostEl = null;
                    closeFn = null;
                };
                const getSelectedText = (target) => {
                    try {
                        if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
                            const s = target.selectionStart, e = target.selectionEnd;
                            if (typeof s === 'number' && typeof e === 'number' && e > s) {
                                return target.value.slice(s, e).trim();
                            }
                        }
                        const sel = window.getSelection();
                        if (sel && !sel.isCollapsed) return sel.toString().trim();
                    } catch {}
                    return '';
                };
                const showMenu = (x, y, text) => {
                    removeMenu();
                    hostEl = document.createElement('div');
                    hostEl.style.cssText = 'position:fixed;inset:0;z-index:2147483647;pointer-events:none;';
                    const shadow = hostEl.attachShadow({ mode: 'closed' });
                    const preview = text.length > 24 ? text.slice(0, 24) + '\u2026' : text;
                    const menu = document.createElement('div');
                    menu.style.cssText = [
                        'position:fixed',
                        'pointer-events:auto',
                        'min-width:196px',
                        'max-width:260px',
                        'background:rgba(26,24,28,0.96)',
                        'backdrop-filter:blur(16px)',
                        'border:1px solid rgba(255,255,255,0.14)',
                        'border-radius:12px',
                        'padding:6px',
                        'box-shadow:0 18px 42px rgba(0,0,0,0.65)',
                        'font-family:system-ui,-apple-system,Segoe UI,sans-serif',
                        'font-size:12px',
                        'color:rgb(231,229,228)',
                        'user-select:none',
                        'left:' + Math.max(8, Math.min(x, window.innerWidth - 220)) + 'px',
                        'top:' + Math.max(8, Math.min(y, window.innerHeight - 96)) + 'px'
                    ].join(';');

                    const makeBtn = (iconSvg, labelHtml, onClick) => {
                        const b = document.createElement('button');
                        b.type = 'button';
                        b.style.cssText = 'width:100%;display:flex;align-items:center;gap:10px;padding:7px 10px;border:0;border-radius:8px;background:transparent;color:rgb(231,229,228);cursor:pointer;text-align:left;font:inherit;';
                        b.innerHTML = iconSvg + '<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;">' + labelHtml + '</span>';
                        b.onmouseenter = () => { b.style.background = 'rgba(255,255,255,0.10)'; b.style.color = 'rgb(255,255,255)'; };
                        b.onmouseleave = () => { b.style.background = 'transparent'; b.style.color = 'rgb(231,229,228)'; };
                        b.onmousedown = (ev) => { ev.stopPropagation(); };
                        b.onclick = (ev) => { ev.preventDefault(); ev.stopPropagation(); removeMenu(); onClick(); };
                        return b;
                    };

                    const copySvg = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="rgb(192,132,252)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0"><rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>';
                    const searchSvg = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="rgb(56,189,248)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>';
                    const safePreview = preview.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

                    menu.appendChild(makeBtn(copySvg, '<strong style="font-weight:500">Copy</strong>', () => {
                        try {
                            if (navigator.clipboard && navigator.clipboard.writeText) {
                                navigator.clipboard.writeText(text).catch(() => { document.execCommand('copy'); });
                            } else {
                                document.execCommand('copy');
                            }
                        } catch {}
                    }));
                    menu.appendChild(makeBtn(searchSvg, 'Web search <span style="color:rgb(168,162,158)">\u201c' + safePreview + '\u201d</span>', () => {
                        try {
                            if (window.ipc) {
                                window.ipc.postMessage(JSON.stringify({ action: 'SearchSelection', text }));
                            }
                        } catch {}
                    }));

                    shadow.appendChild(menu);
                    (document.body || document.documentElement).appendChild(hostEl);
                    closeFn = removeMenu;
                };

                window.addEventListener('contextmenu', (e) => {
                    const selected = getSelectedText(e.target);
                    if (!selected) {
                        if (closeFn) closeFn();
                        return;
                    }
                    e.preventDefault();
                    e.stopPropagation();
                    showMenu(e.clientX, e.clientY, selected);
                }, true);
                window.addEventListener('mousedown', (e) => {
                    if (closeFn && (!hostEl || !e.composedPath().includes(hostEl))) {
                        closeFn();
                    }
                }, true);
                window.addEventListener('keydown', (e) => {
                    if (e.key === 'Escape' && closeFn) closeFn();
                }, true);
                window.addEventListener('scroll', () => { if (closeFn) closeFn(); }, true);
                window.addEventListener('resize', () => { if (closeFn) closeFn(); });
            })();
            window.addEventListener('keydown', (e) => {
                const t = e.target;
                const isInput = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
                if (e.key === 'BrowserBack' || (!isInput && e.altKey && e.key === 'ArrowLeft')) {
                    triggerMouseNav('MouseBack', e);
                } else if (e.key === 'BrowserForward' || (!isInput && e.altKey && e.key === 'ArrowRight')) {
                    triggerMouseNav('MouseForward', e);
                } else if (!isInput && (e.ctrlKey || e.altKey) && !['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) {
                    const parts = [];
                    if (e.ctrlKey) parts.push('Ctrl');
                    if (e.altKey) parts.push('Alt');
                    if (e.shiftKey) parts.push('Shift');
                    const k = e.key.length === 1 ? e.key.toUpperCase() : e.key;
                    parts.push(k);
                    const combo = parts.join('+');
                    if (!['Ctrl+C','Ctrl+V','Ctrl+X','Ctrl+A','Ctrl+Z','Ctrl+Y','Ctrl+F','Ctrl+T','Ctrl+W','Ctrl+L','Ctrl+R','Ctrl+K','Ctrl+H','Ctrl+J','Ctrl+P','Ctrl+O','Ctrl+S','Ctrl+N'].includes(combo)) {
                        try {
                            window.ipc?.postMessage(JSON.stringify({ action: 'TriggerExtensionShortcut', shortcut: combo }));
                        } catch {}
                    }
                }
            }, true);

            // Live Hyde YouTube player controls toggle bridge (handles SPA navigation + Ctrl+M + popup switch)
            (() => {
                const HYDE_STYLE_ID = 'mark-hyde-style';
                const HYDE_CSS = `
                    .html5-video-player .ytp-chrome-bottom,
                    .html5-video-player .ytp-chrome-top,
                    .html5-video-player .ytp-gradient-bottom,
                    .html5-video-player .ytp-gradient-top,
                    .html5-video-player .ytp-pause-overlay,
                    .html5-video-player .ytp-paid-content-overlay,
                    .html5-video-player [class*="ytp-ce-"],
                    .html5-video-player [class*="ytp-endscreen"],
                    .html5-video-player [class*="ytp-autonav-endscreen"],
                    .html5-video-player .html5-endscreen,
                    .html5-video-player [class*="ytp-watermark"],
                    .html5-video-player [class*="ytp-tooltip"],
                    .html5-video-player [class*="ytp-suggested-action"],
                    .html5-video-player [class*="ytp-cards-teaser"],
                    .html5-video-player [class*="ytp-fullscreen"],
                    .html5-video-player yt-player-quick-action-buttons {
                        opacity: 0 !important;
                        pointer-events: none !important;
                    }
                    .html5-video-player .caption-window,
                    .html5-video-player [class*="caption-window"],
                    .html5-video-player .ytp-caption-segment {
                        opacity: 1 !important;
                    }
                `;
                let desiredHidden = false;
                const isYtVideo = () => /(^|\.)youtube(-nocookie)?\.com$/i.test(location.hostname) &&
                    (location.pathname === '/watch' || /^\/(live|shorts|embed|clip)\//.test(location.pathname));
                const syncHydeDom = () => {
                    const existing = document.getElementById(HYDE_STYLE_ID);
                    if (desiredHidden && isYtVideo()) {
                        if (!existing) {
                            const st = document.createElement('style');
                            st.id = HYDE_STYLE_ID;
                            st.textContent = HYDE_CSS;
                            (document.head || document.documentElement)?.appendChild(st);
                        }
                    } else if (existing) {
                        existing.remove();
                    }
                };
                window.__markSetHydeHidden = (val) => {
                    desiredHidden = !!val;
                    syncHydeDom();
                };
                window.addEventListener('yt-navigate-finish', () => setTimeout(syncHydeDom, 60));
            })();
            try {
                window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', scheduleThemeCheck);
            } catch {}

            // 0. Privacy Signals (DNT / GPC) & Lightweight Fingerprint Protection
            window.__markPrivacy = {
                dnt: __MARK_DNT__,
                gpc: __MARK_GPC__,
                fingerprint: __MARK_FINGERPRINT__,
                ytShield: __MARK_YT_SHIELD__
            };
            try {
                Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', {
                    get: () => !!window.__markPrivacy.gpc,
                    configurable: true
                });
                Object.defineProperty(Navigator.prototype, 'doNotTrack', {
                    get: () => (window.__markPrivacy.dnt ? '1' : null),
                    configurable: true
                });
            } catch {}

            const __fpNoise = ((Math.random() * 1e6) | 0) % 5 + 1;
            try {
                const origGetImageData = CanvasRenderingContext2D.prototype.getImageData;
                CanvasRenderingContext2D.prototype.getImageData = function(sx, sy, sw, sh) {
                    const img = origGetImageData.apply(this, arguments);
                    if (window.__markPrivacy && window.__markPrivacy.fingerprint && img && img.data && img.data.length >= 4) {
                        img.data[0] = (img.data[0] + __fpNoise) & 255;
                    }
                    return img;
                };
                const origToDataURL = HTMLCanvasElement.prototype.toDataURL;
                HTMLCanvasElement.prototype.toDataURL = function() {
                    if (window.__markPrivacy && window.__markPrivacy.fingerprint) {
                        try {
                            const ctx = this.getContext('2d');
                            if (ctx && this.width > 0 && this.height > 0) {
                                const px = origGetImageData.call(ctx, 0, 0, 1, 1);
                                px.data[0] = (px.data[0] + __fpNoise) & 255;
                                ctx.putImageData(px, 0, 0);
                            }
                        } catch {}
                    }
                    return origToDataURL.apply(this, arguments);
                };
            } catch {}
            try {
                if (typeof AudioBuffer !== 'undefined') {
                    const origGetChannelData = AudioBuffer.prototype.getChannelData;
                    AudioBuffer.prototype.getChannelData = function() {
                        const arr = origGetChannelData.apply(this, arguments);
                        if (window.__markPrivacy && window.__markPrivacy.fingerprint && arr && arr.length > 0 && !arr.__markNoised) {
                            arr[0] = arr[0] + (__fpNoise * 1e-7);
                            try { Object.defineProperty(arr, '__markNoised', { value: true }); } catch {}
                        }
                        return arr;
                    };
                }
            } catch {}
            try {
                if (typeof WebGLRenderingContext !== 'undefined') {
                    const origGlParam = WebGLRenderingContext.prototype.getParameter;
                    WebGLRenderingContext.prototype.getParameter = function(p) {
                        if (window.__markPrivacy && window.__markPrivacy.fingerprint && p === 37446) {
                            return 'ANGLE (Mark Privacy Renderer)';
                        }
                        return origGlParam.apply(this, arguments);
                    };
                }
            } catch {}

            // 1. YouTube Ad-Shield Scriptlet (prunes player ad payloads & skips pre-roll ads)
            if (host.includes('youtube.com')) {
                const origParse = JSON.parse;
                JSON.parse = function(text, reviver) {
                    const data = origParse.call(this, text, reviver);
                    if (window.__markPrivacy && window.__markPrivacy.ytShield && data && typeof data === 'object') {
                        if (data.adPlacements) delete data.adPlacements;
                        if (data.playerAds) delete data.playerAds;
                        if (data.adSlots) delete data.adSlots;
                    }
                    return data;
                };
                setInterval(() => {
                    try {
                        if (document.hidden || !window.__markPrivacy || !window.__markPrivacy.ytShield) return;
                        const player = document.querySelector('.html5-video-player');
                        if (player && player.classList.contains('ad-showing')) {
                            const v = player.querySelector('video');
                            if (v && isFinite(v.duration) && v.duration > 0) {
                                v.currentTime = v.duration;
                            }
                            const skipBtn = document.querySelector('.ytp-skip-ad-button, .ytp-ad-skip-button, .ytp-ad-skip-button-modern');
                            if (skipBtn) skipBtn.click();
                        }
                    } catch {}
                }, 600);
            }

            // 2. Chrome Web Store CRX install interceptor
            if (!host.includes('chromewebstore.google.com') && !host.includes('chrome.google.com')) {
                return;
            }
            document.addEventListener('click', (e) => {
                const btn = e.target && e.target.closest ? e.target.closest('button, [role="button"]') : null;
                if (!btn) return;
                const txt = (btn.innerText || btn.textContent || '').trim().toLowerCase();
                if (txt.includes('add to chrome') || txt === 'get' || txt.includes('add extension')) {
                    const m = window.location.pathname.match(/\/([a-p]{32})(?:\/|$|\?)/i);
                    if (m && m[1] && window.ipc) {
                        e.preventDefault();
                        e.stopPropagation();
                        const extId = m[1].toLowerCase();
                        btn.setAttribute('data-mark-installing', extId);
                        btn.innerText = 'Installing in Mark...';
                        window.ipc.postMessage(JSON.stringify({ action: 'InstallExtension', extId }));
                    }
                }
            }, true);
        })();
    "#;

    // Helper closure to build a child webview for a tab
    let shields_for_child = shields_state.clone();
    let site_prefs_for_child = site_prefs_state.clone();
    let https_attempts_for_child = https_upgrade_attempts.clone();
    let http_fallbacks_for_child = http_fallback_hosts.clone();
    let dl_seq_counter = std::sync::Arc::new(std::sync::atomic::AtomicU64::new(1));
    let dl_ops_for_child = webview_dl_ops.clone();
    let ask_save_for_child = ask_save_path.clone();
    let browser_prefs_for_child = browser_prefs_state.clone();
    let create_child_webview = move |
        window_ref: &tao::window::Window,
        web_context_ref: &mut wry::WebContext,
        proxy_ref: &tao::event_loop::EventLoopProxy<UserEvent>,
        _ext_dir_ref: &PathBuf,
        tab_id: &str,
        url: &str,
        bounds: Rect,
        visible: bool,
    | -> Result<WebView, wry::Error> {
        let tid_1 = tab_id.to_string();
        let tid_2 = tab_id.to_string();
        let tid_hist = tab_id.to_string();
        let tid_ipc = tab_id.to_string();
        let tid_dl = tab_id.to_string();
        let tid_nav = tab_id.to_string();
        let tid_nav_done = tab_id.to_string();
        let tid_zoom = tab_id.to_string();
        let proxy_1 = proxy_ref.clone();
        let proxy_2 = proxy_ref.clone();
        let proxy_3 = proxy_ref.clone();
        let proxy_4 = proxy_ref.clone();
        let proxy_5 = proxy_ref.clone();
        let proxy_6 = proxy_ref.clone();
        let proxy_hist = proxy_ref.clone();
        let proxy_dl = proxy_ref.clone();
        let proxy_sec = proxy_ref.clone();
        let proxy_zoom = proxy_ref.clone();
        let dl_seq_for_tab = dl_seq_counter.clone();
        let dl_ops_for_tab = dl_ops_for_child.clone();
        let ask_save_for_tab = ask_save_for_child.clone();
        let bprefs_for_tab = browser_prefs_for_child.clone();
        let bprefs_for_nav = browser_prefs_for_child.clone();
        let shields_for_popup = shields_for_child.clone();
        let shields_for_net = shields_for_child.clone();
        let shields_for_nav = shields_for_child.clone();
        let prefs_for_perm = site_prefs_for_child.clone();
        let prefs_for_nav = site_prefs_for_child.clone();
        let https_attempts_start = https_attempts_for_child.clone();
        let https_attempts_done = https_attempts_for_child.clone();
        let http_fallbacks_start = http_fallbacks_for_child.clone();
        let http_fallbacks_done = http_fallbacks_for_child.clone();

        let (dnt_flag, gpc_flag, fp_flag, yt_flag) = {
            let st = shields_for_child.borrow();
            (
                st.send_dnt,
                st.send_gpc,
                st.is_enabled && st.block_fingerprinting,
                st.is_enabled && st.is_youtube_shield_enabled,
            )
        };
        let child_init_resolved = child_webstore_script
            .replace("__MARK_DNT__", if dnt_flag { "true" } else { "false" })
            .replace("__MARK_GPC__", if gpc_flag { "true" } else { "false" })
            .replace("__MARK_FINGERPRINT__", if fp_flag { "true" } else { "false" })
            .replace("__MARK_YT_SHIELD__", if yt_flag { "true" } else { "false" });

        let builder = WebViewBuilder::new_with_web_context(web_context_ref)
            .with_bounds(bounds)
            .with_visible(visible)
            .with_clipboard(true)
            .with_devtools(true)
            .with_back_forward_navigation_gestures(false)
            .with_additional_browser_args(MARK_BROWSER_ARGS)
            .with_browser_extensions_enabled(true)
            .with_initialization_script(&child_init_resolved)
            .with_ipc_handler(move |req: Request<String>| {
                if let Ok(msg) = serde_json::from_str::<IpcMessage>(req.body().trim()) {
                    if msg.action == "InstallExtension" {
                        if let Some(ext_id) = msg.ext_id {
                            let _ = proxy_4.send_event(UserEvent::InstallExtension { ext_id });
                        }
                    } else if msg.action == "ThemeColor" {
                        if let Some(color) = msg.color {
                            let _ = proxy_4.send_event(UserEvent::ThemeColorChanged {
                                tab_id: tid_ipc.clone(),
                                color,
                            });
                        }
                    } else if msg.action == "PaneFocused" {
                        let _ = proxy_4.send_event(UserEvent::PaneFocused {
                            tab_id: tid_ipc.clone(),
                        });
                    } else if msg.action == "PanePointerDown" {
                        let _ = proxy_4.send_event(UserEvent::PaneFocused {
                            tab_id: tid_ipc.clone(),
                        });
                        let _ = proxy_4.send_event(UserEvent::GlobalPointerDown);
                    } else if msg.action == "MouseBack" {
                        let _ = proxy_4.send_event(UserEvent::MouseBack {
                            tab_id: tid_ipc.clone(),
                        });
                    } else if msg.action == "MouseForward" {
                        let _ = proxy_4.send_event(UserEvent::MouseForward {
                            tab_id: tid_ipc.clone(),
                        });
                    } else if msg.action == "TriggerExtensionShortcut" {
                        if let Some(shortcut) = msg.shortcut {
                            let _ = proxy_4.send_event(UserEvent::TriggerExtensionShortcut { shortcut });
                        }
                    } else if msg.action == "SearchSelection" {
                        if let Some(text) = msg.text {
                            let _ = proxy_4.send_event(UserEvent::SearchSelection { text });
                        }
                    }
                }
            })
            .with_url(url)
            .with_document_title_changed_handler(move |title| {
                let _ = proxy_1.send_event(UserEvent::TitleChanged {
                    tab_id: tid_1.clone(),
                    title,
                });
            })
            .with_on_page_load_handler(move |event, page_url| {
                let is_loading = matches!(event, PageLoadEvent::Started);
                let _ = proxy_2.send_event(UserEvent::LoadingChanged {
                    tab_id: tid_2.clone(),
                    url: page_url,
                    is_loading,
                });
            })
            .with_new_window_req_handler(move |target_url, _| {
                println!("[Mark] NewWindowReq: {}", target_url);
                if target_url.is_empty() || target_url == "about:blank" {
                    return NewWindowResponse::Allow;
                }
                if !target_url.contains("googleusercontent.com") {
                    if let Ok(mut st) = shields_for_popup.try_borrow_mut() {
                        if st.should_block(&target_url, "", "document") {
                            st.total_blocked += 1;
                            let total = st.total_blocked;
                            println!("[Mark Shields] Blocked popup/ad redirect: {}", target_url);
                            let _ = proxy_3.send_event(UserEvent::ShieldsBlocked {
                                total_blocked: total,
                                url: target_url,
                            });
                            return NewWindowResponse::Deny;
                        }
                    }
                }
                let _ = proxy_3.send_event(UserEvent::OpenNewTab(target_url));
                NewWindowResponse::Deny
            });

        let wv = builder.build_as_child(window_ref)?;
        apply_password_autosave(&wv, is_incognito, &bprefs_for_tab.borrow());

        // Attach Native Brave Adblock Filter to WebView2 WebResourceRequested
        unsafe {
            let core_wv: ICoreWebView2 = wv.webview();
            let env: ICoreWebView2Environment = wv.environment();
            let filter_all = HSTRING::from("*");
            let _ = core_wv.AddWebResourceRequestedFilter(&filter_all, COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL);

            let mut token: i64 = 0;
            let _ = core_wv.add_WebResourceRequested(
                &WebResourceRequestedEventHandler::create(Box::new(move |sender, args| {
                    let Some(args) = args else { return Ok(()); };
                    let Ok(req) = args.Request() else { return Ok(()); };

                    let mut uri_pwstr = PWSTR::null();
                    if req.Uri(&mut uri_pwstr).is_err() {
                        return Ok(());
                    }
                    let uri = take_pwstr(uri_pwstr);

                    if uri.starts_with("mark://") || uri.starts_with("data:") || uri.starts_with("blob:") {
                        return Ok(());
                    }

                    let (send_dnt, send_gpc, shields_active) = if let Ok(st) = shields_for_net.try_borrow() {
                        (
                            st.send_dnt,
                            st.send_gpc,
                            st.is_enabled && st.blocking_level != "allow",
                        )
                    } else {
                        (false, false, false)
                    };

                    if send_dnt || send_gpc {
                        if let Ok(headers) = req.Headers() {
                            if send_dnt {
                                let _ = headers.SetHeader(&HSTRING::from("DNT"), &HSTRING::from("1"));
                            }
                            if send_gpc {
                                let _ = headers.SetHeader(&HSTRING::from("Sec-GPC"), &HSTRING::from("1"));
                            }
                        }
                    }

                    if !shields_active {
                        return Ok(());
                    }

                    let mut ctx = COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL;
                    let _ = args.ResourceContext(&mut ctx);

                    // Never block top-level document navigations that the user opened directly
                    if ctx == COREWEBVIEW2_WEB_RESOURCE_CONTEXT_DOCUMENT {
                        return Ok(());
                    }

                    let source_url = if let Some(wv_ref) = sender {
                        let mut src_pwstr = PWSTR::null();
                        if wv_ref.Source(&mut src_pwstr).is_ok() {
                            take_pwstr(src_pwstr)
                        } else {
                            String::new()
                        }
                    } else {
                        String::new()
                    };

                    let effective_source = if source_url.is_empty() || source_url == "about:blank" {
                        uri.as_str()
                    } else {
                        source_url.as_str()
                    };

                    let res_type = match ctx {
                        COREWEBVIEW2_WEB_RESOURCE_CONTEXT_SCRIPT => "script",
                        COREWEBVIEW2_WEB_RESOURCE_CONTEXT_IMAGE => "image",
                        COREWEBVIEW2_WEB_RESOURCE_CONTEXT_STYLESHEET => "stylesheet",
                        COREWEBVIEW2_WEB_RESOURCE_CONTEXT_XML_HTTP_REQUEST => "xmlhttprequest",
                        COREWEBVIEW2_WEB_RESOURCE_CONTEXT_MEDIA => "media",
                        _ => "other",
                    };

                    if let Ok(mut st) = shields_for_net.try_borrow_mut() {
                        if st.should_block(&uri, effective_source, res_type) {
                            st.total_blocked += 1;
                            let total = st.total_blocked;
                            if let Ok(resp) = env.CreateWebResourceResponse(
                                None,
                                403,
                                &HSTRING::from("Blocked by Mark Shields"),
                                &HSTRING::from("Access-Control-Allow-Origin: *\r\n"),
                            ) {
                                let _ = args.SetResponse(&resp);
                            }
                            let _ = proxy_6.send_event(UserEvent::ShieldsBlocked {
                                total_blocked: total,
                                url: uri,
                            });
                        }
                    }
                    Ok(())
                })),
                &mut token,
            );

            let mut hist_token: i64 = 0;
            let _ = core_wv.add_HistoryChanged(
                &HistoryChangedEventHandler::create(Box::new(move |_, _| {
                    let _ = proxy_hist.send_event(UserEvent::HistoryChanged {
                        tab_id: tid_hist.clone(),
                    });
                    Ok(())
                })),
                &mut hist_token,
            );

            // Event-driven audio state tracking (replaces heavy 1.5s JS polling across all tabs)
            if let Ok(wv8) = core_wv.cast::<ICoreWebView2_8>() {
                let proxy_aud = proxy_ref.clone();
                let tid_aud = tab_id.to_string();
                let mut aud_token: i64 = 0;
                let _ = wv8.add_IsDocumentPlayingAudioChanged(
                    &IsDocumentPlayingAudioChangedEventHandler::create(Box::new(move |sender, _| {
                        let mut playing = windows::core::BOOL(0);
                        if let Some(wv_ref) = sender {
                            if let Ok(s8) = wv_ref.cast::<ICoreWebView2_8>() {
                                let _ = s8.IsDocumentPlayingAudio(&mut playing);
                            }
                        }
                        let _ = proxy_aud.send_event(UserEvent::AudioPlayingChanged {
                            tab_id: tid_aud.clone(),
                            is_playing: playing.as_bool(),
                        });
                        Ok(())
                    })),
                    &mut aud_token,
                );
            }

            // Attach Native WebView2 DownloadStarting + Live Progress/State/Control Manager
            if let Ok(core_wv4) = core_wv.cast::<ICoreWebView2_4>() {
                let mut dl_token: i64 = 0;
                let _ = core_wv4.add_DownloadStarting(
                    &DownloadStartingEventHandler::create(Box::new(move |_, args| {
                        let Some(args) = args else { return Ok(()); };
                        let Ok(op) = args.DownloadOperation() else { return Ok(()); };

                        let mut uri_pw = PWSTR::null();
                        let dl_url = if op.Uri(&mut uri_pw).is_ok() {
                            take_pwstr(uri_pw)
                        } else {
                            String::new()
                        };

                        // Intercept Chrome Web Store CRX downloads
                        if dl_url.contains("clients2.google.com/service/update2/crx") || dl_url.ends_with(".crx") {
                            if let Some(pos) = dl_url.find("id%3D").or_else(|| dl_url.find("id=")) {
                                let rest = if dl_url[pos..].starts_with("id%3D") {
                                    &dl_url[pos + 5..]
                                } else {
                                    &dl_url[pos + 3..]
                                };
                                let ext_id: String = rest.chars().take(32).collect();
                                if ext_id.len() == 32 && ext_id.chars().all(|c| c.is_ascii_alphabetic()) {
                                    let _ = proxy_5.send_event(UserEvent::InstallExtension {
                                        ext_id: ext_id.to_lowercase(),
                                    });
                                    let _ = args.SetCancel(true);
                                    return Ok(());
                                }
                            }
                        }

                        let mut path_pw = PWSTR::null();
                        let proposed = if args.ResultFilePath(&mut path_pw).is_ok() {
                            PathBuf::from(take_pwstr(path_pw))
                        } else {
                            PathBuf::new()
                        };

                        let mut disp_pw = PWSTR::null();
                        let content_disp = if op.ContentDisposition(&mut disp_pw).is_ok() {
                            take_pwstr(disp_pw)
                        } else {
                            String::new()
                        };

                        let mut mime_pw = PWSTR::null();
                        let mime_type = if op.MimeType(&mut mime_pw).is_ok() {
                            take_pwstr(mime_pw)
                        } else {
                            String::new()
                        };

                        let mut total_bytes: i64 = 0;
                        let _ = op.TotalBytesToReceive(&mut total_bytes);
                        let total_bytes = total_bytes.max(0);

                        let mut safe_path = downloads::resolve_safe_download_path(
                            &proposed,
                            &dl_url,
                            &content_disp,
                            &mime_type,
                        );
                        if ask_save_for_tab.load(std::sync::atomic::Ordering::Relaxed) {
                            let default_str = safe_path.to_string_lossy().to_string();
                            match downloads::prompt_save_file_dialog(&safe_path) {
                                Some(chosen) => {
                                    downloads::release_download_path(&default_str);
                                    downloads::reserve_download_path(&chosen);
                                    safe_path = chosen;
                                }
                                None => {
                                    downloads::release_download_path(&default_str);
                                    let _ = args.SetCancel(true);
                                    return Ok(());
                                }
                            }
                        }
                        let safe_path_str = safe_path.to_string_lossy().to_string();
                        let file_name = safe_path
                            .file_name()
                            .and_then(|s| s.to_str())
                            .unwrap_or("download")
                            .to_string();

                        let _ = args.SetResultFilePath(&HSTRING::from(safe_path_str.as_str()));
                        let _ = args.SetHandled(true);

                        let seq = dl_seq_for_tab.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
                        let dl_id = format!("dl-{}-{}", std::process::id(), seq);

                        let record = downloads::DownloadItemRecord {
                            id: dl_id.clone(),
                            file_name,
                            received_bytes: 0,
                            total_bytes,
                            state: "progressing".to_string(),
                            is_paused: false,
                            speed: 0.0,
                            save_path: safe_path_str,
                            url: dl_url,
                            start_time: downloads::now_millis(),
                            completed_at: None,
                            file_exists: false,
                            can_resume: false,
                        };

                        dl_ops_for_tab.borrow_mut().insert(dl_id.clone(), op.clone());
                        let _ = proxy_dl.send_event(UserEvent::WebViewDownloadStarted {
                            tab_id: tid_dl.clone(),
                            record,
                        });

                        let start_inst = std::time::Instant::now();
                        let last_emit_ms = std::sync::Arc::new(std::sync::atomic::AtomicU64::new(0));
                        let dl_id_prog = dl_id.clone();
                        let proxy_prog = proxy_dl.clone();
                        let mut br_token: i64 = 0;
                        let _ = op.add_BytesReceivedChanged(
                            &BytesReceivedChangedEventHandler::create(Box::new(move |sender, _| {
                                let Some(op_ref) = sender else { return Ok(()); };
                                let elapsed_ms = start_inst.elapsed().as_millis() as u64;
                                let prev_ms = last_emit_ms.load(std::sync::atomic::Ordering::Relaxed);
                                if elapsed_ms.saturating_sub(prev_ms) < 150 {
                                    return Ok(());
                                }
                                last_emit_ms.store(elapsed_ms, std::sync::atomic::Ordering::Relaxed);

                                let mut rec: i64 = 0;
                                let mut tot: i64 = 0;
                                let _ = op_ref.BytesReceived(&mut rec);
                                let _ = op_ref.TotalBytesToReceive(&mut tot);
                                let secs = (elapsed_ms as f64 / 1000.0).max(0.1);
                                let speed = rec as f64 / secs;

                                let _ = proxy_prog.send_event(UserEvent::WebViewDownloadProgress {
                                    id: dl_id_prog.clone(),
                                    received_bytes: rec,
                                    total_bytes: tot,
                                    speed,
                                });
                                Ok(())
                            })),
                            &mut br_token,
                        );

                        let dl_id_state = dl_id;
                        let proxy_state = proxy_dl.clone();
                        let mut st_token: i64 = 0;
                        let _ = op.add_StateChanged(
                            &StateChangedEventHandler::create(Box::new(move |_, _| {
                                let _ = proxy_state.send_event(UserEvent::WebViewDownloadStateChanged {
                                    id: dl_id_state.clone(),
                                });
                                Ok(())
                            })),
                            &mut st_token,
                        );

                        Ok(())
                    })),
                    &mut dl_token,
                );
            }

            // NavigationStarting: Auto-Upgrade HTTP -> HTTPS when enabled
            let mut nav_start_tok: i64 = 0;
            let _ = core_wv.add_NavigationStarting(
                &NavigationStartingEventHandler::create(Box::new(move |_, args| {
                    let Some(args) = args else { return Ok(()); };
                    let mut uri_pw = PWSTR::null();
                    if args.Uri(&mut uri_pw).is_err() {
                        return Ok(());
                    }
                    let uri = take_pwstr(uri_pw);
                    let should_upgrade = if let Ok(st) = shields_for_nav.try_borrow() {
                        st.is_enabled && st.upgrade_https
                    } else {
                        false
                    };
                    if should_upgrade && uri.starts_with("http://") {
                        let host = site_prefs::extract_host(&uri);
                        let is_local = host.is_empty()
                            || host == "localhost"
                            || host == "127.0.0.1"
                            || host == "::1"
                            || host.ends_with(".local")
                            || host.chars().all(|c| c.is_ascii_digit() || c == '.');
                        let in_fallback = http_fallbacks_start
                            .try_borrow()
                            .map(|set| set.contains(&host))
                            .unwrap_or(false);
                        if !is_local && !in_fallback {
                            let upgraded = format!("https://{}", &uri[7..]);
                            if let Ok(mut map) = https_attempts_start.try_borrow_mut() {
                                map.insert(tid_nav.clone(), (uri.clone(), upgraded.clone()));
                            }
                            let _ = args.SetCancel(true);
                            let _ = proxy_sec.send_event(UserEvent::Navigate {
                                tab_id: tid_nav.clone(),
                                url: upgraded,
                            });
                            return Ok(());
                        }
                    }
                    Ok(())
                })),
                &mut nav_start_tok,
            );

            // NavigationCompleted: HTTPS failure HTTP fallback, security cert check, & saved zoom restore
            let proxy_nav_done = proxy_ref.clone();
            let ctrl_for_nav = wv.controller();
            let mut nav_done_tok: i64 = 0;
            let _ = core_wv.add_NavigationCompleted(
                &NavigationCompletedEventHandler::create(Box::new(move |sender, args| {
                    let Some(args) = args else { return Ok(()); };
                    let mut ok_bool = windows::core::BOOL(1);
                    let _ = args.IsSuccess(&mut ok_bool);
                    let is_ok = ok_bool.as_bool();
                    let cur_url = if let Some(ref wv_ref) = sender {
                        let mut src_pw = PWSTR::null();
                        if wv_ref.Source(&mut src_pw).is_ok() {
                            take_pwstr(src_pw)
                        } else {
                            String::new()
                        }
                    } else {
                        String::new()
                    };

                    if !is_ok {
                        let fallback_url = if let Ok(mut map) = https_attempts_done.try_borrow_mut() {
                            map.remove(&tid_nav_done).and_then(|(orig_http, upgraded)| {
                                if cur_url == upgraded || site_prefs::extract_host(&cur_url) == site_prefs::extract_host(&upgraded) || cur_url.is_empty() {
                                    Some(orig_http)
                                } else {
                                    None
                                }
                            })
                        } else {
                            None
                        };
                        if let Some(orig_http) = fallback_url {
                            let host = site_prefs::extract_host(&orig_http);
                            if let Ok(mut fset) = http_fallbacks_done.try_borrow_mut() {
                                fset.insert(host);
                            }
                            let _ = proxy_nav_done.send_event(UserEvent::Navigate {
                                tab_id: tid_nav_done.clone(),
                                url: orig_http,
                            });
                            return Ok(());
                        }
                    } else if let Ok(mut map) = https_attempts_done.try_borrow_mut() {
                        map.remove(&tid_nav_done);
                    }

                    if !cur_url.is_empty() && !cur_url.starts_with("about:") && !cur_url.starts_with("mark:") {
                        let saved_zoom = prefs_for_nav.borrow().get_zoom(&cur_url);
                        let mut cur_zoom = 1.0f64;
                        let _ = ctrl_for_nav.ZoomFactor(&mut cur_zoom);
                        if (cur_zoom - saved_zoom).abs() > 0.01 {
                            let _ = ctrl_for_nav.SetZoomFactor(saved_zoom);
                        }
                        let _ = proxy_nav_done.send_event(UserEvent::ZoomFactorChanged {
                            tab_id: tid_nav_done.clone(),
                            zoom: saved_zoom,
                        });
                        if bprefs_for_nav.borrow().auto_dark_mode {
                            if let Some(wv_ref) = sender {
                                let dark_js = HSTRING::from(auto_dark_mode_script(true));
                                let _ = wv_ref.ExecuteScript(&dark_js, None);
                            }
                        }
                        let _ = proxy_nav_done.send_event(UserEvent::NavigationSecurityUpdate {
                            tab_id: tid_nav_done.clone(),
                            url: cur_url,
                            cert_valid: is_ok,
                        });
                    }
                    Ok(())
                })),
                &mut nav_done_tok,
            );

            // PermissionRequested: Enforce per-site permissions (camera, mic, location, notifications, clipboard)
            let mut perm_tok: i64 = 0;
            let _ = core_wv.add_PermissionRequested(
                &PermissionRequestedEventHandler::create(Box::new(move |_, args| {
                    let Some(args) = args else { return Ok(()); };
                    let mut uri_pw = PWSTR::null();
                    let req_url = if args.Uri(&mut uri_pw).is_ok() {
                        take_pwstr(uri_pw)
                    } else {
                        String::new()
                    };
                    let mut kind = COREWEBVIEW2_PERMISSION_KIND_CAMERA;
                    if args.PermissionKind(&mut kind).is_ok() {
                        let key = if kind == COREWEBVIEW2_PERMISSION_KIND_CAMERA {
                            Some("camera")
                        } else if kind == COREWEBVIEW2_PERMISSION_KIND_MICROPHONE {
                            Some("microphone")
                        } else if kind == COREWEBVIEW2_PERMISSION_KIND_GEOLOCATION {
                            Some("geolocation")
                        } else if kind == COREWEBVIEW2_PERMISSION_KIND_NOTIFICATIONS {
                            Some("notifications")
                        } else if kind == COREWEBVIEW2_PERMISSION_KIND_CLIPBOARD_READ {
                            Some("clipboard")
                        } else {
                            None
                        };
                        if let Some(k) = key {
                            let saved = prefs_for_perm.borrow().get_permission(&req_url, k);
                            match saved.as_str() {
                                "allow" => { let _ = args.SetState(COREWEBVIEW2_PERMISSION_STATE_ALLOW); }
                                "deny" => { let _ = args.SetState(COREWEBVIEW2_PERMISSION_STATE_DENY); }
                                _ => { let _ = args.SetState(COREWEBVIEW2_PERMISSION_STATE_DEFAULT); }
                            }
                        }
                    }
                    Ok(())
                })),
                &mut perm_tok,
            );

            // Controller ZoomFactorChanged: Track Ctrl +/-/0 and Ctrl+Wheel zoom live
            let ctrl = wv.controller();
            let mut zoom_tok: i64 = 0;
            let _ = ctrl.add_ZoomFactorChanged(
                &ZoomFactorChangedEventHandler::create(Box::new(move |sender, _| {
                    if let Some(c) = sender {
                        let mut z = 1.0f64;
                        if c.ZoomFactor(&mut z).is_ok() {
                            let _ = proxy_zoom.send_event(UserEvent::ZoomFactorChanged {
                                tab_id: tid_zoom.clone(),
                                zoom: z,
                            });
                        }
                    }
                    Ok(())
                })),
                &mut zoom_tok,
            );

            // Handle page-initiated window.close() cleanly by closing the Mark tab
            let proxy_close = proxy_ref.clone();
            let tid_close = tab_id.to_string();
            let mut close_tok: i64 = 0;
            let _ = core_wv.add_WindowCloseRequested(
                &webview2_com::WindowCloseRequestedEventHandler::create(Box::new(move |_, _| {
                    let _ = proxy_close.send_event(UserEvent::CloseTabFromPage {
                        tab_id: tid_close.clone(),
                    });
                    Ok(())
                })),
                &mut close_tok,
            );

            // Sync HTML5 video/element fullscreen (e.g. YouTube fullscreen) with native window fullscreen & TopBar hiding
            let proxy_fs = proxy_ref.clone();
            let tid_fs = tab_id.to_string();
            let mut fs_tok: i64 = 0;
            let _ = core_wv.add_ContainsFullScreenElementChanged(
                &webview2_com::ContainsFullScreenElementChangedEventHandler::create(Box::new(move |sender, _| {
                    let mut is_fs = windows::core::BOOL(0);
                    if let Some(wv_ref) = sender {
                        let _ = wv_ref.ContainsFullScreenElement(&mut is_fs);
                    }
                    let _ = proxy_fs.send_event(UserEvent::HtmlFullscreenChanged {
                        tab_id: tid_fs.clone(),
                        is_fullscreen: is_fs.as_bool(),
                    });
                    Ok(())
                })),
                &mut fs_tok,
            );

            // Capture native mouse side-button accelerators (VK_BROWSER_BACK / VK_BROWSER_FORWARD)
            // even when a page cancels JS mouseup or has empty WebView2 history so MouseBack returns to Homescreen
            {
                use webview2_com::Microsoft::Web::WebView2::Win32::{
                    COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN, COREWEBVIEW2_KEY_EVENT_KIND_SYSTEM_KEY_DOWN,
                };
                let proxy_acc = proxy_ref.clone();
                let tid_acc = tab_id.to_string();
                let mut acc_tok: i64 = 0;
                let _ = ctrl.add_AcceleratorKeyPressed(
                    &webview2_com::AcceleratorKeyPressedEventHandler::create(Box::new(move |_, args| {
                        let Some(args) = args else { return Ok(()); };
                        let mut vkey: u32 = 0;
                        let mut kind = Default::default();
                        let _ = args.VirtualKey(&mut vkey);
                        let _ = args.KeyEventKind(&mut kind);
                        let is_down = kind == COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN
                            || kind == COREWEBVIEW2_KEY_EVENT_KIND_SYSTEM_KEY_DOWN;
                        if is_down && (vkey == 0xA6 || vkey == 0xA7) {
                            let _ = args.SetHandled(true);
                            if vkey == 0xA6 {
                                let _ = proxy_acc.send_event(UserEvent::MouseBack {
                                    tab_id: tid_acc.clone(),
                                });
                            } else {
                                let _ = proxy_acc.send_event(UserEvent::MouseForward {
                                    tab_id: tid_acc.clone(),
                                });
                            }
                        }
                        Ok(())
                    })),
                    &mut acc_tok,
                );
            }
        }

        Ok(wv)
    };

    // 11. Run Tao Event Loop
    event_loop.run(move |event, _, control_flow| {
        *control_flow = ControlFlow::Wait;

        match event {
            Event::NewEvents(StartCause::Init) => {
                window.set_visible(true);
                window.set_focus();
                println!("[Mark] Browser window running.");
            }
            Event::WindowEvent {
                event: WindowEvent::CloseRequested,
                window_id: id,
                ..
            } if id == window_id => {
                handle_close_request(
                    &window,
                    &ui_webview,
                    &mut active_downloads,
                    &mut tab_webviews,
                    &mut ext_popup_webview,
                    is_incognito,
                    is_app_mode,
                    &incognito_cleanup_dir,
                    control_flow,
                );
            }
            Event::WindowEvent {
                event: WindowEvent::MouseInput {
                    state: ElementState::Released,
                    button: MouseButton::Other(btn),
                    ..
                },
                window_id: id,
                ..
            } if id == window_id => {
                if btn == 1 {
                    if !visible_panes.is_empty() && !active_tab_id.is_empty() {
                        let _ = proxy.send_event(UserEvent::MouseBack {
                            tab_id: active_tab_id.clone(),
                        });
                    } else if last_mouse_nav.elapsed().as_millis() >= 200 {
                        last_mouse_nav = std::time::Instant::now();
                        let _ = ui_webview.evaluate_script(
                            "if (window.markAPI && window.markAPI.__onNavigateBack) { window.markAPI.__onNavigateBack(); }"
                        );
                    }
                } else if btn == 2 {
                    if !visible_panes.is_empty() && !active_tab_id.is_empty() {
                        let _ = proxy.send_event(UserEvent::MouseForward {
                            tab_id: active_tab_id.clone(),
                        });
                    } else if last_mouse_nav.elapsed().as_millis() >= 200 {
                        last_mouse_nav = std::time::Instant::now();
                        let _ = ui_webview.evaluate_script(
                            "if (window.markAPI && window.markAPI.__onNavigateForward) { window.markAPI.__onNavigateForward(); }"
                        );
                    }
                }
            }
            Event::WindowEvent {
                event: WindowEvent::Resized(size),
                window_id: id,
                ..
            } if id == window_id => {
                let is_max = window.is_maximized();
                if is_max != last_maximized {
                    last_maximized = is_max;
                    let js = format!(
                        "if (window.markAPI && window.markAPI.__onWindowStateChange) {{ window.markAPI.__onWindowStateChange({{ isMaximized: {} }}); }}",
                        is_max
                    );
                    let _ = ui_webview.evaluate_script(&js);
                }

                // Only auto-adjust single-pane bounds directly; multi-pane split bounds are immediately pushed by React ResizeObserver
                if let Some(ref fs_tid) = html_fullscreen_tab {
                    let fs_bounds = Rect {
                        position: wry::dpi::Position::Physical(wry::dpi::PhysicalPosition::new(0, 0)),
                        size: wry::dpi::Size::Physical(wry::dpi::PhysicalSize::new(
                            size.width.max(300),
                            size.height.max(200),
                        )),
                    };
                    if let Some(wv) = tab_webviews.get_mut(fs_tid) {
                        let _ = wv.set_bounds(fs_bounds);
                    }
                } else if visible_panes.len() <= 1 {
                    let scale = window.scale_factor();
                    let cur_pos = content_bounds.position.to_physical::<i32>(scale);
                    let new_w = size.width.saturating_sub(cur_pos.x.max(0) as u32).max(100);
                    let new_h = size.height.saturating_sub(cur_pos.y.max(0) as u32).max(100);

                    content_bounds.position = wry::dpi::Position::Physical(cur_pos);
                    content_bounds.size = wry::dpi::Size::Physical(wry::dpi::PhysicalSize::new(new_w, new_h));
                    if is_content_visible {
                        if let Some(pane) = visible_panes.first_mut() {
                            pane.1 = content_bounds;
                        }
                        if let Some(wv) = tab_webviews.get_mut(&active_tab_id) {
                            let _ = wv.set_bounds(content_bounds);
                        }
                    }
                }
                if overlay_active {
                    apply_zorder_and_rgn(
                        &ui_webview,
                        &tab_webviews,
                        &ext_popup_webview,
                        &visible_panes,
                        overlay_active,
                        &overlay_rects,
                        &window,
                    );
                }
            }
            Event::UserEvent(user_event) => match user_event {
                UserEvent::Minimize => {
                    window.set_minimized(true);
                }
                UserEvent::Maximize => {
                    let is_max = window.is_maximized();
                    window.set_maximized(!is_max);
                    let now_max = window.is_maximized();
                    last_maximized = now_max;
                    let js = format!(
                        "if (window.markAPI && window.markAPI.__onWindowStateChange) {{ window.markAPI.__onWindowStateChange({{ isMaximized: {} }}); }}",
                        now_max
                    );
                    let _ = ui_webview.evaluate_script(&js);
                }
                UserEvent::GetWindowState => {
                    let is_max = window.is_maximized();
                    last_maximized = is_max;
                    let js = format!(
                        "if (window.markAPI && window.markAPI.__onWindowStateChange) {{ window.markAPI.__onWindowStateChange({{ isMaximized: {} }}); }}",
                        is_max
                    );
                    let _ = ui_webview.evaluate_script(&js);
                }
                UserEvent::Close => {
                    handle_close_request(
                        &window,
                        &ui_webview,
                        &mut active_downloads,
                        &mut tab_webviews,
                        &mut ext_popup_webview,
                        is_incognito,
                        is_app_mode,
                        &incognito_cleanup_dir,
                        control_flow,
                    );
                }
                UserEvent::ForceClose => {
                    execute_browser_exit(
                        &mut active_downloads,
                        &mut tab_webviews,
                        &mut ext_popup_webview,
                        is_incognito,
                        is_app_mode,
                        &incognito_cleanup_dir,
                        control_flow,
                    );
                }
                UserEvent::SetContentBounds { x, y, width, height } => {
                    content_bounds = Rect {
                        position: wry::dpi::Position::Logical(wry::dpi::LogicalPosition::new(x, y)),
                        size: wry::dpi::Size::Logical(wry::dpi::LogicalSize::new(width, height)),
                    };
                    if is_content_visible && visible_panes.len() <= 1 {
                        if let Some(pane) = visible_panes.first_mut() {
                            pane.1 = content_bounds;
                        }
                        if let Some(wv) = tab_webviews.get_mut(&active_tab_id) {
                            let _ = wv.set_bounds(content_bounds);
                        }
                    }
                }
                UserEvent::SetContentVisible(visible) => {
                    is_content_visible = visible;
                    if !visible {
                        visible_panes.clear();
                        for (tid, wv) in &tab_webviews {
                            let _ = wv.set_visible(false);
                            park_tab_webview(tid, wv, &mut tab_hidden_since);
                        }
                    } else {
                        if visible_panes.is_empty() && !active_tab_id.is_empty() {
                            visible_panes.push((active_tab_id.clone(), content_bounds));
                        }
                        if let Some(wv) = tab_webviews.get_mut(&active_tab_id) {
                            if wake_tab_webview(
                                &active_tab_id,
                                wv,
                                &mut suspended_tabs,
                                &mut tab_hidden_since,
                            ) {
                                notify_tab_sleep(&ui_webview, &active_tab_id, false);
                            }
                            let _ = wv.set_bounds(content_bounds);
                            let _ = wv.set_visible(true);
                        }
                    }
                    apply_zorder_and_rgn(
                        &ui_webview,
                        &tab_webviews,
                        &ext_popup_webview,
                        &visible_panes,
                        overlay_active,
                        &overlay_rects,
                        &window,
                    );
                }
                UserEvent::SetLayout(panes) => {
                    if html_fullscreen_tab.is_some() {
                        return;
                    }
                    let scale = window.scale_factor();
                    let win_phys = window.inner_size();
                    let mut visible_ids: std::collections::HashSet<String> = std::collections::HashSet::new();
                    let mut new_visible_panes: Vec<(String, Rect)> = Vec::new();
                    for p in &panes {
                        let is_web_url = !p.url.is_empty() && !p.url.starts_with("about:") && !p.url.starts_with("mark:");
                        if p.visible && is_web_url && p.width > 10.0 && p.height > 10.0 {
                            visible_ids.insert(p.tab_id.clone());
                            if p.focused {
                                active_tab_id = p.tab_id.clone();
                            }
                        }
                    }

                    // Hide any tab webviews not in the active visible layout and park them for low memory
                    for (tid, wv) in &tab_webviews {
                        if !visible_ids.contains(tid) {
                            let _ = wv.set_visible(false);
                            park_tab_webview(tid, wv, &mut tab_hidden_since);
                        }
                    }

                    is_content_visible = !visible_ids.is_empty();

                    // Show / position / create each visible pane
                    for p in panes {
                        if !visible_ids.contains(&p.tab_id) {
                            continue;
                        }
                        let mut px = (p.x * scale).round() as i32;
                        let mut py = (p.y * scale).round() as i32;
                        let mut pw = (p.width * scale).round() as i32;
                        let mut ph = (p.height * scale).round() as i32;
                        if px < 0 { px = 0; }
                        if py < 0 { py = 0; }
                        // Snap right/bottom edges cleanly to the physical window bounds so fractional DPI never leaves a 1-2px gap
                        if (win_phys.width as i32 - (px + pw)).abs() <= 4 {
                            pw = (win_phys.width as i32 - px).max(1);
                        }
                        if (win_phys.height as i32 - (py + ph)).abs() <= 4 {
                            ph = (win_phys.height as i32 - py).max(1);
                        }
                        let pane_bounds = Rect {
                            position: wry::dpi::Position::Physical(wry::dpi::PhysicalPosition::new(px, py)),
                            size: wry::dpi::Size::Physical(wry::dpi::PhysicalSize::new(pw.max(1) as u32, ph.max(1) as u32)),
                        };
                        if p.focused {
                            content_bounds = pane_bounds;
                        }
                        new_visible_panes.push((p.tab_id.clone(), pane_bounds));

                        if let Some(existing) = tab_webviews.get_mut(&p.tab_id) {
                            let was_visible = visible_panes.iter().any(|(pid, _)| pid == &p.tab_id);
                            if wake_tab_webview(
                                &p.tab_id,
                                existing,
                                &mut suspended_tabs,
                                &mut tab_hidden_since,
                            ) {
                                notify_tab_sleep(&ui_webview, &p.tab_id, false);
                            }
                            let _ = existing.set_bounds(pane_bounds);
                            let _ = existing.set_visible(true);
                            if !was_visible {
                                let _ = existing.focus();
                                let mut f = Default::default();
                                let can_fwd = unsafe {
                                    existing.webview().CanGoForward(&mut f).is_ok() && f.as_bool()
                                };
                                let escaped_id = escape_js(&p.tab_id);
                                let js = format!(
                                    "if (window.markAPI && window.markAPI.__onTabUpdate) {{ window.markAPI.__onTabUpdate('{}', {{ canGoBack: true, canGoForward: {} }}); }}",
                                    escaped_id,
                                    can_fwd
                                );
                                let _ = ui_webview.evaluate_script(&js);
                            }
                        } else {
                            match create_child_webview(
                                &window,
                                &mut web_context,
                                &proxy,
                                &extensions_dir,
                                &p.tab_id,
                                &p.url,
                                pane_bounds,
                                true,
                            ) {
                                Ok(new_wv) => {
                                    if muted_tabs.contains(&p.tab_id) {
                                        unsafe {
                                            if let Ok(wv8) = new_wv.webview().cast::<ICoreWebView2_8>() {
                                                let _ = wv8.SetIsMuted(true);
                                            }
                                        }
                                    }
                                    tab_webviews.insert(p.tab_id, new_wv);
                                }
                                Err(e) => {
                                    eprintln!("[Mark Error] Failed to create split/tab child webview: {:?}", e);
                                }
                            }
                        }
                    }

                    visible_panes = new_visible_panes;
                    apply_zorder_and_rgn(
                        &ui_webview,
                        &tab_webviews,
                        &ext_popup_webview,
                        &visible_panes,
                        overlay_active,
                        &overlay_rects,
                        &window,
                    );
                }
                UserEvent::SetOverlay { active, rects } => {
                    let same = overlay_active == active
                        && overlay_rects.len() == rects.len()
                        && overlay_rects.iter().zip(rects.iter()).all(|(a, b)| {
                            (a.x - b.x).abs() < 0.5
                                && (a.y - b.y).abs() < 0.5
                                && (a.width - b.width).abs() < 0.5
                                && (a.height - b.height).abs() < 0.5
                                && (a.radius.unwrap_or(0.0) - b.radius.unwrap_or(0.0)).abs() < 0.5
                        });
                    if !same {
                        overlay_active = active;
                        overlay_rects = rects;
                        apply_zorder_and_rgn(
                            &ui_webview,
                            &tab_webviews,
                            &ext_popup_webview,
                            &visible_panes,
                            overlay_active,
                            &overlay_rects,
                            &window,
                        );
                    }
                }
                UserEvent::SwitchTab { tab_id, url } => {
                    active_tab_id = tab_id.clone();
                    if html_fullscreen_tab.as_deref() != Some(tab_id.as_str()) && html_fullscreen_tab.is_some() {
                        html_fullscreen_tab = None;
                        exit_borderless_fullscreen(&window, saved_fullscreen_state.take());
                        let _ = ui_webview.set_visible(true);
                    }
                    let is_web_url = !url.is_empty() && !url.starts_with("about:") && !url.starts_with("mark:");

                    // Hide all other tab webviews
                    for (tid, wv) in &tab_webviews {
                        if tid != &tab_id {
                            let _ = wv.set_visible(false);
                        }
                    }

                    visible_panes.clear();
                    if is_web_url {
                        is_content_visible = true;
                        visible_panes.push((tab_id.clone(), content_bounds));
                        if let Some(existing) = tab_webviews.get_mut(&tab_id) {
                            if wake_tab_webview(
                                &tab_id,
                                existing,
                                &mut suspended_tabs,
                                &mut tab_hidden_since,
                            ) {
                                notify_tab_sleep(&ui_webview, &tab_id, false);
                            }
                            let _ = existing.set_bounds(content_bounds);
                            let _ = existing.set_visible(true);
                        } else {
                            match create_child_webview(
                                &window,
                                &mut web_context,
                                &proxy,
                                &extensions_dir,
                                &tab_id,
                                &url,
                                content_bounds,
                                true,
                            ) {
                                Ok(new_wv) => {
                                    tab_webviews.insert(tab_id, new_wv);
                                }
                                Err(e) => {
                                    eprintln!("[Mark Error] Failed to create child webview: {:?}", e);
                                }
                            }
                        }
                    } else {
                        is_content_visible = false;
                        for wv in tab_webviews.values() {
                            let _ = wv.set_visible(false);
                        }
                    }

                    apply_zorder_and_rgn(
                        &ui_webview,
                        &tab_webviews,
                        &ext_popup_webview,
                        &visible_panes,
                        overlay_active,
                        &overlay_rects,
                        &window,
                    );
                }
                UserEvent::PaneFocused { tab_id } => {
                    if !tab_id.is_empty() && tab_id != active_tab_id {
                        active_tab_id = tab_id.clone();
                        if let Some((_, pane_rect)) = visible_panes.iter().find(|(tid, _)| tid == &tab_id) {
                            content_bounds = *pane_rect;
                        }
                        let escaped_id = escape_js(&tab_id);
                        let js = format!(
                            "if (window.markAPI && window.markAPI.__onTabFocus) {{ window.markAPI.__onTabFocus('{}'); }}",
                            escaped_id
                        );
                        let _ = ui_webview.evaluate_script(&js);
                    }
                }
                UserEvent::GlobalPointerDown => {
                    let _ = ui_webview.evaluate_script(
                        "if (window.markAPI && window.markAPI.__onGlobalPointerDown) { window.markAPI.__onGlobalPointerDown(); }"
                    );
                }
                UserEvent::Navigate { tab_id, url } => {
                    let tid = if tab_id.is_empty() || tab_id == "active" {
                        active_tab_id.clone()
                    } else {
                        tab_id.clone()
                    };
                    active_tab_id = tid.clone();

                    let target_bounds = visible_panes
                        .iter()
                        .find(|(pid, _)| pid == &tid)
                        .map(|(_, r)| *r)
                        .unwrap_or(content_bounds);

                    let is_web_url = !url.is_empty() && !url.starts_with("about:") && !url.starts_with("mark:");
                    if is_web_url {
                        is_content_visible = true;
                        if !visible_panes.iter().any(|(pid, _)| pid == &tid) {
                            visible_panes.push((tid.clone(), target_bounds));
                        }
                        if let Some(existing) = tab_webviews.get_mut(&tid) {
                            if wake_tab_webview(
                                &tid,
                                existing,
                                &mut suspended_tabs,
                                &mut tab_hidden_since,
                            ) {
                                notify_tab_sleep(&ui_webview, &tid, false);
                            }
                            let _ = existing.load_url(&url);
                            let _ = existing.set_bounds(target_bounds);
                            let _ = existing.set_visible(true);
                        } else {
                            tab_hidden_since.remove(&tid);
                            suspended_tabs.remove(&tid);
                            match create_child_webview(
                                &window,
                                &mut web_context,
                                &proxy,
                                &extensions_dir,
                                &tid,
                                &url,
                                target_bounds,
                                true,
                            ) {
                                Ok(new_wv) => {
                                    tab_webviews.insert(tid, new_wv);
                                }
                                Err(e) => {
                                    eprintln!("[Mark Error] Failed to create child webview: {:?}", e);
                                }
                            }
                        }
                    } else {
                        visible_panes.retain(|(pid, _)| pid != &tid);
                        if let Some(existing) = tab_webviews.get(&tid) {
                            let _ = existing.set_visible(false);
                            park_tab_webview(&tid, existing, &mut tab_hidden_since);
                        }
                        is_content_visible = !visible_panes.is_empty();
                    }

                    apply_zorder_and_rgn(
                        &ui_webview,
                        &tab_webviews,
                        &ext_popup_webview,
                        &visible_panes,
                        overlay_active,
                        &overlay_rects,
                        &window,
                    );
                }
                UserEvent::CloseTab { tab_id } => {
                    tab_urls.remove(&tab_id);
                    tab_titles.remove(&tab_id);
                    tab_blocked_counts.remove(&tab_id);
                    tab_hidden_since.remove(&tab_id);
                    suspended_tabs.remove(&tab_id);
                    if audible_tabs.remove(&tab_id) {
                        let any_aud = !audible_tabs.is_empty();
                        let js = format!(
                            "if (window.markAPI && window.markAPI.__onMediaAudioChanged) {{ window.markAPI.__onMediaAudioChanged({}); }}",
                            any_aud
                        );
                        let _ = ui_webview.evaluate_script(&js);
                    }
                    if html_fullscreen_tab.as_deref() == Some(tab_id.as_str()) {
                        html_fullscreen_tab = None;
                        exit_borderless_fullscreen(&window, saved_fullscreen_state.take());
                        let _ = ui_webview.set_visible(true);
                    }
                    visible_panes.retain(|(pid, _)| pid != &tab_id);
                    if let Some(wv) = tab_webviews.remove(&tab_id) {
                        let _ = wv.set_visible(false);
                        let owns_active_dl = active_downloads
                            .values()
                            .any(|e| e.owner_tab_id.as_deref() == Some(tab_id.as_str()));
                        if owns_active_dl {
                            // Keep this hidden WebView alive until its active download completes
                            detached_download_webviews.insert(tab_id.clone(), wv);
                        }
                    }
                    is_content_visible = !visible_panes.is_empty();
                    apply_zorder_and_rgn(
                        &ui_webview,
                        &tab_webviews,
                        &ext_popup_webview,
                        &visible_panes,
                        overlay_active,
                        &overlay_rects,
                        &window,
                    );
                }
                UserEvent::SetTabMuted { tab_id, muted } => {
                    if muted {
                        muted_tabs.insert(tab_id.clone());
                    } else {
                        muted_tabs.remove(&tab_id);
                    }
                    if let Some(wv) = tab_webviews.get(&tab_id) {
                        unsafe {
                            if let Ok(wv8) = wv.webview().cast::<ICoreWebView2_8>() {
                                let _ = wv8.SetIsMuted(muted);
                            }
                        }
                    }
                }
                UserEvent::GoBack { tab_id } => {
                    let target = tab_id.filter(|s| !s.is_empty()).unwrap_or_else(|| active_tab_id.clone());
                    let is_visible_in_layout = visible_panes.iter().any(|(pid, _)| pid == &target);
                    if !is_visible_in_layout {
                        let _ = ui_webview.evaluate_script(
                            "if (window.markAPI && window.markAPI.__onNavigateBack) { window.markAPI.__onNavigateBack(); }"
                        );
                    } else {
                        let mut did_web_back = false;
                        if let Some(wv) = tab_webviews.get_mut(&target) {
                            let mut can_back = Default::default();
                            let ok = unsafe { wv.webview().CanGoBack(&mut can_back).is_ok() };
                            if ok && can_back.as_bool() {
                                let _ = wv.go_back();
                                did_web_back = true;
                            }
                        }
                        if !did_web_back && !target.is_empty() {
                            let _ = proxy.send_event(UserEvent::ReturnToHome { tab_id: target });
                        }
                    }
                }
                UserEvent::GoForward { tab_id } => {
                    let target = tab_id.filter(|s| !s.is_empty()).unwrap_or_else(|| active_tab_id.clone());
                    let is_visible_in_layout = visible_panes.iter().any(|(pid, _)| pid == &target);
                    if !is_visible_in_layout {
                        let _ = ui_webview.evaluate_script(
                            "if (window.markAPI && window.markAPI.__onNavigateForward) { window.markAPI.__onNavigateForward(); }"
                        );
                    } else if let Some(wv) = tab_webviews.get_mut(&target) {
                        let _ = wv.go_forward();
                    }
                }
                UserEvent::MouseBack { tab_id } => {
                    if last_mouse_nav.elapsed().as_millis() >= 200 {
                        last_mouse_nav = std::time::Instant::now();
                        let is_visible_in_layout = visible_panes.iter().any(|(pid, _)| pid == &tab_id);
                        if !is_visible_in_layout {
                            let _ = ui_webview.evaluate_script(
                                "if (window.markAPI && window.markAPI.__onNavigateBack) { window.markAPI.__onNavigateBack(); }"
                            );
                        } else {
                            let mut did_web_back = false;
                            if let Some(wv) = tab_webviews.get_mut(&tab_id) {
                                let mut flag = Default::default();
                                let ok = unsafe { wv.webview().CanGoBack(&mut flag).is_ok() };
                                if ok && flag.as_bool() {
                                    let _ = wv.go_back();
                                    did_web_back = true;
                                }
                            }
                            if !did_web_back && !tab_id.is_empty() {
                                let _ = proxy.send_event(UserEvent::ReturnToHome { tab_id });
                            }
                        }
                    }
                }
                UserEvent::MouseForward { tab_id } => {
                    if last_mouse_nav.elapsed().as_millis() >= 200 {
                        last_mouse_nav = std::time::Instant::now();
                        let is_visible_in_layout = visible_panes.iter().any(|(pid, _)| pid == &tab_id);
                        if !is_visible_in_layout {
                            let _ = ui_webview.evaluate_script(
                                "if (window.markAPI && window.markAPI.__onNavigateForward) { window.markAPI.__onNavigateForward(); }"
                            );
                        } else if let Some(wv) = tab_webviews.get_mut(&tab_id) {
                            let mut flag = Default::default();
                            let ok = unsafe { wv.webview().CanGoForward(&mut flag).is_ok() };
                            if ok && flag.as_bool() {
                                let _ = wv.go_forward();
                            }
                        }
                    }
                }
                UserEvent::HistoryChanged { tab_id } => {
                    if let Some(wv) = tab_webviews.get(&tab_id) {
                        let mut b = Default::default();
                        let mut f = Default::default();
                        let can_back = unsafe { wv.webview().CanGoBack(&mut b).is_ok() && b.as_bool() };
                        let can_fwd = unsafe { wv.webview().CanGoForward(&mut f).is_ok() && f.as_bool() };
                        let cur_url = wv.url().unwrap_or_default();
                        let is_web = !cur_url.is_empty() && !cur_url.starts_with("about:") && !cur_url.starts_with("mark:");
                        let escaped_id = escape_js(&tab_id);
                        let escaped_url = escape_js(&cur_url);
                        let js = if !cur_url.is_empty() {
                            format!(
                                "if (window.markAPI && window.markAPI.__onTabUpdate) {{ window.markAPI.__onTabUpdate('{}', {{ url: '{}', canGoBack: {}, canGoForward: {} }}); }}",
                                escaped_id,
                                escaped_url,
                                can_back || is_web,
                                can_fwd
                            )
                        } else {
                            format!(
                                "if (window.markAPI && window.markAPI.__onTabUpdate) {{ window.markAPI.__onTabUpdate('{}', {{ canGoBack: {}, canGoForward: {} }}); }}",
                                escaped_id,
                                can_back,
                                can_fwd
                            )
                        };
                        let _ = ui_webview.evaluate_script(&js);
                    }
                }
                UserEvent::ReturnToHome { tab_id } => {
                    visible_panes.retain(|(pid, _)| pid != &tab_id);
                    if let Some(wv) = tab_webviews.get(&tab_id) {
                        let _ = wv.set_visible(false);
                    }
                    is_content_visible = !visible_panes.is_empty();
                    apply_zorder_and_rgn(
                        &ui_webview,
                        &tab_webviews,
                        &ext_popup_webview,
                        &visible_panes,
                        overlay_active,
                        &overlay_rects,
                        &window,
                    );
                    let escaped_id = escape_js(&tab_id);
                    let js = format!(
                        "if (window.markAPI && window.markAPI.__onReturnToHome) {{ window.markAPI.__onReturnToHome('{}'); }}",
                        escaped_id
                    );
                    let _ = ui_webview.evaluate_script(&js);
                }
                UserEvent::CloseTabFromPage { tab_id } => {
                    let escaped_id = escape_js(&tab_id);
                    let js = format!(
                        "if (window.markAPI && window.markAPI.__onCloseTab) {{ window.markAPI.__onCloseTab('{}'); }}",
                        escaped_id
                    );
                    let _ = ui_webview.evaluate_script(&js);
                }
                UserEvent::Reload { tab_id } => {
                    let target = tab_id.filter(|s| !s.is_empty()).unwrap_or_else(|| active_tab_id.clone());
                    if let Some(wv) = tab_webviews.get_mut(&target) {
                        let _ = wv.reload();
                    }
                }
                UserEvent::OpenNewTab(url) => {
                    let escaped = escape_js(&url);
                    let js = format!("if (window.__onOpenNewTab) {{ window.__onOpenNewTab('{}'); }}", escaped);
                    let _ = ui_webview.evaluate_script(&js);
                }
                UserEvent::TitleChanged { tab_id, title } => {
                    tab_titles.insert(tab_id.clone(), title.clone());
                    let escaped_title = escape_js(&title);
                    let escaped_id = escape_js(&tab_id);
                    let js = format!(
                        "if (window.markAPI && window.markAPI.__onTabUpdate) {{ window.markAPI.__onTabUpdate('{}', {{ title: '{}' }}); }}",
                        escaped_id, escaped_title
                    );
                    let _ = ui_webview.evaluate_script(&js);
                }
                UserEvent::LoadingChanged { tab_id, url, is_loading } => {
                    let (can_back, can_fwd) = if let Some(wv) = tab_webviews.get(&tab_id) {
                        let mut b = Default::default();
                        let mut f = Default::default();
                        let cb = unsafe { wv.webview().CanGoBack(&mut b).is_ok() && b.as_bool() };
                        let cf = unsafe { wv.webview().CanGoForward(&mut f).is_ok() && f.as_bool() };
                        (cb, cf)
                    } else {
                        (false, false)
                    };
                    let is_web = !url.is_empty() && !url.starts_with("about:") && !url.starts_with("mark:");
                    let escaped_url = escape_js(&url);
                    let escaped_id = escape_js(&tab_id);
                    let js = format!(
                        "if (window.markAPI && window.markAPI.__onTabUpdate) {{ window.markAPI.__onTabUpdate('{}', {{ url: '{}', isLoading: {}, canGoBack: {}, canGoForward: {} }}); }}",
                        escaped_id,
                        escaped_url,
                        is_loading,
                        can_back || is_web,
                        can_fwd
                    );
                    let _ = ui_webview.evaluate_script(&js);

                    if !is_loading {
                        if hyde_hidden && url.contains("youtube.com") {
                            if let Some(wv) = tab_webviews.get(&tab_id) {
                                let _ = wv.evaluate_script("if (window.__markSetHydeHidden) { window.__markSetHydeHidden(true); }");
                            }
                        }
                        if let Some(wv) = tab_webviews.get(&tab_id) {
                            let proxy_color = proxy.clone();
                            let tid_color = tab_id.clone();
                            let theme_js = r#"
                                (() => {
                                    try {
                                        const isValid = (c) => {
                                            if (!c || typeof c !== 'string') return false;
                                            const t = c.trim().toLowerCase();
                                            if (!t || t === 'transparent' || t === 'inherit' || t === 'initial' || t === 'unset') return false;
                                            if (t.startsWith('rgba') && (t.includes(', 0)') || t.includes(',0)'))) return false;
                                            return true;
                                        };
                                        const host = window.location.hostname || '';

                                        // 1. YouTube specific: ignore broken white meta theme-color
                                        if (host.includes('youtube.com')) {
                                            const masthead = document.querySelector('ytd-masthead, #masthead, #masthead-container');
                                            if (masthead) {
                                                const mBg = getComputedStyle(masthead).backgroundColor;
                                                if (isValid(mBg)) return mBg;
                                            }
                                            const isDark = document.querySelector('html[dark], ytd-app[dark]') ||
                                                document.documentElement?.hasAttribute('dark') ||
                                                window.matchMedia('(prefers-color-scheme: dark)').matches;
                                            return isDark ? '#0f0f0f' : '#ffffff';
                                        }

                                        // 2. Sample actual top-center pixel element (matches Arc/Dia seamless header)
                                        try {
                                            let curr = document.elementFromPoint(Math.floor(window.innerWidth / 2), 6);
                                            while (curr && curr !== document.documentElement && curr !== document.body) {
                                                const bg = getComputedStyle(curr).backgroundColor;
                                                if (isValid(bg)) return bg;
                                                curr = curr.parentElement;
                                            }
                                        } catch {}

                                        // 3. Header / Nav / Banner fallback
                                        const topEl = document.querySelector('header, [role="banner"], nav, .navbar, .top-bar');
                                        if (topEl) {
                                            const bg = getComputedStyle(topEl).backgroundColor;
                                            if (isValid(bg)) return bg;
                                        }

                                        // 4. Body & DocumentElement
                                        if (document.body) {
                                            const bg = getComputedStyle(document.body).backgroundColor;
                                            if (isValid(bg)) return bg;
                                        }
                                        if (document.documentElement) {
                                            const bg = getComputedStyle(document.documentElement).backgroundColor;
                                            if (isValid(bg)) return bg;
                                        }

                                        // 5. Meta theme-color fallback
                                        const metas = document.querySelectorAll('meta[name="theme-color"]');
                                        for (const m of metas) {
                                            if (isValid(m.content)) return m.content.trim();
                                        }
                                        return '#ffffff';
                                    } catch { return null; }
                                })()
                            "#;
                            let _ = wv.evaluate_script_with_callback(theme_js, move |res| {
                                if let Ok(Some(color)) = serde_json::from_str::<Option<String>>(&res) {
                                    if !color.is_empty() {
                                        let _ = proxy_color.send_event(UserEvent::ThemeColorChanged {
                                            tab_id: tid_color.clone(),
                                            color,
                                        });
                                    }
                                }
                            });
                        }
                    }
                }
                UserEvent::ThemeColorChanged { tab_id, color } => {
                    let escaped_color = escape_js(&color);
                    let escaped_id = escape_js(&tab_id);
                    let js = format!(
                        "if (window.markAPI && window.markAPI.__onTabUpdate) {{ window.markAPI.__onTabUpdate('{}', {{ themeColor: '{}' }}); }}",
                        escaped_id, escaped_color
                    );
                    let _ = ui_webview.evaluate_script(&js);
                }
                UserEvent::InstallExtension { ext_id } => {
                    let proxy_bg = proxy.clone();
                    let id_clone = ext_id.clone();
                    std::thread::spawn(move || {
                        let result = extensions::install_from_webstore(&id_clone);
                        let _ = proxy_bg.send_event(UserEvent::ExtensionInstallResult {
                            ext_id: id_clone,
                            result,
                        });
                    });
                }
                UserEvent::ExtensionInstallResult { ext_id, result } => {
                    let payload_json = match &result {
                        Ok(meta) => {
                            println!("[Mark Extensions] Installed {} ({})", meta.name, meta.id);
                            // Immediately load unpacked extension into live WebView2 profile
                            unsafe {
                                if let Ok(wv13) = ui_webview.webview().cast::<ICoreWebView2_13>() {
                                    if let Ok(profile) = wv13.Profile() {
                                        if let Ok(profile7) = profile.cast::<ICoreWebView2Profile7>() {
                                            let path_hs = HSTRING::from(meta.path.as_str());
                                            let handler = ProfileAddBrowserExtensionCompletedHandler::create(Box::new(|err, _| {
                                                println!("[Mark Extensions] Live AddBrowserExtension result: {:?}", err);
                                                Ok(())
                                            }));
                                            let _ = profile7.AddBrowserExtension(&path_hs, &handler);
                                        }
                                    }
                                }
                            }
                            serde_json::json!({
                                "success": true,
                                "id": meta.id,
                                "name": meta.name,
                                "version": meta.version
                            })
                        }
                        Err(err) => {
                            eprintln!("[Mark Extensions] Install failed for {}: {}", ext_id, err);
                            serde_json::json!({
                                "success": false,
                                "id": ext_id,
                                "error": err
                            })
                        }
                    };

                    // Notify UI WebView
                    let js = format!(
                        "if (window.markAPI && window.markAPI.__onExtensionInstallResult) {{ window.markAPI.__onExtensionInstallResult('{}', {}); }}",
                        escape_js(&ext_id),
                        payload_json
                    );
                    let _ = ui_webview.evaluate_script(&js);

                    // Refresh installed list in UI
                    let list = extensions::list_installed_extensions();
                    if let Ok(list_json) = serde_json::to_string(&list) {
                        let list_js = format!(
                            "if (window.markAPI && window.markAPI.__onExtensionsList) {{ window.markAPI.__onExtensionsList({}); }}",
                            list_json
                        );
                        let _ = ui_webview.evaluate_script(&list_js);
                    }

                    // Update button state in active Chrome Web Store tab
                    let status_text = if result.is_ok() { "Added to Mark" } else { "Add to Chrome" };
                    let btn_js = format!(
                        "document.querySelectorAll('[data-mark-installing]').forEach(el => {{ el.innerText = '{}'; el.removeAttribute('data-mark-installing'); }});",
                        status_text
                    );
                    if let Some(wv) = tab_webviews.get_mut(&active_tab_id) {
                        let _ = wv.evaluate_script(&btn_js);
                    }
                }
                UserEvent::GetExtensions => {
                    let list = extensions::list_installed_extensions();
                    if let Ok(list_json) = serde_json::to_string(&list) {
                        let js = format!(
                            "if (window.markAPI && window.markAPI.__onExtensionsList) {{ window.markAPI.__onExtensionsList({}); }}",
                            list_json
                        );
                        let _ = ui_webview.evaluate_script(&js);
                    }
                }
                UserEvent::ToggleExtension { ext_id, enable } => {
                    let target_name = extensions::list_installed_extensions()
                        .into_iter()
                        .find(|e| e.id == ext_id)
                        .map(|e| e.name)
                        .unwrap_or_default();
                    let _ = extensions::toggle_extension(&ext_id, enable);
                    if !target_name.is_empty() {
                        unsafe {
                            if let Ok(wv13) = ui_webview.webview().cast::<ICoreWebView2_13>() {
                                if let Ok(profile) = wv13.Profile() {
                                    if let Ok(profile7) = profile.cast::<ICoreWebView2Profile7>() {
                                        let tname = target_name.clone();
                                        let handler = ProfileGetBrowserExtensionsCompletedHandler::create(Box::new(move |err, ext_list| {
                                            if err.is_ok() {
                                                if let Some(ext_list) = ext_list {
                                                    let mut count: u32 = 0;
                                                    let _ = ext_list.Count(&mut count);
                                                    for i in 0..count {
                                                        if let Ok(ext) = ext_list.GetValueAtIndex(i) {
                                                            let mut name_pwstr = PWSTR::null();
                                                            if ext.Name(&mut name_pwstr).is_ok() {
                                                                let rname = take_pwstr(name_pwstr);
                                                                if rname.eq_ignore_ascii_case(&tname)
                                                                    || rname.to_lowercase().contains(&tname.to_lowercase())
                                                                    || tname.to_lowercase().contains(&rname.to_lowercase())
                                                                {
                                                                    let eh = BrowserExtensionEnableCompletedHandler::create(Box::new(|_| Ok(())));
                                                                    let _ = ext.Enable(enable, &eh);
                                                                    break;
                                                                }
                                                            }
                                                        }
                                                    }
                                                }
                                            }
                                            Ok(())
                                        }));
                                        let _ = profile7.GetBrowserExtensions(&handler);
                                    }
                                }
                            }
                        }
                    }
                    let list = extensions::list_installed_extensions();
                    if let Ok(list_json) = serde_json::to_string(&list) {
                        let js = format!(
                            "if (window.markAPI && window.markAPI.__onExtensionsList) {{ window.markAPI.__onExtensionsList({}); }}",
                            list_json
                        );
                        let _ = ui_webview.evaluate_script(&js);
                    }
                }
                UserEvent::SetExtensionOption { ext_id, option, enable } => {
                    let _ = extensions::set_extension_option(&ext_id, &option, enable);
                    let list = extensions::list_installed_extensions();
                    if let Ok(list_json) = serde_json::to_string(&list) {
                        let js = format!(
                            "if (window.markAPI && window.markAPI.__onExtensionsList) {{ window.markAPI.__onExtensionsList({}); }}",
                            list_json
                        );
                        let _ = ui_webview.evaluate_script(&js);
                    }
                }
                UserEvent::RemoveExtension { ext_id } => {
                    let target_name = extensions::list_installed_extensions()
                        .into_iter()
                        .find(|e| e.id == ext_id)
                        .map(|e| e.name)
                        .unwrap_or_default();
                    let _ = extensions::remove_extension(&ext_id);
                    if !target_name.is_empty() {
                        unsafe {
                            if let Ok(wv13) = ui_webview.webview().cast::<ICoreWebView2_13>() {
                                if let Ok(profile) = wv13.Profile() {
                                    if let Ok(profile7) = profile.cast::<ICoreWebView2Profile7>() {
                                        let tname = target_name.clone();
                                        let handler = ProfileGetBrowserExtensionsCompletedHandler::create(Box::new(move |err, ext_list| {
                                            if err.is_ok() {
                                                if let Some(ext_list) = ext_list {
                                                    let mut count: u32 = 0;
                                                    let _ = ext_list.Count(&mut count);
                                                    for i in 0..count {
                                                        if let Ok(ext) = ext_list.GetValueAtIndex(i) {
                                                            let mut name_pwstr = PWSTR::null();
                                                            if ext.Name(&mut name_pwstr).is_ok() {
                                                                let rname = take_pwstr(name_pwstr);
                                                                if rname.eq_ignore_ascii_case(&tname)
                                                                    || rname.to_lowercase().contains(&tname.to_lowercase())
                                                                    || tname.to_lowercase().contains(&rname.to_lowercase())
                                                                {
                                                                    let rh = BrowserExtensionRemoveCompletedHandler::create(Box::new(|_| Ok(())));
                                                                    let _ = ext.Remove(&rh);
                                                                    break;
                                                                }
                                                            }
                                                        }
                                                    }
                                                }
                                            }
                                            Ok(())
                                        }));
                                        let _ = profile7.GetBrowserExtensions(&handler);
                                    }
                                }
                            }
                        }
                    }
                    let list = extensions::list_installed_extensions();
                    if let Ok(list_json) = serde_json::to_string(&list) {
                        let js = format!(
                            "if (window.markAPI && window.markAPI.__onExtensionsList) {{ window.markAPI.__onExtensionsList({}); }}",
                            list_json
                        );
                        let _ = ui_webview.evaluate_script(&js);
                    }
                }
                UserEvent::OpenIncognito => {
                    if let Ok(exe) = std::env::current_exe() {
                        println!("[Mark] Launching Incognito window: {:?}", exe);
                        launch_standalone_with_args(&exe, &["--incognito"]);
                    }
                }
                UserEvent::OpenExtensionPopup { ext_id } => {
                    let list = extensions::list_installed_extensions();
                    if let Some(meta) = list.into_iter().find(|e| e.id == ext_id) {
                        println!("[Mark Extensions] OpenExtensionPopup requested for '{}' (popup={:?}, options={:?})", meta.name, meta.popup_path, meta.options_path);
                        let page_path = meta.popup_path.or(meta.options_path).unwrap_or_else(|| "popup.html".to_string());
                        let target_name = meta.name.clone();
                        let commands_json = serde_json::to_string(&meta.commands).unwrap_or_else(|_| "[]".to_string());
                        let proxy_popup = proxy.clone();
                        unsafe {
                            if let Ok(wv13) = ui_webview.webview().cast::<ICoreWebView2_13>() {
                                if let Ok(profile) = wv13.Profile() {
                                    if let Ok(profile7) = profile.cast::<ICoreWebView2Profile7>() {
                                        let handler = ProfileGetBrowserExtensionsCompletedHandler::create(Box::new(move |err, ext_list| {
                                            println!("[Mark Extensions] GetBrowserExtensions err={:?}", err);
                                            if err.is_ok() {
                                                if let Some(ext_list) = ext_list {
                                                    let mut count: u32 = 0;
                                                    let _ = ext_list.Count(&mut count);
                                                    println!("[Mark Extensions] Loaded WebView2 extensions count={}", count);
                                                    let mut matched_id: Option<String> = None;
                                                    let mut partial_id: Option<String> = None;
                                                    let target_lower = target_name.trim().to_lowercase();
                                                    let target_alnum: String = target_lower.chars().filter(|c| c.is_alphanumeric()).collect();
                                                    for i in 0..count {
                                                        if let Ok(ext) = ext_list.GetValueAtIndex(i) {
                                                            let mut id_pwstr = PWSTR::null();
                                                            let mut name_pwstr = PWSTR::null();
                                                            if ext.Id(&mut id_pwstr).is_ok() && ext.Name(&mut name_pwstr).is_ok() {
                                                                let rid = take_pwstr(id_pwstr);
                                                                let rname = take_pwstr(name_pwstr);
                                                                let rname_lower = rname.trim().to_lowercase();
                                                                let rname_alnum: String = rname_lower.chars().filter(|c| c.is_alphanumeric()).collect();
                                                                if rid.eq_ignore_ascii_case(&ext_id) || rname_lower == target_lower || (!target_alnum.is_empty() && rname_alnum == target_alnum) {
                                                                    matched_id = Some(rid);
                                                                    break;
                                                                }
                                                                if partial_id.is_none() && (rname_lower.contains(&target_lower) || target_lower.contains(&rname_lower)) {
                                                                    partial_id = Some(rid);
                                                                }
                                                            }
                                                        }
                                                    }
                                                    if let Some(rid) = matched_id.or(partial_id) {
                                                        let popup_url = format!("chrome-extension://{}/{}", rid, page_path.trim_start_matches('/'));
                                                        println!("[Mark Extensions] Opening popup URL: {}", popup_url);
                                                        let _ = proxy_popup.send_event(UserEvent::OpenExtensionPopupResolved {
                                                            ext_id: ext_id.clone(),
                                                            url: popup_url,
                                                            commands_json: commands_json.clone(),
                                                        });
                                                    }
                                                }
                                            }
                                            Ok(())
                                        }));
                                        let _ = profile7.GetBrowserExtensions(&handler);
                                    }
                                }
                            }
                        }
                    }
                }
                UserEvent::OpenExtensionPopupResolved { ext_id, url, commands_json } => {
                    // Close previous popup if open
                    if let Some(old) = ext_popup_webview.take() {
                        let _ = old.set_visible(false);
                    }
                    let active_url = tab_urls
                        .get(&active_tab_id)
                        .cloned()
                        .or_else(|| tab_webviews.get(&active_tab_id).and_then(|w| w.url().ok()))
                        .unwrap_or_default();
                    let active_title = tab_titles.get(&active_tab_id).cloned().unwrap_or_default();
                    let active_tab_json = serde_json::json!({
                        "id": 1,
                        "windowId": 1,
                        "index": 0,
                        "active": true,
                        "highlighted": true,
                        "selected": true,
                        "pinned": false,
                        "incognito": is_incognito,
                        "status": "complete",
                        "url": active_url,
                        "pendingUrl": active_url,
                        "title": active_title
                    })
                    .to_string();
                    let mut all_tabs_vec: Vec<serde_json::Value> = Vec::new();
                    let mut idx_seq = 0usize;
                    for (tid, turl) in &tab_urls {
                        let is_act = tid == &active_tab_id;
                        all_tabs_vec.push(serde_json::json!({
                            "id": if is_act { 1 } else { idx_seq + 2 },
                            "windowId": 1,
                            "index": idx_seq,
                            "active": is_act,
                            "highlighted": is_act,
                            "selected": is_act,
                            "pinned": false,
                            "incognito": is_incognito,
                            "status": "complete",
                            "url": turl,
                            "pendingUrl": turl,
                            "title": tab_titles.get(tid).cloned().unwrap_or_default()
                        }));
                        idx_seq += 1;
                    }
                    if all_tabs_vec.is_empty() {
                        all_tabs_vec.push(serde_json::from_str(&active_tab_json).unwrap_or(serde_json::Value::Null));
                    }
                    let all_tabs_json = serde_json::to_string(&all_tabs_vec).unwrap_or_else(|_| "[]".to_string());
                    let ext_id_json = serde_json::to_string(&ext_id).unwrap_or_else(|_| "\"\"".to_string());
                    let stats_json = serde_json::json!({
                        "totalBlocked": shields_state.borrow().total_blocked,
                        "tabBlocked": tab_blocked_counts.get(&active_tab_id).copied().unwrap_or(0)
                    })
                    .to_string();

                    let scale = window.scale_factor();
                    let win_logical = window.inner_size().to_logical::<f64>(scale);
                    let popup_w = 340.0_f64.min((win_logical.width - 32.0).max(220.0));
                    let popup_h = 300.0_f64.min((win_logical.height - 64.0).max(160.0));
                    let popup_x = (win_logical.width - popup_w - 16.0).max(16.0);
                    let popup_y = 46.0_f64.min((win_logical.height - popup_h - 12.0).max(16.0));
                    let popup_bounds = Rect {
                        position: wry::dpi::Position::Logical(wry::dpi::LogicalPosition::new(popup_x, popup_y)),
                        size: wry::dpi::Size::Logical(wry::dpi::LogicalSize::new(popup_w, popup_h)),
                    };
                    let proxy_popup_ipc = proxy.clone();
                    let popup_init_template = r#"
                        (() => {
                            const FALLBACK_CMDS = __MARK_EXT_COMMANDS__;
                            const ACTIVE_TAB = __MARK_ACTIVE_TAB__;
                            const ALL_TABS = __MARK_ALL_TABS__;
                            const EXT_ID = __MARK_EXT_ID__;
                            const MARK_STATS = __MARK_STATS__;
                            let lastW = 0, lastH = 0;
                            const injectNoOverflow = () => {
                                try {
                                    if (!document.getElementById('mark-popup-fit')) {
                                        const st = document.createElement('style');
                                        st.id = 'mark-popup-fit';
                                        st.textContent = 'html { overflow-x: hidden !important; }';
                                        (document.head || document.documentElement)?.appendChild(st);
                                    }
                                } catch {}
                            };
                            const reportSize = () => {
                                try {
                                    injectNoOverflow();
                                    const b = document.body;
                                    if (!b) return;
                                    const de = document.documentElement;
                                    const prevHtmlW = de ? de.style.width : '';
                                    const prevBodyW = b.style.width;
                                    const prevHtmlH = de ? de.style.height : '';
                                    const prevBodyH = b.style.height;
                                    if (!b.style.width && getComputedStyle(b).width === window.innerWidth + 'px') {
                                        b.style.width = 'fit-content';
                                    }
                                    if (!b.style.height && getComputedStyle(b).height === window.innerHeight + 'px') {
                                        b.style.height = 'fit-content';
                                    }
                                    if (de && !de.style.width) de.style.width = 'fit-content';
                                    if (de && !de.style.height) de.style.height = 'fit-content';

                                    const br = b.getBoundingClientRect();
                                    let maxR = br.width;
                                    let maxB = br.height;
                                    for (const ch of b.children) {
                                        const cr = ch.getBoundingClientRect();
                                        if (cr.right > maxR) maxR = cr.right;
                                        if (cr.bottom > maxB) maxB = cr.bottom;
                                    }
                                    const w = Math.ceil(Math.max(maxR, b.scrollWidth, 220));
                                    const h = Math.ceil(Math.max(maxB, b.scrollHeight, 100));

                                    if (de) {
                                        de.style.width = prevHtmlW;
                                        de.style.height = prevHtmlH;
                                    }
                                    b.style.width = prevBodyW;
                                    b.style.height = prevBodyH;

                                    if (Math.abs(w - lastW) >= 2 || Math.abs(h - lastH) >= 2) {
                                        lastW = w;
                                        lastH = h;
                                        window.ipc?.postMessage(JSON.stringify({ type: 'resize_ext_popup', width: w, height: h }));
                                    }
                                } catch {}
                            };
                            window.addEventListener('DOMContentLoaded', () => {
                                reportSize();
                                setTimeout(reportSize, 60);
                                setTimeout(reportSize, 220);
                                if (typeof ResizeObserver !== 'undefined' && document.body) {
                                    new ResizeObserver(reportSize).observe(document.body);
                                }
                            });
                            window.addEventListener('load', () => {
                                reportSize();
                                setTimeout(reportSize, 120);
                            });

                            // Populate manifest/custom shortcuts when WebView2 chrome.commands.getAll omits suggested_key
                            try {
                                const c = window.chrome = window.chrome || {};
                                if (Array.isArray(FALLBACK_CMDS) && FALLBACK_CMDS.length > 0) {
                                    const origCmds = c.commands || {};
                                    const origGetAll = typeof origCmds.getAll === 'function' ? origCmds.getAll.bind(origCmds) : null;
                                    c.commands = origCmds;
                                    c.commands.getAll = async function(cb) {
                                        let list = [];
                                        try {
                                            if (origGetAll) {
                                                list = await new Promise((res) => {
                                                    try {
                                                        const ret = origGetAll((items) => res(Array.isArray(items) ? items : []));
                                                        if (ret && typeof ret.then === 'function') ret.then(res).catch(() => res([]));
                                                    } catch { res([]); }
                                                });
                                            }
                                        } catch {}
                                        const merged = (list && list.length > 0)
                                            ? list.map((item) => {
                                                if (item) {
                                                    const fb = FALLBACK_CMDS.find((f) => f.name === item.name);
                                                    if (fb && typeof fb.shortcut === 'string') return { ...item, shortcut: fb.shortcut };
                                                }
                                                return item;
                                            })
                                            : FALLBACK_CMDS;
                                        if (typeof cb === 'function') cb(merged);
                                        return merged;
                                    };
                                }
                            } catch {}

                            // Sync Hyde toggle changes immediately with active YouTube tabs
                            try {
                                const st = window.chrome && window.chrome.storage && window.chrome.storage.local;
                                if (st && typeof st.set === 'function') {
                                    const origSet = st.set.bind(st);
                                    st.set = function(items, cb) {
                                        if (items && typeof items.hidden === 'boolean') {
                                            window.ipc?.postMessage(JSON.stringify({ type: 'hyde_state', hidden: items.hidden }));
                                        }
                                        return origSet(items, cb);
                                    };
                                }
                                if (st && typeof st.get === 'function') {
                                    const origGet = st.get.bind(st);
                                    st.get = function(keys, cb) {
                                        const ret = origGet(keys, cb);
                                        if (ret && typeof ret.then === 'function') {
                                            ret.then((res) => {
                                                if (res && typeof res.hidden === 'boolean') {
                                                    window.ipc?.postMessage(JSON.stringify({ type: 'hyde_state', hidden: res.hidden }));
                                                }
                                            }).catch(() => {});
                                        }
                                        return ret;
                                    };
                                }
                            } catch {}

                            // Universal chrome.tabs, chrome.windows & chrome.scripting bridge so extensions see active website tab like Chrome
                            try {
                                const c = window.chrome = window.chrome || {};
                                const origTabs = c.tabs || {};
                                c.tabs = origTabs;

                                const matchUrlPattern = (url, pat) => {
                                    if (!pat) return true;
                                    if (Array.isArray(pat)) return pat.some((p) => matchUrlPattern(url, p));
                                    if (pat === '<all_urls>') return /^https?:/i.test(url);
                                    try {
                                        const esc = String(pat).replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
                                        return new RegExp('^' + esc + '$', 'i').test(url || '');
                                    } catch { return true; }
                                };

                                const filterTabs = (q) => {
                                    if (!q) return ALL_TABS.slice();
                                    let res = ALL_TABS.slice();
                                    if (q.active === true) res = res.filter((t) => t.active);
                                    else if (q.active === false) res = res.filter((t) => !t.active);
                                    if (q.url) res = res.filter((t) => matchUrlPattern(t.url, q.url));
                                    if (res.length === 0 && (q.active || q.currentWindow || q.lastFocusedWindow)) {
                                        if (ACTIVE_TAB && ACTIVE_TAB.url && (!q.url || matchUrlPattern(ACTIVE_TAB.url, q.url))) {
                                            return [ACTIVE_TAB];
                                        }
                                    }
                                    return res;
                                };

                                const origQuery = typeof origTabs.query === 'function' ? origTabs.query.bind(origTabs) : null;
                                c.tabs.query = function(queryInfo, cb) {
                                    const p = (async () => {
                                        let list = [];
                                        try {
                                            if (origQuery) {
                                                list = await new Promise((res) => {
                                                    try {
                                                        const ret = origQuery(queryInfo || {}, (items) => res(Array.isArray(items) ? items : []));
                                                        if (ret && typeof ret.then === 'function') ret.then(res).catch(() => res([]));
                                                    } catch { res([]); }
                                                });
                                            }
                                        } catch {}
                                        const hasWebTab = Array.isArray(list) && list.some((t) => t && t.url && /^https?:/i.test(t.url));
                                        const finalTabs = hasWebTab ? list : filterTabs(queryInfo);
                                        if (typeof cb === 'function') cb(finalTabs);
                                        return finalTabs;
                                    })();
                                    return p;
                                };

                                c.tabs.get = function(tabId, cb) {
                                    const found = ALL_TABS.find((t) => t.id === tabId) || ACTIVE_TAB;
                                    if (typeof cb === 'function') cb(found);
                                    return Promise.resolve(found);
                                };
                                c.tabs.getCurrent = function(cb) {
                                    if (typeof cb === 'function') cb(ACTIVE_TAB);
                                    return Promise.resolve(ACTIVE_TAB);
                                };
                                c.tabs.reload = function(tabId, opts, cb) {
                                    if (typeof opts === 'function') cb = opts;
                                    window.ipc?.postMessage(JSON.stringify({ type: 'reload_active_tab' }));
                                    if (typeof cb === 'function') cb();
                                    return Promise.resolve();
                                };
                                c.tabs.update = function(tabId, props, cb) {
                                    if (typeof props === 'function') { cb = props; props = tabId; }
                                    if (props && props.url) {
                                        window.ipc?.postMessage(JSON.stringify({ type: 'nav_active_tab', url: String(props.url) }));
                                    }
                                    const updated = { ...ACTIVE_TAB, ...(props || {}) };
                                    if (typeof cb === 'function') cb(updated);
                                    return Promise.resolve(updated);
                                };

                                const origCreate = typeof origTabs.create === 'function' ? origTabs.create.bind(origTabs) : null;
                                c.tabs.create = function(opts, cb) {
                                    const targetUrl = opts && opts.url ? String(opts.url) : '';
                                    if (targetUrl) {
                                        window.ipc?.postMessage(JSON.stringify({ type: 'open_ext_url', url: targetUrl }));
                                        const created = { id: Date.now(), windowId: 1, url: targetUrl, active: true };
                                        if (typeof cb === 'function') cb(created);
                                        return Promise.resolve(created);
                                    }
                                    if (origCreate) return origCreate(opts, cb);
                                    return Promise.resolve({});
                                };

                                const origSendMessage = typeof origTabs.sendMessage === 'function' ? origTabs.sendMessage.bind(origTabs) : null;
                                c.tabs.sendMessage = function(tabId, msg, opts, cb) {
                                    if (typeof opts === 'function') cb = opts;
                                    if (origSendMessage) {
                                        try {
                                            const ret = origSendMessage(tabId, msg, typeof opts === 'object' ? opts : undefined, cb);
                                            if (ret && typeof ret.then === 'function') return ret;
                                            return Promise.resolve(ret);
                                        } catch (e) {
                                            return Promise.reject(e);
                                        }
                                    }
                                    return Promise.reject(new Error('No receiver in tab'));
                                };

                                // chrome.windows fallback
                                const origWin = c.windows || {};
                                c.windows = origWin;
                                const makeWin = () => ({
                                    id: 1,
                                    focused: true,
                                    top: 0,
                                    left: 0,
                                    width: window.screen ? window.screen.width : 1440,
                                    height: window.screen ? window.screen.height : 900,
                                    incognito: !!(ACTIVE_TAB && ACTIVE_TAB.incognito),
                                    type: 'normal',
                                    state: 'normal',
                                    alwaysOnTop: false,
                                    tabs: ALL_TABS
                                });
                                if (typeof origWin.getCurrent !== 'function') {
                                    c.windows.getCurrent = (opts, cb) => {
                                        if (typeof opts === 'function') cb = opts;
                                        const w = makeWin();
                                        if (typeof cb === 'function') cb(w);
                                        return Promise.resolve(w);
                                    };
                                }
                                if (typeof origWin.getLastFocused !== 'function') {
                                    c.windows.getLastFocused = c.windows.getCurrent;
                                }
                                if (typeof origWin.getAll !== 'function') {
                                    c.windows.getAll = (opts, cb) => {
                                        if (typeof opts === 'function') cb = opts;
                                        const list = [makeWin()];
                                        if (typeof cb === 'function') cb(list);
                                        return Promise.resolve(list);
                                    };
                                }

                                // chrome.scripting.executeScript fallback via Mark host for already-open tabs
                                const origScripting = c.scripting || {};
                                const origExec = typeof origScripting.executeScript === 'function' ? origScripting.executeScript.bind(origScripting) : null;
                                c.scripting = origScripting;
                                c.scripting.executeScript = async function(injection, cb) {
                                    try {
                                        if (origExec) {
                                            const r = await origExec(injection);
                                            if (Array.isArray(r) && r.length > 0) {
                                                if (typeof cb === 'function') cb(r);
                                                return r;
                                            }
                                        }
                                    } catch {}
                                    if (injection && Array.isArray(injection.files) && injection.files.length > 0 && EXT_ID) {
                                        window.ipc?.postMessage(JSON.stringify({
                                            type: 'exec_ext_script',
                                            extId: EXT_ID,
                                            files: injection.files
                                        }));
                                    }
                                    const out = [{ frameId: 0, result: null }];
                                    if (typeof cb === 'function') cb(out);
                                    return out;
                                };

                                // chrome.runtime.sendMessage bridge: if background worker lacks WebView2 tab context (e.g. AdGuard getTabInfoForPopup), synthesize active-tab response
                                const origRt = c.runtime || {};
                                const origRtSend = typeof origRt.sendMessage === 'function' ? origRt.sendMessage.bind(origRt) : null;
                                if (origRtSend) {
                                    const getHost = (u) => {
                                        try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; }
                                    };
                                    const getAllowSet = () => {
                                        try { return new Set(JSON.parse(localStorage.getItem('__mark_ext_allowlist') || '[]')); } catch { return new Set(); }
                                    };
                                    const saveAllowSet = (set) => {
                                        try { localStorage.setItem('__mark_ext_allowlist', JSON.stringify(Array.from(set))); } catch {}
                                    };
                                    c.runtime.sendMessage = function(...args) {
                                        let cb = typeof args[args.length - 1] === 'function' ? args.pop() : null;
                                        const msg = (typeof args[0] === 'string' && args.length > 1) ? args[1] : args[0];
                                        const mtype = msg && msg.type;
                                        const curUrl = (ACTIVE_TAB && ACTIVE_TAB.url) || '';
                                        const curHost = getHost(curUrl);

                                        if (mtype === 'addAllowlistDomainForTabId' && curHost) {
                                            const s = getAllowSet(); s.add(curHost); saveAllowSet(s);
                                            try {
                                                origRtSend({ type: 'addAllowlistDomainForUrl', data: { url: curUrl } });
                                            } catch {}
                                        } else if (mtype === 'addAllowlistDomainForUrl' && msg.data && msg.data.url) {
                                            const h = getHost(msg.data.url);
                                            if (h) { const s = getAllowSet(); s.add(h); saveAllowSet(s); }
                                        } else if (mtype === 'removeAllowlistDomain' && curHost) {
                                            const s = getAllowSet(); s.delete(curHost); saveAllowSet(s);
                                        } else if (mtype === 'changeApplicationFilteringPaused' && msg.data) {
                                            try { localStorage.setItem('__mark_ext_paused', msg.data.state ? '1' : '0'); } catch {}
                                        }

                                        const invokeRaw = () => new Promise((res) => {
                                            let settled = false;
                                            const done = (v) => {
                                                if (!settled) { settled = true; res(v); }
                                            };
                                            try {
                                                const r = origRtSend(...args, (resp) => {
                                                    try { void origRt.lastError; } catch {}
                                                    done(resp);
                                                });
                                                if (r && typeof r.then === 'function') {
                                                    r.then(done).catch(() => done(undefined));
                                                }
                                            } catch {
                                                done(undefined);
                                            }
                                            setTimeout(() => done(undefined), 400);
                                        });

                                        const p = invokeRaw().then((resp) => {
                                            if (mtype === 'getTabInfoForPopup' && (!resp || !resp.frameInfo || !resp.settings || !resp.settings.names)) {
                                                const isHttp = /^https?:/i.test(curUrl);
                                                const allowSet = getAllowSet();
                                                const isAllow = !!(curHost && allowSet.has(curHost));
                                                let paused = false;
                                                try { paused = localStorage.getItem('__mark_ext_paused') === '1'; } catch {}
                                                const tb = (MARK_STATS && MARK_STATS.tabBlocked) || 0;
                                                const tot = (MARK_STATS && MARK_STATS.totalBlocked) || 0;
                                                const statBucket = { total: tot, Advertising: tot, Trackers: 0, SocialMedia: 0, Cdn: 0, Other: 0 };
                                                const todayBucket = { total: tb, Advertising: tb, Trackers: 0, SocialMedia: 0, Cdn: 0, Other: 0 };
                                                const fallbackResp = {
                                                    frameInfo: {
                                                        url: curUrl || null,
                                                        isFilteringPossible: isHttp,
                                                        domainName: curHost || null,
                                                        applicationFilteringDisabled: paused,
                                                        urlFilteringDisabled: !isHttp,
                                                        documentAllowlisted: isAllow,
                                                        userAllowlisted: isAllow,
                                                        canAddRemoveRule: isHttp,
                                                        frameRule: isAllow ? { filterId: 100, ruleText: '@@||' + curHost + '^$document' } : null,
                                                        totalBlockedTab: tb,
                                                        totalBlocked: tot
                                                    },
                                                    stats: {
                                                        today: [todayBucket],
                                                        lastWeek: [statBucket],
                                                        lastMonth: [statBucket],
                                                        lastYear: [statBucket],
                                                        overall: [statBucket],
                                                        blockedCategories: [
                                                            { categoryId: 'total', categoryName: 'All categories' },
                                                            { categoryId: 'Advertising', categoryName: 'Advertising' },
                                                            { categoryId: 'Trackers', categoryName: 'Trackers' },
                                                            { categoryId: 'SocialMedia', categoryName: 'Social media' },
                                                            { categoryId: 'Cdn', categoryName: 'Content delivery networks' },
                                                            { categoryId: 'Other', categoryName: 'Other' }
                                                        ]
                                                    },
                                                    settings: {
                                                        names: {
                                                            AppearanceTheme: 'appearance-theme',
                                                            DisableShowPageStats: 'disable-show-page-statistic',
                                                            DisableDetectFilters: 'detect-filters-disabled',
                                                            DisableSafebrowsing: 'safebrowsing-disabled',
                                                            FiltersUpdatePeriod: 'filters-update-period',
                                                            DisableFiltering: 'adguard-disabled',
                                                            UseOptimizedFilters: 'use-optimized-filters',
                                                            DisableCollectHits: 'hits-count-disabled',
                                                            AllowAnonymizedUsageData: 'allow-anonymized-usage-data',
                                                            DisableShowContextMenu: 'context-menu-disabled',
                                                            DisableShowAdguardPromoInfo: 'show-info-about-adguard-disabled',
                                                            DisableShowAppUpdatedNotification: 'show-app-updated-disabled',
                                                            HideRateBlock: 'hide-rate-block',
                                                            UserRulesEditorWrap: 'user-rules-editor-wrap',
                                                            AllowlistDomains: 'allowlist-domains',
                                                            InvertedAllowlistDomains: 'block-list-domains',
                                                            AllowlistEnabled: 'allowlist-enabled',
                                                            DefaultAllowlistMode: 'default-allowlist-mode'
                                                        },
                                                        defaultValues: {
                                                            'appearance-theme': 'dark',
                                                            'adguard-disabled': false,
                                                            'allow-anonymized-usage-data': false
                                                        },
                                                        values: {
                                                            'appearance-theme': 'dark',
                                                            'adguard-disabled': paused,
                                                            'allow-anonymized-usage-data': false,
                                                            'show-info-about-adguard-disabled': false
                                                        }
                                                    },
                                                    options: {
                                                        showStatsSupported: true,
                                                        isFirefoxBrowser: false,
                                                        showInfoAboutFullVersion: true,
                                                        isMacOs: false,
                                                        isEdgeBrowser: true,
                                                        notification: null,
                                                        isDisableShowAdguardPromoInfo: false,
                                                        hasUserRulesToReset: false,
                                                        showSearchAccessWarning: false
                                                    }
                                                };
                                                if (cb) cb(fallbackResp);
                                                return fallbackResp;
                                            }
                                            if (cb) cb(resp);
                                            return resp;
                                        });
                                        return cb ? undefined : p;
                                    };
                                }
                            } catch {}

                            window.addEventListener('blur', () => {
                                setTimeout(() => {
                                    if (!document.hasFocus() && window.ipc) {
                                        window.ipc.postMessage('close_ext_popup');
                                    }
                                }, 180);
                            });
                            window.addEventListener('keydown', (e) => {
                                if (e.key === 'Escape' && window.ipc) {
                                    window.ipc.postMessage('close_ext_popup');
                                }
                            });
                        })();
                    "#;
                    let popup_init_script = popup_init_template
                        .replace("__MARK_EXT_COMMANDS__", &commands_json)
                        .replace("__MARK_ACTIVE_TAB__", &active_tab_json)
                        .replace("__MARK_ALL_TABS__", &all_tabs_json)
                        .replace("__MARK_EXT_ID__", &ext_id_json)
                        .replace("__MARK_STATS__", &stats_json);
                    match WebViewBuilder::new_with_web_context(&mut web_context)
                        .with_environment(ui_webview.environment())
                        .with_bounds(popup_bounds)
                        .with_visible(true)
                        .with_devtools(true)
                        .with_additional_browser_args(MARK_BROWSER_ARGS)
                        .with_browser_extensions_enabled(true)
                        .with_initialization_script(&popup_init_script)
                        .with_ipc_handler(move |req: Request<String>| {
                            let body = req.body().trim();
                            if body == "close_ext_popup" {
                                let _ = proxy_popup_ipc.send_event(UserEvent::CloseExtensionPopup);
                            } else if let Ok(v) = serde_json::from_str::<serde_json::Value>(body) {
                                match v.get("type").and_then(|t| t.as_str()) {
                                    Some("resize_ext_popup") => {
                                        if let (Some(w), Some(h)) = (
                                            v.get("width").and_then(|x| x.as_f64()),
                                            v.get("height").and_then(|x| x.as_f64()),
                                        ) {
                                            let _ = proxy_popup_ipc.send_event(UserEvent::ResizeExtensionPopup { width: w, height: h });
                                        }
                                    }
                                    Some("open_ext_url") => {
                                        if let Some(u) = v.get("url").and_then(|x| x.as_str()) {
                                            let mapped = if u.contains("://extensions/shortcuts") {
                                                "mark://settings?section=extensions&view=shortcuts".to_string()
                                            } else if u.starts_with("chrome://extensions") {
                                                "mark://settings?section=extensions".to_string()
                                            } else {
                                                u.to_string()
                                            };
                                            let _ = proxy_popup_ipc.send_event(UserEvent::OpenNewTab(mapped));
                                            let _ = proxy_popup_ipc.send_event(UserEvent::CloseExtensionPopup);
                                        }
                                    }
                                    Some("hyde_state") => {
                                        if let Some(h) = v.get("hidden").and_then(|x| x.as_bool()) {
                                            let _ = proxy_popup_ipc.send_event(UserEvent::SetHydeHidden { hidden: Some(h) });
                                        }
                                    }
                                    Some("reload_active_tab") => {
                                        let _ = proxy_popup_ipc.send_event(UserEvent::Reload { tab_id: None });
                                    }
                                    Some("nav_active_tab") => {
                                        if let Some(u) = v.get("url").and_then(|x| x.as_str()) {
                                            let _ = proxy_popup_ipc.send_event(UserEvent::Navigate { tab_id: String::new(), url: u.to_string() });
                                        }
                                    }
                                    Some("exec_ext_script") => {
                                        if let (Some(eid), Some(files_arr)) = (
                                            v.get("extId").and_then(|x| x.as_str()),
                                            v.get("files").and_then(|x| x.as_array()),
                                        ) {
                                            let files: Vec<String> = files_arr
                                                .iter()
                                                .filter_map(|f| f.as_str().map(|s| s.to_string()))
                                                .collect();
                                            if !files.is_empty() {
                                                let _ = proxy_popup_ipc.send_event(UserEvent::ExecExtensionScript {
                                                    ext_id: eid.to_string(),
                                                    files,
                                                });
                                            }
                                        }
                                    }
                                    _ => {}
                                }
                            }
                        })
                        .with_on_page_load_handler(|ev, loaded_url| {
                            let state = if matches!(ev, PageLoadEvent::Finished) { "Finished" } else { "Started" };
                            println!("[Mark Extensions] Popup page load {}: {}", state, loaded_url);
                        })
                        .with_url(&url)
                        .build_as_child(&window)
                    {
                        Ok(popup_wv) => {
                            let _ = popup_wv.set_bounds(popup_bounds);
                            let _ = popup_wv.set_visible(true);
                            unsafe {
                                let proxy_popup_nw = proxy.clone();
                                let mut nw_tok: i64 = 0;
                                let _ = popup_wv.webview().add_NewWindowRequested(
                                    &webview2_com::NewWindowRequestedEventHandler::create(Box::new(move |_, args| {
                                        if let Some(args) = args {
                                            let mut uri_pw = PWSTR::null();
                                            if args.Uri(&mut uri_pw).is_ok() {
                                                let uri = take_pwstr(uri_pw);
                                                if !uri.is_empty() {
                                                    let mapped = if uri.contains("://extensions/shortcuts") {
                                                        "mark://settings?section=extensions&view=shortcuts".to_string()
                                                    } else if uri.starts_with("chrome://extensions") {
                                                        "mark://settings?section=extensions".to_string()
                                                    } else {
                                                        uri
                                                    };
                                                    let _ = args.SetHandled(true);
                                                    let _ = proxy_popup_nw.send_event(UserEvent::OpenNewTab(mapped));
                                                    let _ = proxy_popup_nw.send_event(UserEvent::CloseExtensionPopup);
                                                }
                                            }
                                        }
                                        Ok(())
                                    })),
                                    &mut nw_tok,
                                );
                                SetWindowPos(
                                    popup_wv.hwnd().0 as _,
                                    HWND_TOP,
                                    0,
                                    0,
                                    0,
                                    0,
                                    SWP_NOMOVE | SWP_NOSIZE,
                                );
                            }
                            let _ = popup_wv.focus();
                            println!("[Mark Extensions] Popup WebView visible at {:?}", popup_bounds);
                            ext_popup_webview = Some(popup_wv);
                        }
                        Err(e) => {
                            eprintln!("[Mark Extensions] Failed to build popup webview: {:?}", e);
                        }
                    }
                }
                UserEvent::ResizeExtensionPopup { width, height } => {
                    if let Some(ref popup_wv) = ext_popup_webview {
                        let scale = window.scale_factor();
                        let win_logical = window.inner_size().to_logical::<f64>(scale);
                        let max_w = (win_logical.width - 32.0).max(220.0);
                        let max_h = (win_logical.height - 64.0).max(160.0);
                        let popup_w = (width + 4.0).clamp(220.0, max_w);
                        let popup_h = (height + 4.0).clamp(100.0, max_h);
                        let popup_x = (win_logical.width - popup_w - 16.0).clamp(16.0, (win_logical.width - popup_w - 8.0).max(16.0));
                        let popup_y = 46.0_f64.min((win_logical.height - popup_h - 12.0).max(16.0));
                        let popup_bounds = Rect {
                            position: wry::dpi::Position::Logical(wry::dpi::LogicalPosition::new(popup_x, popup_y)),
                            size: wry::dpi::Size::Logical(wry::dpi::LogicalSize::new(popup_w, popup_h)),
                        };
                        let _ = popup_wv.set_bounds(popup_bounds);
                    }
                }
                UserEvent::CloseExtensionPopup => {
                    if let Some(old) = ext_popup_webview.take() {
                        let _ = old.set_visible(false);
                    }
                }
                UserEvent::SetExtensionShortcut { ext_id, command, shortcut } => {
                    let _ = extensions::set_extension_shortcut(&ext_id, &command, &shortcut);
                    let list = extensions::list_installed_extensions();
                    if let Ok(list_json) = serde_json::to_string(&list) {
                        let js = format!(
                            "if (window.markAPI && window.markAPI.__onExtensionsList) {{ window.markAPI.__onExtensionsList({}); }}",
                            list_json
                        );
                        let _ = ui_webview.evaluate_script(&js);
                    }
                }
                UserEvent::TriggerExtensionShortcut { shortcut } => {
                    let needle = shortcut.trim().to_lowercase();
                    if !needle.is_empty() {
                        let list = extensions::list_installed_extensions();
                        for ext in list.into_iter().filter(|e| e.enabled) {
                            for cmd in ext.commands {
                                if cmd.shortcut.trim().eq_ignore_ascii_case(&needle) {
                                    if cmd.name == "_execute_action" {
                                        let _ = proxy.send_event(UserEvent::OpenExtensionPopup { ext_id: ext.id.clone() });
                                    } else if ext.id == "pmkpddhfbiojipiehnejbjkgdgdpkdpb"
                                        || ext.name.to_lowercase().contains("hyde")
                                    {
                                        let _ = proxy.send_event(UserEvent::SetHydeHidden { hidden: None });
                                    }
                                    break;
                                }
                            }
                        }
                    }
                }
                UserEvent::SetHydeHidden { hidden } => {
                    let next = hidden.unwrap_or(!hyde_hidden);
                    hyde_hidden = next;
                    let js = format!(
                        "if (window.__markSetHydeHidden) {{ window.__markSetHydeHidden({}); }}",
                        if next { "true" } else { "false" }
                    );
                    for wv in tab_webviews.values() {
                        let _ = wv.evaluate_script(&js);
                    }
                    if let Some(ref popup_wv) = ext_popup_webview {
                        let sync_js = format!(
                            "try {{ window.chrome?.storage?.local?.set({{ hidden: {} }}); }} catch {{}}",
                            if next { "true" } else { "false" }
                        );
                        let _ = popup_wv.evaluate_script(&sync_js);
                    }
                }
                UserEvent::HtmlFullscreenChanged { tab_id, is_fullscreen } => {
                    if is_fullscreen {
                        ext_popup_webview = None;
                        let (saved, fs_w, fs_h) = if let Some(prev) = saved_fullscreen_state {
                            let win_sz = window.inner_size();
                            (prev, win_sz.width as i32, win_sz.height as i32)
                        } else {
                            enter_borderless_fullscreen(&window)
                        };
                        saved_fullscreen_state = Some(saved);
                        html_fullscreen_tab = Some(tab_id.clone());
                        let _ = ui_webview.set_visible(false);
                        let fs_bounds = Rect {
                            position: wry::dpi::Position::Physical(wry::dpi::PhysicalPosition::new(0, 0)),
                            size: wry::dpi::Size::Physical(wry::dpi::PhysicalSize::new(
                                fs_w.max(300) as u32,
                                fs_h.max(200) as u32,
                            )),
                        };
                        if let Some(wv) = tab_webviews.get_mut(&tab_id) {
                            let _ = wv.set_bounds(fs_bounds);
                            let _ = wv.set_visible(true);
                            unsafe {
                                SetWindowPos(
                                    wv.hwnd().0 as _,
                                    HWND_TOP,
                                    0,
                                    0,
                                    fs_w.max(300),
                                    fs_h.max(200),
                                    SWP_SHOWWINDOW | SWP_NOOWNERZORDER,
                                );
                            }
                            let _ = wv.focus();
                        }
                    } else if html_fullscreen_tab.as_deref() == Some(tab_id.as_str()) {
                        html_fullscreen_tab = None;
                        exit_borderless_fullscreen(&window, saved_fullscreen_state.take());
                        let _ = ui_webview.set_visible(true);
                        let restore_bounds = visible_panes
                            .iter()
                            .find(|(pid, _)| pid == &tab_id)
                            .map(|(_, r)| *r)
                            .unwrap_or(content_bounds);
                        if let Some(wv) = tab_webviews.get_mut(&tab_id) {
                            let _ = wv.set_bounds(restore_bounds);
                        }
                        apply_zorder_and_rgn(
                            &ui_webview,
                            &tab_webviews,
                            &ext_popup_webview,
                            &visible_panes,
                            overlay_active,
                            &overlay_rects,
                            &window,
                        );
                    }
                }
                UserEvent::ExecExtensionScript { ext_id, files } => {
                    if let Some(meta) = extensions::list_installed_extensions().into_iter().find(|e| e.id == ext_id) {
                        if let Some(wv) = tab_webviews.get(&active_tab_id) {
                            for rel in files {
                                let clean_rel = rel.trim_start_matches('/').replace('/', "\\");
                                let p = Path::new(&meta.path).join(&clean_rel);
                                if let Ok(code) = std::fs::read_to_string(&p) {
                                    let _ = wv.evaluate_script(&code);
                                }
                            }
                        }
                    }
                }
                UserEvent::ToggleShields(enable) => {
                    let mut st = shields_state.borrow_mut();
                    st.is_enabled = enable;
                    if enable && st.blocking_level == "allow" {
                        st.blocking_level = "standard".to_string();
                    }
                    st.save_config();
                    apply_tracking_prevention(&ui_webview, &st);
                    let payload = shields_status_json(&st);
                    let js = format!("if (window.markAPI && window.markAPI.__onShieldsUpdate) {{ window.markAPI.__onShieldsUpdate({}); }}", payload);
                    let _ = ui_webview.evaluate_script(&js);
                }
                UserEvent::SetShieldsLevel(level) => {
                    let mut st = shields_state.borrow_mut();
                    st.set_blocking_level(&level);
                    apply_tracking_prevention(&ui_webview, &st);
                    let payload = shields_status_json(&st);
                    let js = format!("if (window.markAPI && window.markAPI.__onShieldsUpdate) {{ window.markAPI.__onShieldsUpdate({}); }}", payload);
                    let _ = ui_webview.evaluate_script(&js);
                }
                UserEvent::SetShieldsConfig {
                    is_enabled,
                    blocking_level,
                    is_youtube_shield_enabled,
                    block_third_party_cookies,
                    block_fingerprinting,
                    upgrade_https,
                    send_dnt,
                    send_gpc,
                } => {
                    let (dnt_flag, gpc_flag, fp_flag, yt_flag, payload) = {
                        let mut st = shields_state.borrow_mut();
                        if let Some(v) = is_enabled {
                            st.is_enabled = v;
                        }
                        if let Some(lvl) = blocking_level {
                            st.set_blocking_level(&lvl);
                        }
                        if let Some(v) = is_youtube_shield_enabled {
                            st.is_youtube_shield_enabled = v;
                        }
                        if let Some(v) = block_third_party_cookies {
                            st.block_third_party_cookies = v;
                        }
                        if let Some(v) = block_fingerprinting {
                            st.block_fingerprinting = v;
                        }
                        if let Some(v) = upgrade_https {
                            st.upgrade_https = v;
                        }
                        if let Some(v) = send_dnt {
                            st.send_dnt = v;
                        }
                        if let Some(v) = send_gpc {
                            st.send_gpc = v;
                        }
                        st.save_config();
                        apply_tracking_prevention(&ui_webview, &st);
                        (
                            st.send_dnt,
                            st.send_gpc,
                            st.is_enabled && st.block_fingerprinting,
                            st.is_enabled && st.is_youtube_shield_enabled,
                            shields_status_json(&st),
                        )
                    };
                    let priv_js = format!(
                        "window.__markPrivacy = {{ dnt: {}, gpc: {}, fingerprint: {}, ytShield: {} }};",
                        dnt_flag, gpc_flag, fp_flag, yt_flag
                    );
                    for wv in tab_webviews.values() {
                        let _ = wv.evaluate_script(&priv_js);
                    }
                    let js = format!("if (window.markAPI && window.markAPI.__onShieldsUpdate) {{ window.markAPI.__onShieldsUpdate({}); }}", payload);
                    let _ = ui_webview.evaluate_script(&js);
                }
                UserEvent::GetShieldsStatus => {
                    let st = shields_state.borrow();
                    let payload = shields_status_json(&st);
                    let js = format!("if (window.markAPI && window.markAPI.__onShieldsUpdate) {{ window.markAPI.__onShieldsUpdate({}); }}", payload);
                    let _ = ui_webview.evaluate_script(&js);
                }
                UserEvent::AddShieldExclusion(site) => {
                    let mut st = shields_state.borrow_mut();
                    if !st.excluded_sites.contains(&site) {
                        st.excluded_sites.push(site);
                        st.save_config();
                    }
                    let payload = shields_status_json(&st);
                    let js = format!("if (window.markAPI && window.markAPI.__onShieldsUpdate) {{ window.markAPI.__onShieldsUpdate({}); }}", payload);
                    let _ = ui_webview.evaluate_script(&js);
                }
                UserEvent::RemoveShieldExclusion(site) => {
                    let mut st = shields_state.borrow_mut();
                    st.excluded_sites.retain(|s| s != &site);
                    st.save_config();
                    let payload = shields_status_json(&st);
                    let js = format!("if (window.markAPI && window.markAPI.__onShieldsUpdate) {{ window.markAPI.__onShieldsUpdate({}); }}", payload);
                    let _ = ui_webview.evaluate_script(&js);
                }
                UserEvent::ClearBrowsingData {
                    time_range,
                    history,
                    cookies,
                    cache,
                    downloads,
                    keep_logins,
                } => {
                    if downloads {
                        download_history.clear();
                        if !is_incognito {
                            downloads::save_history(&download_history);
                        }
                    }
                    let mut kinds = COREWEBVIEW2_BROWSING_DATA_KINDS(0);
                    if history {
                        kinds |= COREWEBVIEW2_BROWSING_DATA_KINDS_BROWSING_HISTORY;
                    }
                    // When keep_logins is enabled, never wipe ALL cookies or DOM storage globally;
                    // instead selectively delete only non-login/tracking cookies below so active
                    // YouTube, Google, and other signed-in sessions remain logged in.
                    if cookies && !keep_logins {
                        kinds |= COREWEBVIEW2_BROWSING_DATA_KINDS_COOKIES
                            | COREWEBVIEW2_BROWSING_DATA_KINDS_ALL_DOM_STORAGE;
                    }
                    if cache {
                        kinds |= COREWEBVIEW2_BROWSING_DATA_KINDS_DISK_CACHE
                            | COREWEBVIEW2_BROWSING_DATA_KINDS_CACHE_STORAGE;
                    }
                    if downloads {
                        kinds |= COREWEBVIEW2_BROWSING_DATA_KINDS_DOWNLOAD_HISTORY;
                    }

                    let selective_cookies = cookies && keep_logins;
                    if kinds.0 == 0 && !selective_cookies {
                        let _ = proxy.send_event(UserEvent::ClearBrowsingDataDone(true));
                    } else {
                        let now_secs = std::time::SystemTime::now()
                            .duration_since(std::time::UNIX_EPOCH)
                            .map(|d| d.as_secs_f64())
                            .unwrap_or(0.0);
                        let window_secs = match time_range.as_str() {
                            "15m" => 15.0 * 60.0,
                            "1h" => 3600.0,
                            "24h" => 86400.0,
                            "7d" => 7.0 * 86400.0,
                            "4w" => 28.0 * 86400.0,
                            _ => now_secs,
                        };
                        let start_secs = if time_range == "all" {
                            0.0
                        } else {
                            (now_secs - window_secs).max(0.0)
                        };

                        let pending_ops = std::sync::Arc::new(std::sync::atomic::AtomicUsize::new(1));
                        let all_ok = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(true));

                        let finish_one = {
                            let proxy_fin = proxy.clone();
                            let pending_fin = pending_ops.clone();
                            let ok_fin = all_ok.clone();
                            move |step_ok: bool| {
                                if !step_ok {
                                    ok_fin.store(false, std::sync::atomic::Ordering::SeqCst);
                                }
                                if pending_fin.fetch_sub(1, std::sync::atomic::Ordering::SeqCst) == 1 {
                                    let _ = proxy_fin.send_event(UserEvent::ClearBrowsingDataDone(
                                        ok_fin.load(std::sync::atomic::Ordering::SeqCst),
                                    ));
                                }
                            }
                        };

                        unsafe {
                            if let Ok(wv13) = ui_webview.webview().cast::<ICoreWebView2_13>() {
                                if let Ok(profile) = wv13.Profile() {
                                    if kinds.0 != 0 {
                                        if let Ok(profile2) = profile.cast::<ICoreWebView2Profile2>() {
                                            pending_ops.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
                                            let finish_range = finish_one.clone();
                                            let handler = ClearBrowsingDataCompletedHandler::create(Box::new(move |err| {
                                                finish_range(err.is_ok());
                                                Ok(())
                                            }));
                                            if profile2.ClearBrowsingDataInTimeRange(kinds, start_secs, now_secs, &handler).is_err() {
                                                finish_one(false);
                                            }
                                        }
                                    }

                                    if selective_cookies {
                                        if let Ok(profile5) = profile.cast::<ICoreWebView2Profile5>() {
                                            if let Ok(cookie_mgr) = profile5.CookieManager() {
                                                let mut open_hosts: Vec<String> = Vec::new();
                                                for wv_tab in tab_webviews.values() {
                                                    let mut src_pw = PWSTR::null();
                                                    if wv_tab.webview().Source(&mut src_pw).is_ok() {
                                                        let u = take_pwstr(src_pw);
                                                        let h = site_prefs::extract_host(&u).to_ascii_lowercase();
                                                        if !h.is_empty() && !open_hosts.contains(&h) {
                                                            open_hosts.push(h);
                                                        }
                                                    }
                                                }
                                                pending_ops.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
                                                let finish_cookies = finish_one.clone();
                                                let cm_cb: ICoreWebView2CookieManager = cookie_mgr.clone();
                                                let handler = GetCookiesCompletedHandler::create(Box::new(move |err, list_opt: Option<ICoreWebView2CookieList>| {
                                                    if err.is_ok() {
                                                        if let Some(list) = list_opt {
                                                            let mut count: u32 = 0;
                                                            let _ = list.Count(&mut count);
                                                            for idx in 0..count {
                                                                if let Ok(cookie) = list.GetValueAtIndex(idx) {
                                                                    let mut dom_pw = PWSTR::null();
                                                                    let domain = if cookie.Domain(&mut dom_pw).is_ok() {
                                                                        take_pwstr(dom_pw)
                                                                    } else {
                                                                        String::new()
                                                                    };
                                                                    let mut name_pw = PWSTR::null();
                                                                    let name = if cookie.Name(&mut name_pw).is_ok() {
                                                                        take_pwstr(name_pw)
                                                                    } else {
                                                                        String::new()
                                                                    };
                                                                    let mut http_only_bool = windows::core::BOOL(0);
                                                                    let _ = cookie.IsHttpOnly(&mut http_only_bool);
                                                                    if !is_preserved_login_cookie(
                                                                        &domain,
                                                                        &name,
                                                                        http_only_bool.as_bool(),
                                                                        &open_hosts,
                                                                    ) {
                                                                        let _: windows::core::Result<()> = cm_cb.DeleteCookie(&cookie);
                                                                    }
                                                                }
                                                            }
                                                        }
                                                    }
                                                    finish_cookies(err.is_ok());
                                                    Ok(())
                                                }));
                                                if cookie_mgr.GetCookies(&HSTRING::new(), &handler).is_err() {
                                                    finish_one(false);
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        // Release initial sentinel so pending callbacks (or immediate sync failure) fire Done
                        finish_one(true);
                    }
                }
                UserEvent::ClearBrowsingDataDone(ok) => {
                    let js = format!(
                        "if (window.markAPI && window.markAPI.__onClearBrowsingDataDone) {{ window.markAPI.__onClearBrowsingDataDone({}); }}",
                        ok
                    );
                    let _ = ui_webview.evaluate_script(&js);
                }
                UserEvent::PrintPage { tab_id } => {
                    let target = tab_id.filter(|s| !s.is_empty()).unwrap_or_else(|| active_tab_id.clone());
                    if let Some(wv) = tab_webviews.get(&target) {
                        unsafe {
                            if let Ok(wv16) = wv.webview().cast::<ICoreWebView2_16>() {
                                let _ = wv16.ShowPrintUI(COREWEBVIEW2_PRINT_DIALOG_KIND_BROWSER);
                            }
                        }
                    } else {
                        let _ = ui_webview.evaluate_script("window.print();");
                    }
                }
                UserEvent::SavePageAsPdf { tab_id } => {
                    let target = tab_id.filter(|s| !s.is_empty()).unwrap_or_else(|| active_tab_id.clone());
                    if let Some(wv) = tab_webviews.get(&target) {
                        let cur_url = tab_urls.get(&target).cloned().unwrap_or_default();
                        let save_path = downloads::resolve_safe_download_path(
                            Path::new("page.pdf"),
                            &cur_url,
                            "",
                            "application/pdf",
                        );
                        let save_str = save_path.to_string_lossy().to_string();
                        let save_ret = save_str.clone();
                        let proxy_pdf = proxy.clone();
                        unsafe {
                            if let Ok(wv7) = wv.webview().cast::<ICoreWebView2_7>() {
                                let path_h = HSTRING::from(save_str.as_str());
                                let handler = PrintToPdfCompletedHandler::create(Box::new(move |err, is_ok| {
                                    let _ = proxy_pdf.send_event(UserEvent::SavePageAsPdfDone {
                                        path: save_ret.clone(),
                                        success: err.is_ok() && is_ok,
                                    });
                                    Ok(())
                                }));
                                let _ = wv7.PrintToPdf(&path_h, None, &handler);
                            }
                        }
                    }
                }
                UserEvent::SavePageAsPdfDone { path, success } => {
                    downloads::release_download_path(&path);
                    if success {
                        let p = Path::new(&path);
                        let file_name = p.file_name().and_then(|s| s.to_str()).unwrap_or("page.pdf").to_string();
                        let size = fs::metadata(p).map(|m| m.len() as i64).unwrap_or(0);
                        let rec = downloads::DownloadItemRecord {
                            id: format!("dl-pdf-{}", downloads::now_millis()),
                            file_name,
                            received_bytes: size,
                            total_bytes: size,
                            state: "completed".to_string(),
                            is_paused: false,
                            speed: 0.0,
                            save_path: path,
                            url: "mark://print-to-pdf".to_string(),
                            start_time: downloads::now_millis(),
                            completed_at: Some(downloads::now_millis()),
                            file_exists: true,
                            can_resume: false,
                        };
                        download_history.insert(0, rec.clone());
                        if !is_incognito {
                            downloads::save_history(&download_history);
                        }
                        if let Ok(json) = serde_json::to_string(&rec) {
                            let js = format!(
                                "if (window.markAPI && window.markAPI.__onDownloadComplete) {{ window.markAPI.__onDownloadComplete({}); }}",
                                json
                            );
                            let _ = ui_webview.evaluate_script(&js);
                        }
                    }
                }
                UserEvent::SetZoom { tab_id, zoom } => {
                    let target = tab_id.filter(|s| !s.is_empty()).unwrap_or_else(|| active_tab_id.clone());
                    let url = tab_urls.get(&target).cloned().unwrap_or_default();
                    let clamped = site_prefs_state.borrow_mut().set_zoom(&url, zoom);
                    if let Some(wv) = tab_webviews.get(&target) {
                        let _ = unsafe { wv.controller().SetZoomFactor(clamped) };
                    }
                    let escaped_id = escape_js(&target);
                    let js = format!(
                        "if (window.markAPI && window.markAPI.__onTabUpdate) {{ window.markAPI.__onTabUpdate('{}', {{ zoom: {} }}); }}",
                        escaped_id, clamped
                    );
                    let _ = ui_webview.evaluate_script(&js);
                }
                UserEvent::ZoomDelta { tab_id, delta } => {
                    let target = tab_id.filter(|s| !s.is_empty()).unwrap_or_else(|| active_tab_id.clone());
                    let cur = if let Some(wv) = tab_webviews.get(&target) {
                        let mut z = 1.0f64;
                        let _ = unsafe { wv.controller().ZoomFactor(&mut z) };
                        z
                    } else {
                        1.0
                    };
                    let url = tab_urls.get(&target).cloned().unwrap_or_default();
                    let next = site_prefs_state.borrow_mut().set_zoom(&url, cur + delta);
                    if let Some(wv) = tab_webviews.get(&target) {
                        let _ = unsafe { wv.controller().SetZoomFactor(next) };
                    }
                    let escaped_id = escape_js(&target);
                    let js = format!(
                        "if (window.markAPI && window.markAPI.__onTabUpdate) {{ window.markAPI.__onTabUpdate('{}', {{ zoom: {} }}); }}",
                        escaped_id, next
                    );
                    let _ = ui_webview.evaluate_script(&js);
                }
                UserEvent::ZoomFactorChanged { tab_id, zoom } => {
                    if let Some(url) = tab_urls.get(&tab_id) {
                        let clamped = site_prefs_state.borrow_mut().set_zoom(url, zoom);
                        let escaped_id = escape_js(&tab_id);
                        let js = format!(
                            "if (window.markAPI && window.markAPI.__onTabUpdate) {{ window.markAPI.__onTabUpdate('{}', {{ zoom: {} }}); }}",
                            escaped_id, clamped
                        );
                        let _ = ui_webview.evaluate_script(&js);
                    }
                }
                UserEvent::NavigationSecurityUpdate { tab_id, url, cert_valid } => {
                    tab_urls.insert(tab_id.clone(), url);
                    tab_cert_valid.insert(tab_id, cert_valid);
                }
                UserEvent::GetSiteInfo { url } => {
                    let cert_ok = tab_cert_valid.get(&active_tab_id).copied().unwrap_or(true);
                    let info = site_prefs_state.borrow().get_site_info(&url, cert_ok);
                    let js = format!(
                        "if (window.markAPI && window.markAPI.__onSiteInfo) {{ window.markAPI.__onSiteInfo({}); }}",
                        info
                    );
                    let _ = ui_webview.evaluate_script(&js);
                }
                UserEvent::SetSitePermission { url, kind, state } => {
                    site_prefs_state.borrow_mut().set_permission(&url, &kind, &state);
                }
                UserEvent::GetDefaultBrowserStatus => {
                    let is_def = platform::is_default_browser();
                    let payload = serde_json::json!({ "isDefault": is_def });
                    let js = format!(
                        "if (window.markAPI && window.markAPI.__onDefaultBrowserStatus) {{ window.markAPI.__onDefaultBrowserStatus({}); }}",
                        payload
                    );
                    let _ = ui_webview.evaluate_script(&js);
                }
                UserEvent::SetDefaultBrowser => {
                    if let Ok(exe) = std::env::current_exe() {
                        let _ = platform::open_default_apps_settings(&exe);
                    }
                }
                UserEvent::GetCrashRecovery => {
                    let payload = match &pending_crash_recovery {
                        Some(rec) => serde_json::json!(rec),
                        None => serde_json::Value::Null,
                    };
                    let js = format!(
                        "if (window.markAPI && window.markAPI.__onCrashRecovery) {{ window.markAPI.__onCrashRecovery({}); }}",
                        payload
                    );
                    let _ = ui_webview.evaluate_script(&js);
                }
                UserEvent::SaveSessionTabs { tabs, active_tab_id: act } => {
                    if !is_incognito && !is_app_mode {
                        platform::save_active_session(tabs, act);
                    }
                }
                UserEvent::DismissCrashRecovery => {
                    pending_crash_recovery = None;
                }
                UserEvent::InstallPageAsApp { url, title } => {
                    if let Ok(exe) = std::env::current_exe() {
                        let _ = platform::create_pwa_shortcut(&exe, &url, &title);
                        let safe_title = title.replace('"', "");
                        let clean_url = url.replace('"', "");
                        let a1 = format!("--app={}", clean_url);
                        let a2 = format!("--app-title={}", safe_title);
                        launch_standalone_with_args(&exe, &[&a1, &a2]);
                    }
                }
                UserEvent::ShieldsBlocked { total_blocked, url } => {
                    if !active_tab_id.is_empty() {
                        *tab_blocked_counts.entry(active_tab_id.clone()).or_insert(0) += 1;
                    }
                    let payload = serde_json::json!({
                        "totalBlocked": total_blocked,
                        "lastBlockedUrl": url
                    });
                    let js = format!("if (window.markAPI && window.markAPI.__onShieldsUpdate) {{ window.markAPI.__onShieldsUpdate({}); }}", payload);
                    let _ = ui_webview.evaluate_script(&js);
                }
                UserEvent::ReloadShieldsRules(rules) => {
                    shields_state.borrow_mut().reload_with_extra_rules(&rules);
                }
                UserEvent::CopyToClipboard(text) => {
                    use windows_sys::Win32::System::DataExchange::{
                        CloseClipboard, EmptyClipboard, OpenClipboard, SetClipboardData,
                    };
                    use windows_sys::Win32::System::Memory::{
                        GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE,
                    };
                    unsafe {
                        let utf16: Vec<u16> = text.encode_utf16().chain(std::iter::once(0)).collect();
                        let bytes_len = utf16.len() * 2;
                        let hmem = GlobalAlloc(GMEM_MOVEABLE, bytes_len);
                        if !hmem.is_null() {
                            let ptr = GlobalLock(hmem) as *mut u16;
                            if !ptr.is_null() {
                                std::ptr::copy_nonoverlapping(utf16.as_ptr(), ptr, utf16.len());
                                GlobalUnlock(hmem);
                                if OpenClipboard(0) != 0 {
                                    EmptyClipboard();
                                    // CF_UNICODETEXT = 13
                                    SetClipboardData(13, hmem as _);
                                    CloseClipboard();
                                }
                            }
                        }
                    }
                }
                UserEvent::ReadClipboardText { request_id } => {
                    use windows_sys::Win32::System::DataExchange::{
                        CloseClipboard, GetClipboardData, OpenClipboard,
                    };
                    use windows_sys::Win32::System::Memory::{GlobalLock, GlobalUnlock};
                    let mut text = String::new();
                    unsafe {
                        if OpenClipboard(0) != 0 {
                            // CF_UNICODETEXT = 13
                            let handle = GetClipboardData(13);
                            if handle != 0 {
                                let ptr = GlobalLock(handle as _) as *const u16;
                                if !ptr.is_null() {
                                    let mut len = 0usize;
                                    while *ptr.add(len) != 0 && len < 262_144 {
                                        len += 1;
                                    }
                                    let slice = std::slice::from_raw_parts(ptr, len);
                                    text = String::from_utf16_lossy(slice);
                                    let _ = GlobalUnlock(handle as _);
                                }
                            }
                            CloseClipboard();
                        }
                    }
                    let id_json = serde_json::to_string(&request_id).unwrap_or_else(|_| "\"\"".to_string());
                    let txt_json = serde_json::to_string(&text).unwrap_or_else(|_| "\"\"".to_string());
                    let js = format!(
                        "if (window.markAPI && window.markAPI.__onClipboardText) {{ window.markAPI.__onClipboardText({}, {}); }}",
                        id_json, txt_json
                    );
                    let _ = ui_webview.evaluate_script(&js);
                }
                UserEvent::FindInPage { text, forward, find_next } => {
                    if let Some(wv) = tab_webviews.get(&active_tab_id) {
                        let escaped = escape_js(&text);
                        let find_js = format!(
                            r#"(() => {{
                                try {{
                                    const q = '{}';
                                    const forward = {};
                                    const findNext = {};
                                    const clearMarks = () => {{
                                        document.querySelectorAll('mark[data-mark-find]').forEach(m => {{
                                            const p = m.parentNode;
                                            if (p) {{
                                                p.replaceChild(document.createTextNode(m.textContent || ''), m);
                                                p.normalize();
                                            }}
                                        }});
                                    }};
                                    if (!q.trim()) {{
                                        clearMarks();
                                        window.__markFindQuery = '';
                                        window.__markFindIdx = -1;
                                        return {{ active: 0, total: 0 }};
                                    }}
                                    if (!findNext || window.__markFindQuery !== q) {{
                                        clearMarks();
                                        window.__markFindQuery = q;
                                        const lq = q.toLowerCase();
                                        const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT, {{
                                            acceptNode: (n) => {{
                                                const p = n.parentElement;
                                                if (!p) return NodeFilter.FILTER_REJECT;
                                                const tag = p.tagName;
                                                if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'TEXTAREA') return NodeFilter.FILTER_REJECT;
                                                if (!n.nodeValue || !n.nodeValue.toLowerCase().includes(lq)) return NodeFilter.FILTER_SKIP;
                                                return NodeFilter.FILTER_ACCEPT;
                                            }}
                                        }});
                                        const nodes = [];
                                        let node;
                                        while ((node = walker.nextNode())) nodes.push(node);
                                        let count = 0;
                                        for (const tn of nodes) {{
                                            if (count > 1000) break;
                                            const txt = tn.nodeValue;
                                            const lower = txt.toLowerCase();
                                            let idx = 0;
                                            let pos = lower.indexOf(lq, idx);
                                            if (pos === -1) continue;
                                            const frag = document.createDocumentFragment();
                                            while (pos !== -1 && count <= 1000) {{
                                                if (pos > idx) frag.appendChild(document.createTextNode(txt.slice(idx, pos)));
                                                const mark = document.createElement('mark');
                                                mark.setAttribute('data-mark-find', '1');
                                                mark.style.backgroundColor = '#fef08a';
                                                mark.style.color = '#111827';
                                                mark.style.borderRadius = '2px';
                                                mark.textContent = txt.slice(pos, pos + q.length);
                                                frag.appendChild(mark);
                                                count++;
                                                idx = pos + q.length;
                                                pos = lower.indexOf(lq, idx);
                                            }}
                                            if (idx < txt.length) frag.appendChild(document.createTextNode(txt.slice(idx)));
                                            tn.parentNode.replaceChild(frag, tn);
                                        }}
                                        window.__markFindIdx = count > 0 ? 0 : -1;
                                    }} else {{
                                        const marks = document.querySelectorAll('mark[data-mark-find]');
                                        if (marks.length > 0) {{
                                            let i = typeof window.__markFindIdx === 'number' ? window.__markFindIdx : 0;
                                            i = forward ? (i + 1) % marks.length : (i - 1 + marks.length) % marks.length;
                                            window.__markFindIdx = i;
                                        }}
                                    }}
                                    const allMarks = document.querySelectorAll('mark[data-mark-find]');
                                    allMarks.forEach((m, idx) => {{
                                        if (idx === window.__markFindIdx) {{
                                            m.style.backgroundColor = '#f97316';
                                            m.style.color = '#ffffff';
                                            m.scrollIntoView({{ block: 'center', behavior: 'smooth' }});
                                        }} else {{
                                            m.style.backgroundColor = '#fef08a';
                                            m.style.color = '#111827';
                                        }}
                                    }});
                                    return {{
                                        active: allMarks.length > 0 ? (window.__markFindIdx + 1) : 0,
                                        total: allMarks.length
                                    }};
                                }} catch {{
                                    return {{ active: 0, total: 0 }};
                                }}
                            }})()"#,
                            escaped, forward, find_next
                        );
                        let proxy_find = proxy.clone();
                        let _ = wv.evaluate_script_with_callback(&find_js, move |res| {
                            if let Ok(val) = serde_json::from_str::<serde_json::Value>(&res) {
                                let active = val.get("active").and_then(|v| v.as_i64()).unwrap_or(0) as i32;
                                let total = val.get("total").and_then(|v| v.as_i64()).unwrap_or(0) as i32;
                                let _ = proxy_find.send_event(UserEvent::FoundInPage { active, total });
                            }
                        });
                    }
                }
                UserEvent::StopFindInPage => {
                    let clear_js = r#"
                        (() => {
                            try {
                                document.querySelectorAll('mark[data-mark-find]').forEach(m => {
                                    const p = m.parentNode;
                                    if (p) {
                                        p.replaceChild(document.createTextNode(m.textContent || ''), m);
                                        p.normalize();
                                    }
                                });
                                window.__markFindQuery = '';
                                window.__markFindIdx = -1;
                            } catch {}
                        })()
                    "#;
                    for wv in tab_webviews.values() {
                        let _ = wv.evaluate_script(clear_js);
                    }
                }
                UserEvent::FoundInPage { active, total } => {
                    let js = format!(
                        "if (window.markAPI && window.markAPI.__onFoundInPage) {{ window.markAPI.__onFoundInPage({{ activeMatchOrdinal: {}, numberOfMatches: {} }}); }}",
                        active, total
                    );
                    let _ = ui_webview.evaluate_script(&js);
                }
                UserEvent::QueryMedia => {
                    let query_targets: Vec<(String, &WebView)> = tab_webviews
                        .iter()
                        .filter(|(tid, _)| {
                            !suspended_tabs.contains(*tid)
                                && (audible_tabs.contains(*tid)
                                    || visible_panes.iter().any(|(pid, _)| pid == *tid)
                                    || *tid == &active_tab_id)
                        })
                        .map(|(tid, wv)| (tid.clone(), wv))
                        .collect();
                    if query_targets.is_empty() {
                        let _ = ui_webview.evaluate_script("if (window.markAPI && window.markAPI.__onMediaResult) { window.markAPI.__onMediaResult(null); }");
                    } else {
                        media_req_id = media_req_id.wrapping_add(1);
                        let req_id = media_req_id;
                        media_pending_remaining = query_targets.len();
                        media_best_result = None;
                        let media_js = r#"
                            (() => {
                                try {
                                    const isYt = window.location.hostname.includes('youtube.com');
                                    const ytMain = isYt ? document.querySelector('video.html5-main-video, .html5-video-player video') : null;
                                    const list = Array.from(document.querySelectorAll('video, audio'));
                                    if (!ytMain && list.length === 0) return null;
                                    const el = ytMain ||
                                        list.find(m => !m.paused && !m.ended && m.currentTime > 0) ||
                                        list.find(m => !m.paused) ||
                                        list.find(m => m.duration > 0) ||
                                        list[0];
                                    if (!el) return null;
                                    let title = (document.title || 'Playing Media').replace(/\s*-\s*YouTube$/i, '').trim();
                                    let artist = window.location.hostname.replace(/^www\./, '');
                                    let artwork = '';
                                    if (navigator.mediaSession && navigator.mediaSession.metadata) {
                                        const meta = navigator.mediaSession.metadata;
                                        if (meta.title) title = meta.title;
                                        if (meta.artist) artist = meta.artist;
                                        if (meta.artwork && meta.artwork.length > 0) {
                                            artwork = meta.artwork[meta.artwork.length - 1].src;
                                        }
                                    }
                                    if (isYt) {
                                        const ytTitle = document.querySelector('h1.ytd-watch-metadata yt-formatted-string, #title h1, .ytp-title-link')?.textContent?.trim();
                                        if (ytTitle) title = ytTitle;
                                        const ytChan = document.querySelector('#channel-name #text, ytd-channel-name a')?.textContent?.trim();
                                        if (ytChan) artist = ytChan;
                                        const vId = new URLSearchParams(window.location.search).get('v');
                                        if (vId && !artwork) artwork = 'https://img.youtube.com/vi/' + vId + '/hqdefault.jpg';
                                    }
                                    if (!artwork && el.poster) artwork = el.poster;
                                    return {
                                        hasMedia: true,
                                        isPlaying: !el.paused && !el.ended,
                                        title: title || 'Playing Media',
                                        artist: artist || '',
                                        artwork: artwork || '',
                                        currentTime: el.currentTime || 0,
                                        duration: el.duration && !isNaN(el.duration) && isFinite(el.duration) ? el.duration : 0,
                                        domain: window.location.hostname.replace(/^www\./, '')
                                    };
                                } catch { return null; }
                            })()
                        "#;
                        for (tid_m, wv) in query_targets {
                            let proxy_m = proxy.clone();
                            let tid_cb = tid_m.clone();
                            let _ = wv.evaluate_script_with_callback(media_js, move |res| {
                                let _ = proxy_m.send_event(UserEvent::QueryMediaTabResult {
                                    request_id: req_id,
                                    tab_id: tid_cb.clone(),
                                    json: res,
                                });
                            });
                        }
                    }
                }
                UserEvent::QueryMediaTabResult { request_id, tab_id, json } => {
                    if request_id == media_req_id {
                        if let Ok(mut val) = serde_json::from_str::<serde_json::Value>(&json) {
                            if val.get("hasMedia").and_then(|v| v.as_bool()).unwrap_or(false) {
                                if let Some(obj) = val.as_object_mut() {
                                    obj.insert("tabId".to_string(), serde_json::Value::String(tab_id.clone()));
                                }
                                let is_playing = val.get("isPlaying").and_then(|v| v.as_bool()).unwrap_or(false);
                                let current_best_playing = media_best_result
                                    .as_ref()
                                    .and_then(|b| b.get("isPlaying"))
                                    .and_then(|v| v.as_bool())
                                    .unwrap_or(false);
                                if media_best_result.is_none() || (is_playing && !current_best_playing) || (is_playing && tab_id == active_tab_id) {
                                    media_best_result = Some(val);
                                }
                            }
                        }
                        if media_pending_remaining > 0 {
                            media_pending_remaining -= 1;
                        }
                        if media_pending_remaining == 0 {
                            let best_str = media_best_result
                                .as_ref()
                                .and_then(|v| serde_json::to_string(v).ok())
                                .unwrap_or_else(|| "null".to_string());
                            let js = format!(
                                "if (window.markAPI && window.markAPI.__onMediaResult) {{ window.markAPI.__onMediaResult({}); }}",
                                best_str
                            );
                            let _ = ui_webview.evaluate_script(&js);
                        }
                    }
                }
                UserEvent::ExtractTabsText { request_id, tab_ids, script } => {
                    let targets: Vec<String> = tab_ids
                        .into_iter()
                        .filter(|tid| tab_webviews.contains_key(tid))
                        .collect();
                    if targets.is_empty() {
                        let req_json = serde_json::to_string(&request_id).unwrap_or_else(|_| "\"\"".to_string());
                        let js = format!(
                            "if (window.markAPI && window.markAPI.__onExtractTabsTextResult) {{ window.markAPI.__onExtractTabsTextResult({}, {{}}); }}",
                            req_json
                        );
                        let _ = ui_webview.evaluate_script(&js);
                    } else {
                        pending_extractions.insert(
                            request_id.clone(),
                            (targets.len(), serde_json::Map::new()),
                        );
                        for tid in targets {
                            if let Some(wv) = tab_webviews.get(&tid) {
                                if wake_tab_webview(&tid, wv, &mut suspended_tabs, &mut tab_hidden_since) {
                                    notify_tab_sleep(&ui_webview, &tid, false);
                                }
                                let proxy_ext = proxy.clone();
                                let req_cb = request_id.clone();
                                let tid_cb = tid.clone();
                                let _ = wv.evaluate_script_with_callback(&script, move |res| {
                                    let _ = proxy_ext.send_event(UserEvent::ExtractTabTextResult {
                                        request_id: req_cb.clone(),
                                        tab_id: tid_cb.clone(),
                                        json: res,
                                    });
                                });
                            }
                        }
                    }
                }
                UserEvent::ExtractTabTextResult { request_id, tab_id, json } => {
                    let done_map = if let Some((remaining, map)) = pending_extractions.get_mut(&request_id) {
                        // WebView2 returns JSON-encoded string from evaluate_script_with_callback
                        let parsed_val = serde_json::from_str::<serde_json::Value>(&json)
                            .ok()
                            .and_then(|v| {
                                if let Some(s) = v.as_str() {
                                    serde_json::from_str::<serde_json::Value>(s).ok()
                                } else {
                                    Some(v)
                                }
                            });
                        if let Some(val) = parsed_val {
                            map.insert(tab_id, val);
                        }
                        if *remaining > 0 {
                            *remaining -= 1;
                        }
                        if *remaining == 0 {
                            pending_extractions.remove(&request_id).map(|(_, m)| m)
                        } else {
                            None
                        }
                    } else {
                        None
                    };
                    if let Some(results_map) = done_map {
                        let req_json = serde_json::to_string(&request_id).unwrap_or_else(|_| "\"\"".to_string());
                        let res_json = serde_json::to_string(&results_map).unwrap_or_else(|_| "{}".to_string());
                        let js = format!(
                            "if (window.markAPI && window.markAPI.__onExtractTabsTextResult) {{ window.markAPI.__onExtractTabsTextResult({}, {}); }}",
                            req_json, res_json
                        );
                        let _ = ui_webview.evaluate_script(&js);
                    }
                }
                UserEvent::GetAskSavePath => {
                    let cur = ask_save_path.load(std::sync::atomic::Ordering::Relaxed);
                    let js = format!(
                        "if (window.markAPI && window.markAPI.__onAskSavePath) {{ window.markAPI.__onAskSavePath({}); }}",
                        cur
                    );
                    let _ = ui_webview.evaluate_script(&js);
                }
                UserEvent::SetAskSavePath(ask) => {
                    ask_save_path.store(ask, std::sync::atomic::Ordering::Relaxed);
                    downloads::save_ask_save_path(ask);
                }
                UserEvent::GetBrowserPrefs => {
                    if let Ok(json) = serde_json::to_string(&*browser_prefs_state.borrow()) {
                        let js = format!(
                            "if (window.markAPI && window.markAPI.__onBrowserPrefs) {{ window.markAPI.__onBrowserPrefs({}); }}",
                            json
                        );
                        let _ = ui_webview.evaluate_script(&js);
                    }
                }
                UserEvent::SetBrowserPrefs {
                    password_autosave,
                    general_autofill,
                    auto_dark_mode,
                    tab_sleeping_enabled,
                    update_repo,
                } => {
                    let mut dark_changed: Option<bool> = None;
                    {
                        let mut bp = browser_prefs_state.borrow_mut();
                        if let Some(v) = password_autosave { bp.password_autosave = v; }
                        if let Some(v) = general_autofill { bp.general_autofill = v; }
                        if let Some(v) = auto_dark_mode {
                            if bp.auto_dark_mode != v {
                                bp.auto_dark_mode = v;
                                dark_changed = Some(v);
                            }
                        }
                        if let Some(v) = tab_sleeping_enabled { bp.tab_sleeping_enabled = v; }
                        if let Some(v) = update_repo { bp.update_repo = v; }
                        bp.save();
                    }
                    let bp_snap = browser_prefs_state.borrow().clone();
                    apply_password_autosave(&ui_webview, is_incognito, &bp_snap);
                    for wv in tab_webviews.values() {
                        apply_password_autosave(wv, is_incognito, &bp_snap);
                    }
                    if let Some(enable_dark) = dark_changed {
                        let dark_js = auto_dark_mode_script(enable_dark);
                        for (tid, wv) in &tab_webviews {
                            if !suspended_tabs.contains(tid) {
                                let _ = wv.evaluate_script(&dark_js);
                            }
                        }
                    }
                    if !bp_snap.tab_sleeping_enabled {
                        let to_wake: Vec<String> = suspended_tabs.iter().cloned().collect();
                        for tid in to_wake {
                            if let Some(wv) = tab_webviews.get(&tid) {
                                if wake_tab_webview(&tid, wv, &mut suspended_tabs, &mut tab_hidden_since) {
                                    notify_tab_sleep(&ui_webview, &tid, false);
                                }
                                notify_tab_sleep(&ui_webview, &tid, false);
                            }
                        }
                    }
                }
                UserEvent::GetAllSitePrefs => {
                    let data = site_prefs_state.borrow().get_all_site_prefs_json();
                    let js = format!(
                        "if (window.markAPI && window.markAPI.__onAllSitePrefs) {{ window.markAPI.__onAllSitePrefs({}); }}",
                        data
                    );
                    let _ = ui_webview.evaluate_script(&js);
                }
                UserEvent::ResetSiteZoom { host } => {
                    site_prefs_state.borrow_mut().reset_host_zoom(&host);
                }
                UserEvent::ClearAllSitePermissions => {
                    site_prefs_state.borrow_mut().clear_all_permissions();
                }
                UserEvent::CheckForUpdates { repo } => {
                    let repo_to_check = if repo.trim().is_empty() {
                        browser_prefs_state.borrow().update_repo.clone()
                    } else {
                        repo.trim().to_string()
                    };
                    let proxy_u = proxy.clone();
                    std::thread::spawn(move || {
                        let res = check_github_release(&repo_to_check);
                        let _ = proxy_u.send_event(UserEvent::UpdateCheckFinished(res));
                    });
                }
                UserEvent::UpdateCheckFinished(val) => {
                    if let Ok(json) = serde_json::to_string(&val) {
                        let js = format!(
                            "if (window.markAPI && window.markAPI.__onUpdateCheckResult) {{ window.markAPI.__onUpdateCheckResult({}); }}",
                            json
                        );
                        let _ = ui_webview.evaluate_script(&js);
                    }
                }
                UserEvent::GetAiConfig => {
                    let cfg = ai::load_config();
                    if let Ok(json) = serde_json::to_string(&cfg) {
                        let js = format!(
                            "if (window.markAPI && window.markAPI.__onAiConfig) {{ window.markAPI.__onAiConfig({}); }}",
                            json
                        );
                        let _ = ui_webview.evaluate_script(&js);
                    }
                }
                UserEvent::SaveAiConfig { config } => {
                    match ai::save_config(config) {
                        Ok(cfg) => {
                            if let Ok(json) = serde_json::to_string(&cfg) {
                                let js = format!(
                                    "if (window.markAPI && window.markAPI.__onAiConfig) {{ window.markAPI.__onAiConfig({}); }}",
                                    json
                                );
                                let _ = ui_webview.evaluate_script(&js);
                            }
                        }
                        Err(e) => {
                            eprintln!("[Mark AI] {}", e);
                        }
                    }
                }
                UserEvent::AiChatRequest { request_id, payload } => {
                    let proxy_ai = proxy.clone();
                    std::thread::spawn(move || {
                        let result = ai::execute_chat(payload);
                        let _ = proxy_ai.send_event(UserEvent::AiChatFinished { request_id, result });
                    });
                }
                UserEvent::AiChatFinished { request_id, result } => {
                    let id_json = serde_json::to_string(&request_id).unwrap_or_else(|_| "\"\"".to_string());
                    let res_json = serde_json::to_string(&result).unwrap_or_else(|_| "{\"ok\":false,\"error\":\"Serialization error\"}".to_string());
                    let js = format!(
                        "if (window.markAPI && window.markAPI.__onAiChatResult) {{ window.markAPI.__onAiChatResult({}, {}); }}",
                        id_json, res_json
                    );
                    let _ = ui_webview.evaluate_script(&js);
                }
                UserEvent::ControlMedia { tab_id, script } => {
                    if let Some(wv) = tab_webviews.get(&tab_id) {
                        if wake_tab_webview(&tab_id, wv, &mut suspended_tabs, &mut tab_hidden_since) {
                            notify_tab_sleep(&ui_webview, &tab_id, false);
                        }
                        let _ = wv.evaluate_script(&script);
                    }
                }
                UserEvent::AudioPlayingChanged { tab_id, is_playing } => {
                    if is_playing {
                        audible_tabs.insert(tab_id);
                    } else {
                        audible_tabs.remove(&tab_id);
                    }
                    let any_aud = !audible_tabs.is_empty();
                    let js = format!(
                        "if (window.markAPI && window.markAPI.__onMediaAudioChanged) {{ window.markAPI.__onMediaAudioChanged({}); }}",
                        any_aud
                    );
                    let _ = ui_webview.evaluate_script(&js);
                }
                UserEvent::TabSuspended { tab_id, ok } => {
                    if ok && !visible_panes.iter().any(|(pid, _)| pid == &tab_id) {
                        suspended_tabs.insert(tab_id.clone());
                        notify_tab_sleep(&ui_webview, &tab_id, true);
                    }
                }
                UserEvent::SuspendIdleTabs => {
                    if !browser_prefs_state.borrow().tab_sleeping_enabled {
                        return;
                    }
                    let now = std::time::Instant::now();
                    let idle_threshold = std::time::Duration::from_secs(30);
                    let to_suspend: Vec<String> = tab_hidden_since
                        .iter()
                        .filter(|(tid, since)| {
                            now.duration_since(**since) >= idle_threshold
                                && !suspended_tabs.contains(*tid)
                                && !audible_tabs.contains(*tid)
                                && !visible_panes.iter().any(|(pid, _)| pid == *tid)
                                && !active_downloads
                                    .values()
                                    .any(|e| e.owner_tab_id.as_deref() == Some(tid.as_str()))
                        })
                        .map(|(tid, _)| tid.clone())
                        .collect();

                    for tid in to_suspend {
                        if let Some(wv) = tab_webviews.get(&tid) {
                            unsafe {
                                let core = wv.webview();
                                let mut is_aud = windows::core::BOOL(0);
                                if let Ok(wv8) = core.cast::<ICoreWebView2_8>() {
                                    let _ = wv8.IsDocumentPlayingAudio(&mut is_aud);
                                }
                                if is_aud.as_bool() {
                                    audible_tabs.insert(tid);
                                    continue;
                                }
                                if let Ok(wv3) = core.cast::<ICoreWebView2_3>() {
                                    let mut already = windows::core::BOOL(0);
                                    if wv3.IsSuspended(&mut already).is_ok() && already.as_bool() {
                                        suspended_tabs.insert(tid);
                                        continue;
                                    }
                                    let proxy_s = proxy.clone();
                                    let tid_s = tid.clone();
                                    let handler = TrySuspendCompletedHandler::create(Box::new(move |err, ok| {
                                        let _ = proxy_s.send_event(UserEvent::TabSuspended {
                                            tab_id: tid_s.clone(),
                                            ok: err.is_ok() && ok,
                                        });
                                        Ok(())
                                    }));
                                    let _ = wv3.TrySuspend(&handler);
                                }
                            }
                        }
                    }
                }
                UserEvent::TriggerPiP { tab_id } => {
                    let target_tid = tab_id
                        .filter(|s| !s.is_empty() && tab_webviews.contains_key(s))
                        .unwrap_or_else(|| active_tab_id.clone());
                    let pip_expr = r#"
                        (() => {
                            try {
                                if (document.pictureInPictureElement) {
                                    return document.exitPictureInPicture().then(() => true);
                                }
                                const isYt = window.location.hostname.includes('youtube.com');
                                const ytMain = isYt ? document.querySelector('video.html5-main-video, .html5-video-player video') : null;
                                const videos = Array.from(document.querySelectorAll('video'));
                                const v = ytMain ||
                                    videos.find(vid => !vid.paused && vid.readyState >= 2) ||
                                    videos.find(vid => vid.duration > 0) ||
                                    videos[0];
                                if (v) {
                                    v.disablePictureInPicture = false;
                                    return v.requestPictureInPicture().then(() => true).catch(() => false);
                                }
                                return false;
                            } catch { return false; }
                        })()
                    "#;
                    let params = serde_json::json!({
                        "expression": pip_expr,
                        "userGesture": true,
                        "awaitPromise": true
                    });
                    if let Some(wv) = tab_webviews.get(&target_tid) {
                        unsafe {
                            let core_wv = wv.webview();
                            let method = HSTRING::from("Runtime.evaluate");
                            let param_hs = HSTRING::from(params.to_string());
                            let handler = CallDevToolsProtocolMethodCompletedHandler::create(Box::new(|_, _| Ok(())));
                            let _ = core_wv.CallDevToolsProtocolMethod(&method, &param_hs, &handler);
                        }
                    }
                }
                UserEvent::GetDownloads => {
                    let mut active_list: Vec<downloads::DownloadItemRecord> = active_downloads
                        .values()
                        .map(|e| e.record.clone())
                        .collect();
                    active_list.sort_by(|a, b| b.start_time.cmp(&a.start_time).then_with(|| b.id.cmp(&a.id)));
                    let hist_list: Vec<downloads::DownloadItemRecord> = download_history
                        .iter()
                        .map(|r| {
                            let mut copy = r.clone();
                            copy.file_exists = !copy.save_path.is_empty() && Path::new(&copy.save_path).exists();
                            if copy.state == "interrupted" && copy.url.starts_with("http") {
                                if let Some((_, partial_len)) = downloads::find_partial_download_file(&copy.save_path) {
                                    copy.can_resume = true;
                                    copy.received_bytes = partial_len;
                                    copy.file_exists = false;
                                } else {
                                    copy.can_resume = false;
                                }
                            } else {
                                copy.can_resume = false;
                            }
                            copy
                        })
                        .collect();
                    let payload = serde_json::json!({
                        "active": active_list,
                        "history": hist_list,
                    });
                    let js = format!(
                        "if (window.markAPI && window.markAPI.__onDownloadsList) {{ window.markAPI.__onDownloadsList({}); }}",
                        payload
                    );
                    let _ = ui_webview.evaluate_script(&js);
                }
                UserEvent::SavePdfDownload { request_id, file_name, base64_data } => {
                    let ask = ask_save_path.load(std::sync::atomic::Ordering::Relaxed);
                    let res_json = match downloads::save_bytes_download(&file_name, &base64_data, ask) {
                        Ok(Some(rec)) => {
                            download_history.retain(|h| h.id != rec.id);
                            download_history.insert(0, rec.clone());
                            if download_history.len() > 200 {
                                download_history.truncate(200);
                            }
                            if !is_incognito {
                                downloads::save_history(&download_history);
                            }
                            if let Ok(json) = serde_json::to_string(&rec) {
                                let js_dl = format!(
                                    "if (window.markAPI && window.markAPI.__onDownloadComplete) {{ window.markAPI.__onDownloadComplete({}); }}",
                                    json
                                );
                                let _ = ui_webview.evaluate_script(&js_dl);
                            }
                            serde_json::json!({
                                "ok": true,
                                "fileName": rec.file_name,
                                "savePath": rec.save_path
                            })
                        }
                        Ok(None) => serde_json::json!({
                            "ok": false,
                            "cancelled": true
                        }),
                        Err(e) => serde_json::json!({
                            "ok": false,
                            "error": e
                        }),
                    };
                    let id_json = serde_json::to_string(&request_id).unwrap_or_else(|_| "\"\"".to_string());
                    let js = format!(
                        "if (window.markAPI && window.markAPI.__onPdfSaveResult) {{ window.markAPI.__onPdfSaveResult({}, {}); }}",
                        id_json, res_json
                    );
                    let _ = ui_webview.evaluate_script(&js);
                }
                UserEvent::SearchSelection { text } => {
                    let text_json = serde_json::to_string(&text).unwrap_or_else(|_| "\"\"".to_string());
                    let js = format!(
                        "if (window.markAPI && window.markAPI.__onSearchSelection) {{ window.markAPI.__onSearchSelection({}); }}",
                        text_json
                    );
                    let _ = ui_webview.evaluate_script(&js);
                }
                UserEvent::FetchRemotePdf { request_id, url } => {
                    let proxy_pdf = proxy.clone();
                    std::thread::spawn(move || {
                        let result = match downloads::fetch_remote_pdf_base64(&url) {
                            Ok((base64_data, file_name)) => serde_json::json!({
                                "ok": true,
                                "base64Data": base64_data,
                                "fileName": file_name
                            }),
                            Err(e) => serde_json::json!({
                                "ok": false,
                                "error": e
                            }),
                        };
                        let _ = proxy_pdf.send_event(UserEvent::FetchRemotePdfFinished { request_id, result });
                    });
                }
                UserEvent::FetchRemotePdfFinished { request_id, result } => {
                    let id_json = serde_json::to_string(&request_id).unwrap_or_else(|_| "\"\"".to_string());
                    let res_json = serde_json::to_string(&result).unwrap_or_else(|_| "{\"ok\":false,\"error\":\"Serialization error\"}".to_string());
                    let js = format!(
                        "if (window.markAPI && window.markAPI.__onPdfFetchResult) {{ window.markAPI.__onPdfFetchResult({}, {}); }}",
                        id_json, res_json
                    );
                    let _ = ui_webview.evaluate_script(&js);
                }
                UserEvent::StartDownload { url } => {
                    let clean_url = url.trim().to_string();
                    if clean_url.starts_with("http://") || clean_url.starts_with("https://") {
                        let override_path = if ask_save_path.load(std::sync::atomic::Ordering::Relaxed) {
                            let suggested = downloads::resolve_safe_download_path(
                                Path::new(""),
                                &clean_url,
                                "",
                                "",
                            );
                            let suggested_str = suggested.to_string_lossy().to_string();
                            match downloads::prompt_save_file_dialog(&suggested) {
                                Some(chosen) => {
                                    downloads::release_download_path(&suggested_str);
                                    downloads::reserve_download_path(&chosen);
                                    Some(chosen)
                                }
                                None => {
                                    downloads::release_download_path(&suggested_str);
                                    return;
                                }
                            }
                        } else {
                            None
                        };
                        direct_dl_seq = direct_dl_seq.wrapping_add(1);
                        let id = format!("dl-direct-{}-{}", std::process::id(), direct_dl_seq);
                        let cancel_flag = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
                        let pause_flag = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
                        let initial_path_str = override_path
                            .as_ref()
                            .map(|p| p.to_string_lossy().to_string())
                            .unwrap_or_default();
                        let placeholder = downloads::DownloadItemRecord {
                            id: id.clone(),
                            file_name: override_path
                                .as_ref()
                                .and_then(|p| p.file_name())
                                .and_then(|s| s.to_str())
                                .unwrap_or("Starting download...")
                                .to_string(),
                            received_bytes: 0,
                            total_bytes: 0,
                            state: "progressing".to_string(),
                            is_paused: false,
                            speed: 0.0,
                            save_path: initial_path_str,
                            url: clean_url.clone(),
                            start_time: downloads::now_millis(),
                            completed_at: None,
                            file_exists: false,
                            can_resume: false,
                        };
                        active_downloads.insert(
                            id.clone(),
                            ActiveDownloadEntry {
                                record: placeholder.clone(),
                                webview_op: None,
                                cancel_flag: Some(cancel_flag.clone()),
                                pause_flag: Some(pause_flag.clone()),
                                owner_tab_id: None,
                            },
                        );
                        if let Ok(json) = serde_json::to_string(&placeholder) {
                            let js = format!(
                                "if (window.markAPI && window.markAPI.__onDownloadProgress) {{ window.markAPI.__onDownloadProgress({}); }}",
                                json
                            );
                            let _ = ui_webview.evaluate_script(&js);
                        }
                        let proxy_prog = proxy.clone();
                        let proxy_done = proxy.clone();
                        downloads::start_direct_download(
                            id,
                            clean_url,
                            override_path,
                            0,
                            0,
                            cancel_flag,
                            pause_flag,
                            move |rec| {
                                let _ = proxy_prog.send_event(UserEvent::DirectDownloadProgress(rec));
                            },
                            move |rec| {
                                let _ = proxy_done.send_event(UserEvent::DirectDownloadComplete(rec));
                            },
                        );
                    }
                }
                UserEvent::ResumeHistoryDownload { id, force_restart } => {
                    let Some(idx) = download_history.iter().position(|h| h.id == id) else {
                        return;
                    };
                    let hist_item = download_history[idx].clone();
                    let clean_url = hist_item.url.trim().to_string();
                    if !(clean_url.starts_with("http://") || clean_url.starts_with("https://")) {
                        return;
                    }
                    download_history.remove(idx);
                    if !is_incognito {
                        downloads::save_history(&download_history);
                    }

                    let (override_path, resume_offset, known_total, initial_name) = if force_restart {
                        downloads::erase_partial_download_files(&hist_item.save_path);
                        (None, 0i64, hist_item.total_bytes, hist_item.file_name.clone())
                    } else if let Some((target_path, partial_len)) = downloads::prepare_resume_target(&hist_item.save_path) {
                        downloads::reserve_download_path(&target_path);
                        let fname = target_path
                            .file_name()
                            .and_then(|s| s.to_str())
                            .unwrap_or(&hist_item.file_name)
                            .to_string();
                        (Some(target_path), partial_len, hist_item.total_bytes, fname)
                    } else {
                        (None, 0i64, hist_item.total_bytes, hist_item.file_name.clone())
                    };

                    let cancel_flag = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
                    let pause_flag = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
                    let initial_path_str = override_path
                        .as_ref()
                        .map(|p| p.to_string_lossy().to_string())
                        .unwrap_or_default();
                    let placeholder = downloads::DownloadItemRecord {
                        id: hist_item.id.clone(),
                        file_name: initial_name,
                        received_bytes: resume_offset,
                        total_bytes: known_total,
                        state: "progressing".to_string(),
                        is_paused: false,
                        speed: 0.0,
                        save_path: initial_path_str,
                        url: clean_url.clone(),
                        start_time: downloads::now_millis(),
                        completed_at: None,
                        file_exists: false,
                        can_resume: false,
                    };
                    active_downloads.insert(
                        hist_item.id.clone(),
                        ActiveDownloadEntry {
                            record: placeholder.clone(),
                            webview_op: None,
                            cancel_flag: Some(cancel_flag.clone()),
                            pause_flag: Some(pause_flag.clone()),
                            owner_tab_id: None,
                        },
                    );
                    if let Ok(json) = serde_json::to_string(&placeholder) {
                        let js = format!(
                            "if (window.markAPI && window.markAPI.__onDownloadProgress) {{ window.markAPI.__onDownloadProgress({}); }}",
                            json
                        );
                        let _ = ui_webview.evaluate_script(&js);
                    }
                    let proxy_prog = proxy.clone();
                    let proxy_done = proxy.clone();
                    downloads::start_direct_download(
                        hist_item.id,
                        clean_url,
                        override_path,
                        resume_offset,
                        known_total,
                        cancel_flag,
                        pause_flag,
                        move |rec| {
                            let _ = proxy_prog.send_event(UserEvent::DirectDownloadProgress(rec));
                        },
                        move |rec| {
                            let _ = proxy_done.send_event(UserEvent::DirectDownloadComplete(rec));
                        },
                    );
                }
                UserEvent::PauseDownload { id } => {
                    if let Some(entry) = active_downloads.get_mut(&id) {
                        if let Some(ref op) = entry.webview_op {
                            unsafe {
                                let _ = op.Pause();
                            }
                        } else if let Some(ref pflag) = entry.pause_flag {
                            pflag.store(true, std::sync::atomic::Ordering::Relaxed);
                        }
                        entry.record.is_paused = true;
                        entry.record.state = "paused".to_string();
                        entry.record.speed = 0.0;
                        if let Ok(json) = serde_json::to_string(&entry.record) {
                            let js = format!(
                                "if (window.markAPI && window.markAPI.__onDownloadProgress) {{ window.markAPI.__onDownloadProgress({}); }}",
                                json
                            );
                            let _ = ui_webview.evaluate_script(&js);
                        }
                    }
                }
                UserEvent::ResumeDownload { id } => {
                    if let Some(entry) = active_downloads.get_mut(&id) {
                        if let Some(ref op) = entry.webview_op {
                            unsafe {
                                let _ = op.Resume();
                            }
                        } else if let Some(ref pflag) = entry.pause_flag {
                            pflag.store(false, std::sync::atomic::Ordering::Relaxed);
                        }
                        entry.record.is_paused = false;
                        entry.record.state = "progressing".to_string();
                        if let Ok(json) = serde_json::to_string(&entry.record) {
                            let js = format!(
                                "if (window.markAPI && window.markAPI.__onDownloadProgress) {{ window.markAPI.__onDownloadProgress({}); }}",
                                json
                            );
                            let _ = ui_webview.evaluate_script(&js);
                        }
                    }
                }
                UserEvent::CancelDownload { id } => {
                    if let Some(entry) = active_downloads.remove(&id) {
                        let mut rec = entry.record;
                        if let Some(op) = entry.webview_op {
                            unsafe {
                                let _ = op.Cancel();
                            }
                        }
                        if let Some(flag) = entry.cancel_flag {
                            flag.store(true, std::sync::atomic::Ordering::Relaxed);
                        }
                        if let Some(pflag) = entry.pause_flag {
                            pflag.store(false, std::sync::atomic::Ordering::Relaxed);
                        }
                        downloads::release_download_path(&rec.save_path);
                        downloads::erase_partial_download_files(&rec.save_path);
                        rec.state = "cancelled".to_string();
                        rec.is_paused = false;
                        rec.speed = 0.0;
                        rec.completed_at = Some(downloads::now_millis());
                        rec.file_exists = false;
                        download_history.retain(|h| h.id != rec.id);
                        download_history.insert(0, rec.clone());
                        if !is_incognito {
                            downloads::save_history(&download_history);
                        }
                        if let Ok(json) = serde_json::to_string(&rec) {
                            let js = format!(
                                "if (window.markAPI && window.markAPI.__onDownloadComplete) {{ window.markAPI.__onDownloadComplete({}); }}",
                                json
                            );
                            let _ = ui_webview.evaluate_script(&js);
                        }
                    }
                }
                UserEvent::OpenDownloadedFile { path } => {
                    let _ = downloads::open_downloaded_file(&path);
                }
                UserEvent::ShowDownloadedItemInFolder { path } => {
                    let _ = downloads::show_in_folder(&path);
                }
                UserEvent::OpenDownloadsFolder => {
                    let _ = downloads::open_downloads_folder();
                }
                UserEvent::ClearDownloadHistory => {
                    download_history.clear();
                    if !is_incognito {
                        downloads::save_history(&download_history);
                    }
                }
                UserEvent::RemoveDownloadHistoryItem { id } => {
                    download_history.retain(|h| h.id != id);
                    if !is_incognito {
                        downloads::save_history(&download_history);
                    }
                }
                UserEvent::WebViewDownloadStarted { tab_id, record } => {
                    let dl_id = record.id.clone();
                    let op_opt = webview_dl_ops.borrow_mut().remove(&dl_id);
                    active_downloads.insert(
                        dl_id,
                        ActiveDownloadEntry {
                            record: record.clone(),
                            webview_op: op_opt,
                            cancel_flag: None,
                            pause_flag: None,
                            owner_tab_id: if tab_id.is_empty() { None } else { Some(tab_id.clone()) },
                        },
                    );
                    if let Ok(json) = serde_json::to_string(&record) {
                        let js = format!(
                            "if (window.markAPI && window.markAPI.__onDownloadProgress) {{ window.markAPI.__onDownloadProgress({}); }}",
                            json
                        );
                        let _ = ui_webview.evaluate_script(&js);
                    }
                    let escaped_id = escape_js(&tab_id);
                    let js_tab = format!(
                        "if (window.markAPI && window.markAPI.__onTabUpdate) {{ window.markAPI.__onTabUpdate('{}', {{ isLoading: false }}); }} if (window.markAPI && window.markAPI.__onDownloadTabStarted) {{ window.markAPI.__onDownloadTabStarted('{}'); }}",
                        escaped_id, escaped_id
                    );
                    let _ = ui_webview.evaluate_script(&js_tab);
                }
                UserEvent::WebViewDownloadProgress { id, received_bytes, total_bytes, speed } => {
                    if let Some(entry) = active_downloads.get_mut(&id) {
                        let rec = &mut entry.record;
                        rec.received_bytes = received_bytes;
                        if total_bytes > 0 {
                            rec.total_bytes = total_bytes;
                        }
                        if !rec.is_paused {
                            rec.speed = speed;
                            rec.state = "progressing".to_string();
                        }
                        if let Ok(json) = serde_json::to_string(rec) {
                            let js = format!(
                                "if (window.markAPI && window.markAPI.__onDownloadProgress) {{ window.markAPI.__onDownloadProgress({}); }}",
                                json
                            );
                            let _ = ui_webview.evaluate_script(&js);
                        }
                    }
                }
                UserEvent::WebViewDownloadStateChanged { id } => {
                    let state_info = if let Some(entry) = active_downloads.get(&id) {
                        if let Some(ref op) = entry.webview_op {
                            unsafe {
                                let mut st = COREWEBVIEW2_DOWNLOAD_STATE::default();
                                let _ = op.State(&mut st);
                                let mut rec: i64 = 0;
                                let mut tot: i64 = 0;
                                let _ = op.BytesReceived(&mut rec);
                                let _ = op.TotalBytesToReceive(&mut tot);
                                let mut reason = COREWEBVIEW2_DOWNLOAD_INTERRUPT_REASON::default();
                                let _ = op.InterruptReason(&mut reason);
                                Some((st, rec, tot, reason))
                            }
                        } else {
                            None
                        }
                    } else {
                        None
                    };

                    if let Some((st, rec_bytes, tot_bytes, reason)) = state_info {
                        if st == COREWEBVIEW2_DOWNLOAD_STATE_IN_PROGRESS {
                            if let Some(entry) = active_downloads.get_mut(&id) {
                                let rec = &mut entry.record;
                                rec.state = "progressing".to_string();
                                rec.is_paused = false;
                                rec.received_bytes = rec_bytes;
                                if tot_bytes > 0 {
                                    rec.total_bytes = tot_bytes;
                                }
                                if let Ok(json) = serde_json::to_string(rec) {
                                    let js = format!(
                                        "if (window.markAPI && window.markAPI.__onDownloadProgress) {{ window.markAPI.__onDownloadProgress({}); }}",
                                        json
                                    );
                                    let _ = ui_webview.evaluate_script(&js);
                                }
                            }
                        } else if st == COREWEBVIEW2_DOWNLOAD_STATE_INTERRUPTED
                            && reason == COREWEBVIEW2_DOWNLOAD_INTERRUPT_REASON_USER_PAUSED
                        {
                            if let Some(entry) = active_downloads.get_mut(&id) {
                                let rec = &mut entry.record;
                                rec.state = "paused".to_string();
                                rec.is_paused = true;
                                rec.speed = 0.0;
                                rec.received_bytes = rec_bytes;
                                if let Ok(json) = serde_json::to_string(rec) {
                                    let js = format!(
                                        "if (window.markAPI && window.markAPI.__onDownloadProgress) {{ window.markAPI.__onDownloadProgress({}); }}",
                                        json
                                    );
                                    let _ = ui_webview.evaluate_script(&js);
                                }
                            }
                        } else if let Some(entry) = active_downloads.remove(&id) {
                            let mut rec = entry.record;
                            downloads::release_download_path(&rec.save_path);
                            let is_done = st == COREWEBVIEW2_DOWNLOAD_STATE_COMPLETED;
                            let is_cancel = st == COREWEBVIEW2_DOWNLOAD_STATE_INTERRUPTED
                                && reason == COREWEBVIEW2_DOWNLOAD_INTERRUPT_REASON_USER_CANCELED;
                            rec.received_bytes = rec_bytes;
                            if tot_bytes > 0 {
                                rec.total_bytes = tot_bytes;
                            } else if is_done {
                                rec.total_bytes = rec_bytes;
                            }
                            rec.is_paused = false;
                            rec.speed = 0.0;
                            rec.completed_at = Some(downloads::now_millis());
                            rec.state = if is_done {
                                "completed".to_string()
                            } else if is_cancel {
                                downloads::erase_partial_download_files(&rec.save_path);
                                "cancelled".to_string()
                            } else {
                                "interrupted".to_string()
                            };
                            rec.file_exists = is_done && !rec.save_path.is_empty() && Path::new(&rec.save_path).exists();
                            if !is_done && !is_cancel && rec.url.starts_with("http") {
                                if let Some((_, partial_len)) = downloads::find_partial_download_file(&rec.save_path) {
                                    rec.can_resume = true;
                                    rec.received_bytes = partial_len;
                                } else {
                                    rec.can_resume = false;
                                }
                            } else {
                                rec.can_resume = false;
                            }
                            download_history.retain(|h| h.id != rec.id);
                            download_history.insert(0, rec.clone());
                            if download_history.len() > 200 {
                                download_history.truncate(200);
                            }
                            if !is_incognito {
                                downloads::save_history(&download_history);
                            }
                            if let Ok(json) = serde_json::to_string(&rec) {
                                let js = format!(
                                    "if (window.markAPI && window.markAPI.__onDownloadComplete) {{ window.markAPI.__onDownloadComplete({}); }}",
                                    json
                                );
                                let _ = ui_webview.evaluate_script(&js);
                            }
                            // Clean up detached hidden download WebView once no active downloads remain for it
                            if let Some(owner_id) = entry.owner_tab_id.as_deref() {
                                let still_active = active_downloads
                                    .values()
                                    .any(|e| e.owner_tab_id.as_deref() == Some(owner_id));
                                if !still_active {
                                    detached_download_webviews.remove(owner_id);
                                }
                            }
                        }
                    }
                }
                UserEvent::DirectDownloadProgress(rec) => {
                    if let Some(entry) = active_downloads.get_mut(&rec.id) {
                        entry.record = rec.clone();
                        if let Ok(json) = serde_json::to_string(&rec) {
                            let js = format!(
                                "if (window.markAPI && window.markAPI.__onDownloadProgress) {{ window.markAPI.__onDownloadProgress({}); }}",
                                json
                            );
                            let _ = ui_webview.evaluate_script(&js);
                        }
                    }
                }
                UserEvent::DirectDownloadComplete(mut rec) => {
                    active_downloads.remove(&rec.id);
                    downloads::release_download_path(&rec.save_path);
                    if rec.state == "interrupted" && rec.url.starts_with("http") {
                        if let Some((_, partial_len)) = downloads::find_partial_download_file(&rec.save_path) {
                            rec.can_resume = true;
                            rec.received_bytes = partial_len;
                            rec.file_exists = false;
                        } else {
                            rec.can_resume = false;
                        }
                    } else {
                        rec.can_resume = false;
                    }
                    download_history.retain(|h| h.id != rec.id);
                    download_history.insert(0, rec.clone());
                    if download_history.len() > 200 {
                        download_history.truncate(200);
                    }
                    if !is_incognito {
                        downloads::save_history(&download_history);
                    }
                    if let Ok(json) = serde_json::to_string(&rec) {
                        let js = format!(
                            "if (window.markAPI && window.markAPI.__onDownloadComplete) {{ window.markAPI.__onDownloadComplete({}); }}",
                            json
                        );
                        let _ = ui_webview.evaluate_script(&js);
                    }
                }
                UserEvent::Log(msg) => {
                    println!("[Mark UI]: {}", msg);
                }
            },
            _ => (),
        }
    });
}
