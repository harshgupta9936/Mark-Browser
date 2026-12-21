use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::time::{Duration, Instant};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiConfig {
    #[serde(default = "default_provider")]
    pub provider: String,
    #[serde(default)]
    pub api_keys: HashMap<String, String>,
    #[serde(default)]
    pub models: HashMap<String, String>,
    #[serde(default)]
    pub base_urls: HashMap<String, String>,
    #[serde(default = "default_max_chars")]
    pub max_chars_per_tab: usize,
    #[serde(default = "default_temperature")]
    pub temperature: f64,
    #[serde(default)]
    pub system_prompt: String,
}

fn default_provider() -> String {
    "demo".to_string()
}

fn default_max_chars() -> usize {
    4000
}

fn default_temperature() -> f64 {
    0.3
}

impl Default for AiConfig {
    fn default() -> Self {
        Self {
            provider: default_provider(),
            api_keys: HashMap::new(),
            models: HashMap::new(),
            base_urls: HashMap::new(),
            max_chars_per_tab: default_max_chars(),
            temperature: default_temperature(),
            system_prompt: String::new(),
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatTurn {
    pub role: String,
    pub content: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiChatRequest {
    pub provider: String,
    #[serde(default)]
    pub kind: String,
    #[serde(default)]
    pub api_key: String,
    #[serde(default)]
    pub base_url: String,
    #[serde(default)]
    pub model: String,
    #[serde(default)]
    pub system_prompt: String,
    #[serde(default)]
    pub messages: Vec<ChatTurn>,
    #[serde(default = "default_temperature")]
    pub temperature: f64,
    #[serde(default = "default_max_tokens")]
    pub max_tokens: u32,
}

fn default_max_tokens() -> u32 {
    1400
}

fn get_config_path() -> PathBuf {
    let local_app_data = std::env::var("LOCALAPPDATA").unwrap_or_else(|_| ".".to_string());
    let dir = PathBuf::from(local_app_data).join("MarkBrowser");
    let _ = fs::create_dir_all(&dir);
    dir.join("ai_config.json")
}

pub fn load_config() -> AiConfig {
    let path = get_config_path();
    if let Ok(raw) = fs::read_to_string(&path) {
        if let Ok(cfg) = serde_json::from_str::<AiConfig>(&raw) {
            return sanitize_config(cfg);
        }
    }
    AiConfig::default()
}

pub fn save_config(val: Value) -> Result<AiConfig, String> {
    let cfg: AiConfig =
        serde_json::from_value(val).map_err(|e| format!("Invalid AI config payload: {}", e))?;
    let sanitized = sanitize_config(cfg);
    let path = get_config_path();
    let text = serde_json::to_string_pretty(&sanitized)
        .map_err(|e| format!("Failed to serialize AI config: {}", e))?;
    fs::write(&path, text).map_err(|e| format!("Failed to save AI config: {}", e))?;
    Ok(sanitized)
}

fn sanitize_config(mut cfg: AiConfig) -> AiConfig {
    if cfg.provider.trim().is_empty() {
        cfg.provider = default_provider();
    }
    cfg.max_chars_per_tab = cfg.max_chars_per_tab.clamp(500, 32000);
    if !cfg.temperature.is_finite() {
        cfg.temperature = default_temperature();
    }
    cfg.temperature = cfg.temperature.clamp(0.0, 2.0);
    cfg
}

fn extract_error_detail(body: &str, api_key: &str) -> String {
    let trimmed = body.trim();
    let raw = if let Ok(v) = serde_json::from_str::<Value>(trimmed) {
        v.pointer("/error/message")
            .and_then(|x| x.as_str())
            .or_else(|| v.get("message").and_then(|x| x.as_str()))
            .or_else(|| v.get("error").and_then(|x| x.as_str()))
            .or_else(|| v.get("detail").and_then(|x| x.as_str()))
            .map(|s| s.to_string())
            .unwrap_or_else(|| trimmed.chars().take(280).collect())
    } else {
        trimmed.chars().take(280).collect()
    };

    if !api_key.is_empty() && api_key.len() >= 6 {
        raw.replace(api_key, "[REDACTED]")
    } else {
        raw
    }
}

fn send_json_post(
    agent: &ureq::Agent,
    url: &str,
    headers: &[(&str, &str)],
    body: &Value,
    api_key: &str,
) -> Result<Value, String> {
    let payload =
        serde_json::to_string(body).map_err(|e| format!("Failed to encode request JSON: {}", e))?;
    let mut req = agent.post(url).set("Content-Type", "application/json");
    for (k, v) in headers {
        req = req.set(k, v);
    }

    match req.send_string(&payload) {
        Ok(resp) => {
            let text = resp
                .into_string()
                .map_err(|e| format!("Failed to read response body: {}", e))?;
            serde_json::from_str::<Value>(&text)
                .map_err(|e| format!("Provider returned invalid JSON: {}", e))
        }
        Err(ureq::Error::Status(code, resp)) => {
            let text = resp.into_string().unwrap_or_default();
            let detail = extract_error_detail(&text, api_key);
            if detail.is_empty() {
                Err(format!("HTTP {}", code))
            } else {
                Err(format!("HTTP {}: {}", code, detail))
            }
        }
        Err(ureq::Error::Transport(t)) => {
            let msg = t.to_string();
            let safe = if !api_key.is_empty() && api_key.len() >= 6 {
                msg.replace(api_key, "[REDACTED]")
            } else {
                msg
            };
            Err(format!("Connection error: {}", safe))
        }
    }
}

fn default_base_url(provider: &str) -> &'static str {
    match provider {
        "openai" => "https://api.openai.com/v1",
        "grok" => "https://api.x.ai/v1",
        "deepseek" => "https://api.deepseek.com",
        "groq" => "https://api.groq.com/openai/v1",
        "mistral" => "https://api.mistral.ai/v1",
        "perplexity" => "https://api.perplexity.ai",
        "openrouter" => "https://openrouter.ai/api/v1",
        "together" => "https://api.together.xyz/v1",
        "cohere" => "https://api.cohere.ai/compatibility/v1",
        "ollama" => "http://localhost:11434",
        "lmstudio" => "http://localhost:1234/v1",
        "gemini" => "https://generativelanguage.googleapis.com/v1beta",
        "claude" => "https://api.anthropic.com/v1",
        _ => "",
    }
}

fn default_model(provider: &str) -> &'static str {
    match provider {
        "gemini" => "gemini-2.5-flash",
        "openai" => "gpt-4o-mini",
        "claude" => "claude-sonnet-4-20250514",
        "grok" => "grok-3-mini",
        "deepseek" => "deepseek-chat",
        "groq" => "llama-3.3-70b-versatile",
        "mistral" => "mistral-small-latest",
        "perplexity" => "sonar",
        "openrouter" => "openai/gpt-4o-mini",
        "together" => "meta-llama/Llama-3.3-70B-Instruct-Turbo",
        "cohere" => "command-a-03-2025",
        "ollama" => "llama3.2",
        "lmstudio" => "local-model",
        _ => "",
    }
}

fn infer_kind(provider: &str, explicit: &str) -> String {
    if !explicit.trim().is_empty() {
        return explicit.trim().to_string();
    }
    match provider {
        "gemini" => "gemini".to_string(),
        "claude" => "claude".to_string(),
        "ollama" => "ollama".to_string(),
        _ => "openai-compat".to_string(),
    }
}

pub fn execute_chat(payload: Value) -> Value {
    let started = Instant::now();
    let req: AiChatRequest = match serde_json::from_value(payload) {
        Ok(r) => r,
        Err(e) => {
            return json!({
                "ok": false,
                "error": format!("Invalid AI request: {}", e)
            });
        }
    };

    let provider = req.provider.trim().to_ascii_lowercase();
    let kind = infer_kind(&provider, &req.kind);
    let model = if req.model.trim().is_empty() {
        default_model(&provider).to_string()
    } else {
        req.model.trim().to_string()
    };
    let base_url = if req.base_url.trim().is_empty() {
        default_base_url(&provider).to_string()
    } else {
        req.base_url.trim().trim_end_matches('/').to_string()
    };
    let api_key = req.api_key.trim().to_string();
    let temp = if req.temperature.is_finite() {
        req.temperature.clamp(0.0, 2.0)
    } else {
        0.3
    };
    let max_tokens = req.max_tokens.clamp(64, 8192);

    if model.is_empty() {
        return json!({
            "ok": false,
            "provider": provider,
            "error": "No model specified. Please enter a model name in Settings → AI & Talk with Tabs."
        });
    }

    let agent = ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_secs(15))
        .timeout_read(Duration::from_secs(90))
        .timeout_write(Duration::from_secs(30))
        .build();

    let result = match kind.as_str() {
        "gemini" => call_gemini(&agent, &base_url, &model, &api_key, &req.system_prompt, &req.messages, temp, max_tokens),
        "claude" => call_claude(&agent, &base_url, &model, &api_key, &req.system_prompt, &req.messages, temp, max_tokens),
        "ollama" => call_ollama(&agent, &base_url, &model, &api_key, &req.system_prompt, &req.messages, temp),
        _ => call_openai_compat(&agent, &provider, &base_url, &model, &api_key, &req.system_prompt, &req.messages, temp, max_tokens),
    };

    let latency_ms = started.elapsed().as_millis() as u64;
    match result {
        Ok(content) => json!({
            "ok": true,
            "content": content,
            "provider": provider,
            "model": model,
            "latencyMs": latency_ms
        }),
        Err(err) => json!({
            "ok": false,
            "provider": provider,
            "model": model,
            "latencyMs": latency_ms,
            "error": err
        }),
    }
}

fn call_gemini(
    agent: &ureq::Agent,
    base_url: &str,
    model: &str,
    api_key: &str,
    system_prompt: &str,
    messages: &[ChatTurn],
    temperature: f64,
    max_tokens: u32,
) -> Result<String, String> {
    if api_key.is_empty() {
        return Err("Missing Gemini API key.".to_string());
    }
    let clean_base = base_url.trim_end_matches('/');
    let url = format!("{}/models/{}:generateContent", clean_base, model);

    let contents: Vec<Value> = messages
        .iter()
        .map(|m| {
            let role = if m.role == "assistant" { "model" } else { "user" };
            json!({
                "role": role,
                "parts": [{ "text": m.content }]
            })
        })
        .collect();

    let mut body = json!({
        "contents": contents,
        "generationConfig": {
            "temperature": temperature,
            "maxOutputTokens": max_tokens
        }
    });
    if !system_prompt.trim().is_empty() {
        body["system_instruction"] = json!({
            "parts": [{ "text": system_prompt }]
        });
    }

    let data = send_json_post(agent, &url, &[("x-goog-api-key", api_key)], &body, api_key)?;
    let text = data
        .pointer("/candidates/0/content/parts")
        .and_then(|p| p.as_array())
        .map(|parts| {
            parts
                .iter()
                .filter_map(|p| p.get("text").and_then(|t| t.as_str()))
                .collect::<Vec<_>>()
                .join("")
        })
        .unwrap_or_default();

    if text.is_empty() {
        Err("Gemini returned an empty response.".to_string())
    } else {
        Ok(text)
    }
}

fn call_claude(
    agent: &ureq::Agent,
    base_url: &str,
    model: &str,
    api_key: &str,
    system_prompt: &str,
    messages: &[ChatTurn],
    temperature: f64,
    max_tokens: u32,
) -> Result<String, String> {
    if api_key.is_empty() {
        return Err("Missing Anthropic (Claude) API key.".to_string());
    }
    let clean_base = base_url.trim_end_matches('/');
    let url = if clean_base.ends_with("/messages") {
        clean_base.to_string()
    } else {
        format!("{}/messages", clean_base)
    };

    let msgs: Vec<Value> = messages
        .iter()
        .map(|m| {
            let role = if m.role == "assistant" {
                "assistant"
            } else {
                "user"
            };
            json!({ "role": role, "content": m.content })
        })
        .collect();

    let mut body = json!({
        "model": model,
        "max_tokens": max_tokens,
        "temperature": temperature.clamp(0.0, 1.0),
        "messages": msgs
    });
    if !system_prompt.trim().is_empty() {
        body["system"] = json!(system_prompt);
    }

    let headers = [
        ("x-api-key", api_key),
        ("anthropic-version", "2023-06-01"),
    ];
    let data = send_json_post(agent, &url, &headers, &body, api_key)?;
    let text = data
        .get("content")
        .and_then(|c| c.as_array())
        .map(|blocks| {
            blocks
                .iter()
                .filter_map(|b| {
                    if b.get("type").and_then(|t| t.as_str()) == Some("text") {
                        b.get("text").and_then(|t| t.as_str())
                    } else {
                        None
                    }
                })
                .collect::<Vec<_>>()
                .join("")
        })
        .unwrap_or_default();

    if text.is_empty() {
        Err("Claude returned an empty response.".to_string())
    } else {
        Ok(text)
    }
}

fn call_ollama(
    agent: &ureq::Agent,
    base_url: &str,
    model: &str,
    api_key: &str,
    system_prompt: &str,
    messages: &[ChatTurn],
    temperature: f64,
) -> Result<String, String> {
    let clean_base = base_url.trim_end_matches('/');
    let url = format!("{}/api/chat", clean_base);

    let mut msgs: Vec<Value> = Vec::new();
    if !system_prompt.trim().is_empty() {
        msgs.push(json!({ "role": "system", "content": system_prompt }));
    }
    for m in messages {
        let role = if m.role == "assistant" {
            "assistant"
        } else {
            "user"
        };
        msgs.push(json!({ "role": role, "content": m.content }));
    }

    let body = json!({
        "model": model,
        "messages": msgs,
        "stream": false,
        "options": {
            "temperature": temperature
        }
    });

    let auth_header;
    let headers: Vec<(&str, &str)> = if !api_key.is_empty() {
        auth_header = format!("Bearer {}", api_key);
        vec![("Authorization", auth_header.as_str())]
    } else {
        Vec::new()
    };

    let data = send_json_post(agent, &url, &headers, &body, api_key)?;
    let text = data
        .pointer("/message/content")
        .and_then(|x| x.as_str())
        .or_else(|| data.get("response").and_then(|x| x.as_str()))
        .unwrap_or("");

    if text.is_empty() {
        Err("Ollama returned an empty response.".to_string())
    } else {
        Ok(text.to_string())
    }
}

fn call_openai_compat(
    agent: &ureq::Agent,
    provider: &str,
    base_url: &str,
    model: &str,
    api_key: &str,
    system_prompt: &str,
    messages: &[ChatTurn],
    temperature: f64,
    max_tokens: u32,
) -> Result<String, String> {
    if base_url.is_empty() {
        return Err("Missing Base URL. Enter an API Base URL in Settings → AI & Talk with Tabs.".to_string());
    }
    let clean_base = base_url.trim_end_matches('/');
    let url = if clean_base.ends_with("/chat/completions") {
        clean_base.to_string()
    } else {
        format!("{}/chat/completions", clean_base)
    };

    let mut msgs: Vec<Value> = Vec::new();
    if !system_prompt.trim().is_empty() {
        msgs.push(json!({ "role": "system", "content": system_prompt }));
    }
    for m in messages {
        let role = if m.role == "assistant" {
            "assistant"
        } else {
            "user"
        };
        msgs.push(json!({ "role": role, "content": m.content }));
    }

    let mut body = json!({
        "model": model,
        "messages": msgs,
        "stream": false
    });
    // o-series reasoning models reject temperature / max_tokens
    let is_reasoning_o = provider == "openai"
        && (model.starts_with("o1") || model.starts_with("o3") || model.starts_with("o4"));
    if is_reasoning_o {
        body["max_completion_tokens"] = json!(max_tokens);
    } else {
        body["temperature"] = json!(temperature);
        body["max_tokens"] = json!(max_tokens);
    }

    let auth_header;
    let mut headers: Vec<(&str, &str)> = Vec::new();
    if !api_key.is_empty() {
        auth_header = format!("Bearer {}", api_key);
        headers.push(("Authorization", auth_header.as_str()));
    }
    if provider == "openrouter" {
        headers.push(("HTTP-Referer", "https://github.com/harshgupta9936/Mark-Browser"));
        headers.push(("X-Title", "Mark Browser"));
    }

    let data = send_json_post(agent, &url, &headers, &body, api_key)?;
    let content_node = data.pointer("/choices/0/message/content");
    let text = if let Some(s) = content_node.and_then(|x| x.as_str()) {
        s.to_string()
    } else if let Some(arr) = content_node.and_then(|x| x.as_array()) {
        arr.iter()
            .filter_map(|p| p.get("text").and_then(|t| t.as_str()))
            .collect::<Vec<_>>()
            .join("")
    } else {
        String::new()
    };

    if text.is_empty() {
        Err("Provider returned an empty response.".to_string())
    } else {
        Ok(text)
    }
}
