# Mark Browser

An AI-native desktop browser for Windows built with a Rust native shell (WebView2 / Chromium engine) and a React + TypeScript + Tailwind CSS interface.

## Features

- **Cross-Tab AI Chat** — Ask questions and synthesize insights across your open tabs using Gemini, OpenAI, Ollama (local), or the built-in local synthesizer fallback.
- **Floating Omnibar & Sidebar** — Modern navigation with bookmarks bar, tab customization, and tab context menus.
- **Ad & Tracker Shields** — Native Rust request filtering powered by `adblock`.
- **PDF Studio** — Built-in PDF viewing and editing utilities (`pdfjs-dist` and `pdf-lib`).
- **Productivity Tools** — Website notes, find in page, QR code sharing, downloads manager, extensions support, per-site preferences, and media Now Playing controls.
- **Lightweight Windows Packaging** — Ships with both a standalone installer (`MarkBrowserSetup.exe`) and a portable package.

## Download

Grab the latest Windows release from the **[Releases](https://github.com/harshgupta9936/Mark-Browser/releases)** page:

- **Installer (recommended):** `MarkBrowserSetup.exe` — installs to `%LOCALAPPDATA%\Programs\Mark Browser` with Desktop and Start Menu shortcuts.
- **Portable:** `MarkBrowserPayload.zip` (extract and run `MarkBrowser.exe`, no install required).

> **Requirement:** Windows 10/11 with the [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/en-us/microsoft-edge/webview2/) (pre-installed on most Windows 10/11 systems).

## Build from Source

### Prerequisites

- **Node.js** (npm)
- **Rust & Cargo** (Windows GNU toolchain with `windres` / MinGW-w64 available in `PATH` for embedding the application icon)
- **Microsoft Edge WebView2 Runtime**

### Development

```powershell
npm install
npm run dev
```

This runs the Vite dev server and launches the Rust desktop shell (`src-rust`).

### Production Build & Packaging

To build the React frontend (`dist/`), compile the Rust core (`src-rust/`), create the portable bundle, and build `release/MarkBrowserSetup.exe`:

```powershell
npm run package
```

## Project Structure

```text
Mark Browser/
├── src/                 # React, TypeScript, and Tailwind CSS frontend
├── src-rust/            # Native Rust desktop shell (wry, tao, webview2-com, adblock)
├── src-installer/       # Windows setup installer (embeds release payload)
├── scripts/             # Dev launcher and Windows packaging scripts
├── public/              # Static icons and assets
├── package.json         # Frontend scripts and dependencies
└── vite.config.ts       # Vite configuration
```

## License

MIT — see [LICENSE](LICENSE).
