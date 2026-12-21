# Changelog

All notable changes to Mark Browser are documented in this file.

## [v1.1.0] - 2026-12-21

### Added
- **AI & Talk with Tabs Settings page** (`mark://settings?section=ai`) with support for 15 provider options: Built-in Local Fallback, Google Gemini, OpenAI, Anthropic Claude, xAI Grok, DeepSeek, Groq, Mistral AI, Perplexity, OpenRouter, Together AI, Cohere, Ollama (local), LM Studio (local), and Custom OpenAI-compatible endpoints.
- **Native Rust AI proxy** (`src-rust/src/ai.rs`) routing requests through `ureq` on a background thread (avoids browser CORS issues and redacts API keys from error messages).
- **Local API key storage** in `%LOCALAPPDATA%\MarkBrowser\ai_config.json`, remembering separate keys, models, and base URLs per provider.
- **Test Connection** button with live latency and reply/error feedback, plus quick-pick model chips, context limit slider, temperature slider, and optional custom system prompt.
- **Multi-turn conversation history** in Talk with Tabs and a live clickable **active provider bar** + Settings shortcut in the chat drawer header.

## [v1.0.0] - 2026-12-21

### Added
- Initial public release of **Mark Browser** for Windows.
- Native Rust desktop shell powered by WebView2 (`wry`, `tao`, `webview2-com`).
- React + TypeScript + Tailwind CSS browser interface with floating omnibar, sidebar tabs, and bookmarks bar.
- Cross-tab AI chat supporting Gemini, OpenAI, Ollama, and a built-in local synthesizer fallback.
- Native ad & tracker shields powered by `adblock`.
- Built-in PDF Studio (`pdfjs-dist` and `pdf-lib`).
- Downloads manager, extensions support, website notes, find in page, QR code sharing, Now Playing popover, per-site preferences, and settings.
- Standalone Windows installer (`MarkBrowserSetup.exe`) and portable package (`MarkBrowserPayload.zip`).
