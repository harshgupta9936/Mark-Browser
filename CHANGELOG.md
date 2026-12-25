# Changelog

All notable changes to Mark Browser are documented in this file.

## [v1.1.0] - 2026-12-25

### Added
- **Multi-LLM AI & Talk with Tabs Settings** (`mark://settings?section=ai`) supporting 15 providers: Built-in Local Fallback, Google Gemini (updated default `gemini-3.8-flash`), OpenAI, Anthropic Claude, xAI Grok, DeepSeek, Groq, Mistral AI, Perplexity, OpenRouter, Together AI, Cohere, Ollama (local), LM Studio (local), and Custom OpenAI-compatible endpoints.
- **Native Rust AI proxy** (`src-rust/src/ai.rs`) routing requests through `ureq` with local per-provider API key storage in `%LOCALAPPDATA%\MarkBrowser\ai_config.json`, Test Connection button, quick-pick model chips, context/temperature sliders, and custom system prompt.
- **Smarter Talk with Tabs**: multi-turn conversation history, **Auto / Tabs / Off** context mode toggle, fast off-topic replies that skip re-reading tabs (with **Re-ask with tabs**), 3-minute web tab text cache, and **full-text PDF extraction** (up to end-of-document references).
- **Drag-and-drop tab reordering & smart child-tab placement**: reorder pinned and regular tabs directly in the sidebar, and open child tabs after existing siblings from the same opener tab.
- **Customizable Quick-Launch Shortcuts & custom tab icons**: add, edit, reorder, delete, and reset homescreen shortcuts in Settings, and upload custom `PNG/JPG/WebP/SVG/ICO` icons for tabs and pinned items.
- **Bookmarks Manager & Bookmarks Bar toggle**: toggle the Bookmarks Bar from the top-right menu, manage/edit/search/reorder bookmarks in a dedicated manager modal, and detect already-bookmarked tabs in the tab right-click menu (**Remove from bookmarks**).
- **Browser-wide selection right-click menu & Omnibar Paste**: right-click selected text anywhere (web pages, PDFs, UI) to **Copy** or **Web search**; right-click the search bar for **Paste** (disabled when clipboard is empty).
- **Full Downloads page in Settings** (`mark://settings?section=downloads`) sharing the live UI with the Downloads overlay, plus click-outside-to-close and a **Full View** redirect button.
- **High-precision download progress**: 2-decimal percentages (`25.43%`, capped at `99.99%` while active), fixed 2-decimal GB/TB sizes, `tabular-nums`, live ETA, and an automatic **Reconnecting… / Waiting for server…** stalled-state indicator.
- **Smoother UI animations** across tabs, modals, drawers, dropdowns, omnibar, and chat messages (respecting `prefers-reduced-motion`).

### Improved & Fixed
- **PDF Studio overhaul**:
  - Kept Mark's native `PDFStudio` viewer for local, `blob:`, and online remote PDFs with native Rust fetching (`FetchRemotePdf`) to bypass CORS errors.
  - Continuous vertical scrolling across all pages with lazy rendering and scroll-synced page counter.
  - Fixed text selection inside PDFs and added native Rust PDF downloading (`SavePdfDownload`).
  - Fixed **Find in PDF** deduplication, split-word/phrase matching, and `Ctrl+F` routing.
  - Fixed **Two-Page Spread View**, native **Fullscreen**, and added **Fullscreen toolbar Pin/Unpin** (taskbar-style proximity auto-hide) with **4-side docking** (top/bottom/left/right).
  - Upgraded **Pages** menu with click-to-jump, drag-and-drop / arrow page reordering, and ordered PDF export.
  - Fixed **two-finger trackpad pinch zoom** on PDF Studio.
  - Full-document **OCR** text extraction across all pages with **Copy All** and **Save .txt**.
- **Reliable large downloads**: automatic HTTP `Range` resume with exponential backoff (up to 15 retries), premature-EOF detection, and longer timeouts for huge files.
- **Resume interrupted downloads from disk**: interrupted downloads with partial files (including `.crdownload` partials) now show a **Resume** button (plus a separate **Restart** button), promote `.crdownload` files to their target name, and send HTTP `Range` to continue from the exact saved byte — automatically falling back to byte 0 if the server doesn't support resuming.
- **Background download survival**: closing a tab with an active download keeps its WebView alive silently until finished, and blank transient `Loading...` popup tabs created by download links auto-close automatically.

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
