use adblock::Engine;
use std::fs;
use std::io::Read;
use std::path::PathBuf;

const BUILTIN_RULES: &str = r#"
||doubleclick.net^
||googlesyndication.com^
||googleadservices.com^
||googletagservices.com^
||googletagmanager.com^
||google-analytics.com^
||analytics.google.com^
||adservice.google.com^
||pagead2.googlesyndication.com^
||tpc.googlesyndication.com^
||imasdk.googleapis.com^
||adnxs.com^
||adsrvr.org^
||advertising.com^
||amazon-adsystem.com^
||criteo.com^
||criteo.net^
||pubmatic.com^
||rubiconproject.com^
||openx.net^
||casalemedia.com^
||indexww.com^
||taboola.com^
||outbrain.com^
||mgid.com^
||revcontent.com^
||zergnet.com^
||scorecardresearch.com^
||quantserve.com^
||quantcast.com^
||moatads.com^
||doubleverify.com^
||iasds01.com^
||adsafeprotected.com^
||mathtag.com^
||mediamath.com^
||bidswitch.net^
||contextweb.com^
||turn.com^
||demdex.net^
||omtrdc.net^
||2o7.net^
||krxd.net^
||bluekai.com^
||exelator.com^
||rlcdn.com^
||liveramp.com^
||tapad.com^
||sharethrough.com^
||triplelift.com^
||spotxchange.com^
||teads.tv^
||smartadserver.com^
||yieldmo.com^
||sovrn.com^
||lijit.com^
||33across.com^
||undertone.com^
||gumgum.com^
||kargo.com^
||sonobi.com^
||connatix.com^
||jwpltx.com^
||hotjar.com^
||mouseflow.com^
||fullstory.com^
||logrocket.com^
||clarity.ms^
||mixpanel.com^
||segment.io^
||segment.com^
||amplitude.com^
||heapanalytics.com^
||kissmetrics.com^
||crazyegg.com^
||optimizely.com^
||visualwebsiteoptimizer.com^
||vwo.com^
||abtasty.com^
||kameleoon.com^
||sentry.io^
||browser.sentry-cdn.com^
||bugsnag.com^
||rollbar.com^
||newrelic.com^
||nr-data.net^
||datadoghq-browser-agent.com^
||connect.facebook.net/en_US/fbevents.js
||facebook.com/tr^
||pixel.facebook.com^
||analytics.twitter.com^
||ads-twitter.com^
||ads.linkedin.com^
||snap.licdn.com^
||analytics.tiktok.com^
||ct.pinterest.com^
||bat.bing.com^
||mc.yandex.ru^
||cookielaw.org^
||onetrust.com^
||cdn.cookielaw.org^
||cookiebot.com^
||trustarc.com^
||consensu.org^
||didomi.io^
||usercentrics.eu^
||popads.net^
||popcash.net^
||propellerads.com^
||exoclick.com^
||juicyads.com^
||adsterra.com^
||hilltopads.net^
||clickadu.com^
||trafficjunky.net^
||trafficfactory.biz^
||*.qpon^
||*.cfd^
||*.icu^
||*.cyou^
||*.sbs^
||*.buzz^
||douceurdev.store^
||*/cx/*
||youtube.com/api/stats/ads^
||youtube.com/pagead/*
||youtube.com/ptracking^
||youtube.com/get_midroll_info^
"#;

fn default_blocking_level() -> String {
    "standard".to_string()
}

fn default_true() -> bool {
    true
}

#[derive(serde::Serialize, serde::Deserialize, Default)]
struct ShieldsConfigFile {
    is_enabled: bool,
    #[serde(default = "default_blocking_level")]
    blocking_level: String,
    excluded_sites: Vec<String>,
    #[serde(default = "default_true")]
    is_youtube_shield_enabled: bool,
    #[serde(default = "default_true")]
    block_third_party_cookies: bool,
    #[serde(default = "default_true")]
    block_fingerprinting: bool,
    #[serde(default = "default_true")]
    upgrade_https: bool,
    #[serde(default = "default_true")]
    send_dnt: bool,
    #[serde(default = "default_true")]
    send_gpc: bool,
}

pub fn get_config_path() -> PathBuf {
    let local_app_data = std::env::var("LOCALAPPDATA").unwrap_or_else(|_| ".".to_string());
    let dir = PathBuf::from(local_app_data).join("MarkBrowser").join("Shields");
    let _ = fs::create_dir_all(&dir);
    dir.join("config.json")
}

pub struct ShieldsState {
    pub is_enabled: bool,
    pub blocking_level: String,
    pub is_youtube_shield_enabled: bool,
    pub block_third_party_cookies: bool,
    pub block_fingerprinting: bool,
    pub upgrade_https: bool,
    pub send_dnt: bool,
    pub send_gpc: bool,
    pub total_blocked: u64,
    pub excluded_sites: Vec<String>,
    pub engine: Engine,
}

impl ShieldsState {
    pub fn new() -> Self {
        let mut rules = BUILTIN_RULES.to_string();
        let cache_path = get_cache_path();
        if let Ok(cached) = fs::read_to_string(&cache_path) {
            if !cached.is_empty() {
                rules.push('\n');
                rules.push_str(&cached);
                println!("[Mark Shields] Loaded cached filter lists ({} bytes).", cached.len());
            }
        }
        let engine = Engine::new_with_list_text(&rules);

        let mut is_enabled = true;
        let mut blocking_level = default_blocking_level();
        let mut excluded_sites = Vec::new();
        let mut is_youtube_shield_enabled = true;
        let mut block_third_party_cookies = true;
        let mut block_fingerprinting = true;
        let mut upgrade_https = true;
        let mut send_dnt = true;
        let mut send_gpc = true;

        if let Ok(cfg_str) = fs::read_to_string(get_config_path()) {
            if let Ok(cfg) = serde_json::from_str::<ShieldsConfigFile>(&cfg_str) {
                is_enabled = cfg.is_enabled;
                if matches!(cfg.blocking_level.as_str(), "aggressive" | "standard" | "allow") {
                    blocking_level = cfg.blocking_level;
                }
                excluded_sites = cfg.excluded_sites;
                is_youtube_shield_enabled = cfg.is_youtube_shield_enabled;
                block_third_party_cookies = cfg.block_third_party_cookies;
                block_fingerprinting = cfg.block_fingerprinting;
                upgrade_https = cfg.upgrade_https;
                send_dnt = cfg.send_dnt;
                send_gpc = cfg.send_gpc;
            }
        }

        Self {
            is_enabled,
            blocking_level,
            is_youtube_shield_enabled,
            block_third_party_cookies,
            block_fingerprinting,
            upgrade_https,
            send_dnt,
            send_gpc,
            total_blocked: 0,
            excluded_sites,
            engine,
        }
    }

    pub fn save_config(&self) {
        let cfg = ShieldsConfigFile {
            is_enabled: self.is_enabled,
            blocking_level: self.blocking_level.clone(),
            excluded_sites: self.excluded_sites.clone(),
            is_youtube_shield_enabled: self.is_youtube_shield_enabled,
            block_third_party_cookies: self.block_third_party_cookies,
            block_fingerprinting: self.block_fingerprinting,
            upgrade_https: self.upgrade_https,
            send_dnt: self.send_dnt,
            send_gpc: self.send_gpc,
        };
        if let Ok(json) = serde_json::to_string_pretty(&cfg) {
            let _ = fs::write(get_config_path(), json);
        }
    }

    pub fn set_blocking_level(&mut self, level: &str) {
        let normalized = match level.trim().to_lowercase().as_str() {
            "aggressive" => "aggressive",
            "allow" => "allow",
            _ => "standard",
        };
        self.blocking_level = normalized.to_string();
        if normalized != "allow" {
            self.is_enabled = true;
        }
        self.save_config();
    }

    pub fn is_site_excluded(&self, url: &str) -> bool {
        let lower = url.to_lowercase();
        self.excluded_sites.iter().any(|s| lower.contains(&s.to_lowercase()))
    }

    pub fn should_block(&self, url: &str, source_url: &str, resource_type: &str) -> bool {
        if !self.is_enabled || self.blocking_level == "allow" {
            return false;
        }
        if !source_url.is_empty() && !self.excluded_sites.is_empty() && self.is_site_excluded(source_url) {
            return false;
        }
        // Heuristic guard for rotating popunder/ad-redirect URLs on streaming sites
        if resource_type == "document" || self.blocking_level == "aggressive" {
            let lower = url.to_lowercase();
            if lower.contains("?md=")
                || lower.contains("&pr=")
                || lower.contains("/cx/")
                || lower.contains("douceurdev.")
                || lower.contains("oofierkouroi.")
                || lower.contains("gallaupcoil.")
                || lower.contains("enagemimble.")
                || lower.contains("popads.")
                || lower.contains("popcash.")
                || lower.contains("adsterra.")
                || lower.contains("exoclick.")
            {
                return true;
            }
        }
        if let Ok(req) = adblock::request::Request::new(url, source_url, resource_type, "GET") {
            let res = self.engine.check_network_request(&req);
            if self.blocking_level == "aggressive" {
                return res.filter.is_some();
            }
            return res.filter.is_some() && res.exception.is_none();
        }
        false
    }

    pub fn reload_with_extra_rules(&mut self, extra_rules: &str) {
        let mut full_rules = BUILTIN_RULES.to_string();
        full_rules.push('\n');
        full_rules.push_str(extra_rules);
        self.engine = Engine::new_with_list_text(&full_rules);
        println!("[Mark Shields] Updated EasyList + EasyPrivacy engine ({} bytes).", extra_rules.len());
    }
}

pub fn get_cache_path() -> PathBuf {
    let local_app_data = std::env::var("LOCALAPPDATA").unwrap_or_else(|_| ".".to_string());
    let dir = PathBuf::from(local_app_data).join("MarkBrowser").join("Shields");
    let _ = fs::create_dir_all(&dir);
    dir.join("filter_lists.txt")
}

pub fn fetch_filter_lists_background<F: FnOnce(String) + Send + 'static>(on_done: F) {
    std::thread::spawn(move || {
        let cache_path = get_cache_path();
        let needs_refresh = match fs::metadata(&cache_path).and_then(|m| m.modified()) {
            Ok(modified) => modified.elapsed().map(|d| d.as_secs() > 86400).unwrap_or(true),
            Err(_) => true,
        };
        if !needs_refresh {
            return;
        }

        let urls = [
            "https://easylist.to/easylist/easylist.txt",
            "https://easylist.to/easylist/easyprivacy.txt",
        ];

        let mut combined = String::new();
        for url in urls {
            if let Ok(resp) = ureq::get(url)
                .set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0")
                .call()
            {
                let mut text = String::new();
                if resp.into_reader().read_to_string(&mut text).is_ok() && !text.is_empty() {
                    combined.push_str(&text);
                    combined.push('\n');
                }
            }
        }

        if !combined.is_empty() {
            let _ = fs::write(&cache_path, &combined);
            on_done(combined);
        }
    });
}
