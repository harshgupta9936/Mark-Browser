<div align="center">
  <img src="src/assets/logo.png" alt="Mark Browser logo" width="120" />
  <h1>Mark Browser</h1>
  <p>An AI-native desktop browser for Windows built with a Rust native shell (WebView2 / Chromium) and a React + TypeScript interface.</p>

  <p>
    <a href="https://github.com/harshgupta9936/Mark-Browser/releases/latest">
      <img src="https://img.shields.io/github/v/release/harshgupta9936/Mark-Browser?label=release&color=2563eb" alt="Latest Release" />
    </a>
    <a href="https://github.com/harshgupta9936/Mark-Browser/releases">
      <img src="https://img.shields.io/github/downloads/harshgupta9936/Mark-Browser/total?color=16a34a" alt="Downloads" />
    </a>
    <a href="https://github.com/harshgupta9936/Mark-Browser/actions/workflows/ci.yml">
      <img src="https://github.com/harshgupta9936/Mark-Browser/actions/workflows/ci.yml/badge.svg" alt="CI" />
    </a>
    <img src="https://img.shields.io/badge/platform-Windows%2010%2F11-0078D6" alt="Platform: Windows 10/11" />
    <a href="LICENSE">
      <img src="https://img.shields.io/badge/license-MIT-gray" alt="License: MIT" />
    </a>
  </p>

  <p>
    <a href="https://github.com/harshgupta9936/Mark-Browser/releases/latest/download/MarkBrowserSetup.exe"><strong>Download Installer (Windows)</strong></a>
    &nbsp;&bull;&nbsp;
    <a href="https://github.com/harshgupta9936/Mark-Browser/releases/latest/download/MarkBrowserPayload.zip">Portable ZIP</a>
    &nbsp;&bull;&nbsp;
    <a href="https://github.com/harshgupta9936/Mark-Browser/releases">All Releases</a>
    &nbsp;&bull;&nbsp;
    <a href="https://github.com/harshgupta9936/Mark-Browser/issues">Report a Bug</a>
  </p>
</div>

---

## Downloads

Always grab the newest build from **[Releases (Latest)](https://github.com/harshgupta9936/Mark-Browser/releases/latest)**:

| Package | File | Description |
| :--- | :--- | :--- |
| **Installer** *(recommended)* | [`MarkBrowserSetup.exe`](https://github.com/harshgupta9936/Mark-Browser/releases/latest/download/MarkBrowserSetup.exe) | Installs to `%LOCALAPPDATA%\Programs\Mark Browser` with Desktop & Start Menu shortcuts. |
| **Portable** | [`MarkBrowserPayload.zip`](https://github.com/harshgupta9936/Mark-Browser/releases/latest/download/MarkBrowserPayload.zip) | Extract and run `MarkBrowser.exe` — no installation required. |

> **Requirement:** Windows 10 or 11 with the [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/en-us/microsoft-edge/webview2/) (pre-installed on most systems).

---

## Features

- **Cross-Tab AI Chat** — Talk with open tabs and PDFs using **15 LLM providers** (Gemini, OpenAI, Claude, Grok, DeepSeek, Groq, Ollama, LM Studio, custom OpenAI-compatible endpoints, or the built-in local fallback), with fast off-topic replies and local API key storage.
- **Floating Omnibar & Sidebar** — Drag-and-drop tab reordering, smart child-tab placement, custom uploaded tab icons, customizable quick-launch shortcuts, bookmarks bar & manager, and browser-wide selection Copy / Web search.
- **Ad & Tracker Shields** — Native Rust request filtering powered by [`adblock`](https://crates.io/crates/adblock).
- **PDF Studio** — Continuous scroll, text selection, native downloads, fixed Find, Two-Page Spread, Fullscreen with pin/unpin 4-side docked toolbar, page reordering, pinch zoom, and full-document OCR (`pdfjs-dist` & `pdf-lib`).
- **Everyday Productivity** — Resumable large downloads with 2-decimal progress, ETA & background tab survival, website notes, QR code sharing, extensions support, per-site preferences, and media Now Playing controls.
- **Lightweight Packaging** — Small native Windows installer and portable bundle with no Electron runtime bloat.

---

## Build from Source

### Prerequisites

- **Windows 10/11** with [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/en-us/microsoft-edge/webview2/)
- **Node.js** & `npm`
- **Rust & Cargo** (Windows GNU toolchain with `windres` / MinGW-w64 on `PATH` for embedding the application icon)

### Development

```powershell
git clone https://github.com/harshgupta9936/Mark-Browser.git
cd Mark-Browser
npm install
npm run dev
```

This starts the Vite dev server and launches the native Rust desktop shell (`src-rust`).

### Production Build & Packaging

To build the frontend (`dist/`), compile the Rust core (`src-rust/`), create the portable zip, and build `release/MarkBrowserSetup.exe`:

```powershell
npm run package
```

### Frontend Type-Check & Build

```powershell
npx tsc --noEmit
npm run build
```

---

## Project Structure

```text
Mark Browser/
├── src/                 # React, TypeScript, and Tailwind CSS frontend
├── src-rust/            # Native Rust desktop shell (wry, tao, webview2-com, adblock)
├── src-installer/       # Windows setup installer (embeds release payload)
├── scripts/             # Dev launcher and Windows packaging scripts
├── .github/             # Issue/PR templates and CI workflow
├── CHANGELOG.md         # Release history
├── CONTRIBUTING.md      # Contribution guidelines
├── package.json         # Frontend scripts and dependencies
└── vite.config.ts       # Vite configuration
```

---

## Contributing

Contributions, bug reports, and feature ideas are welcome! See [CONTRIBUTING.md](CONTRIBUTING.md) and feel free to open an [issue](https://github.com/harshgupta9936/Mark-Browser/issues).

## Changelog

See [CHANGELOG.md](CHANGELOG.md) for version history and the [Releases](https://github.com/harshgupta9936/Mark-Browser/releases) page for binaries.

## License

Licensed under the [MIT License](LICENSE) &copy; 2026 Harsh Gupta.
