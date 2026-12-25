<div align="center">
  <img src="src/assets/logo.png" alt="Mark Browser logo" width="120" />
  <h1>Mark Browser</h1>
  <p>A fast, clean, and lightweight desktop browser for Windows — built with smart sidebar tabs, a full PDF Studio, resumable downloads, built-in ad blocking, and optional AI chat.</p>

  <p>
    <a href="https://github.com/harshgupta9936/Mark-Browser/releases/latest">
      <img src="https://img.shields.io/github/v/release/harshgupta9936/Mark-Browser?label=release&color=2563eb" alt="Latest Release" />
    </a>
    <a href="https://github.com/harshgupta9936/Mark-Browser/releases">
      <img src="https://img.shields.io/github/downloads/harshgupta9936/Mark-Browser/total?color=16a34a" alt="Downloads" />
    </a>
    <a href="https://github.com/harshgupta9936/Mark-Browser/actions/workflows/ci.yml">
      <img src="https://img.shields.io/github/actions/workflow/status/harshgupta9936/Mark-Browser/ci.yml?branch=main&label=CI" alt="CI" />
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

Always grab the newest version from **[Releases (Latest)](https://github.com/harshgupta9936/Mark-Browser/releases/latest)**:

| Package | File | Description |
| :--- | :--- | :--- |
| **Installer** *(recommended)* | [`MarkBrowserSetup.exe`](https://github.com/harshgupta9936/Mark-Browser/releases/latest/download/MarkBrowserSetup.exe) | Installs cleanly for your user account with Desktop & Start Menu shortcuts. Upgrades preserve your profile and settings. |
| **Portable** | [`MarkBrowserPayload.zip`](https://github.com/harshgupta9936/Mark-Browser/releases/latest/download/MarkBrowserPayload.zip) | Extract anywhere and run `MarkBrowser.exe` — no installation needed. |

> **Requirement:** Windows 10 or 11 with the [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/en-us/microsoft-edge/webview2/) (already pre-installed on most Windows PCs).

---

## Screenshots

<p align="center">
  <img src="docs/screenshots/homepage.jpg" alt="Mark Browser Home Page" width="900" />
  <br />
  <sub><em>Clean New Tab home page with Midnight Obsidian glow and Quick-Launch shortcuts</em></sub>
</p>

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/pdf-studio.jpg" alt="PDF Studio with Talk with Tabs" />
      <br />
      <sub><strong>PDF Studio &amp; Full-Text Reading</strong> — built-in viewer with live Q&amp;A</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/downloads.png" alt="Resumable Downloads Manager" />
      <br />
      <sub><strong>Resumable Downloads</strong> — 2-decimal progress, ETA &amp; one-click Resume</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/settings-appearance.png" alt="Appearance and Homescreen Themes" />
      <br />
      <sub><strong>Appearance &amp; Themes</strong> — 10 curated palettes &amp; custom colors</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/settings-ai.png" alt="AI and Talk with Tabs Settings" />
      <br />
      <sub><strong>AI Provider Settings</strong> — connect 15 cloud or local LLM providers</sub>
    </td>
  </tr>
</table>

---

## Features

1. **Fast & Lightweight Native Shell**  
   Powered by Rust and Windows WebView2 instead of heavy Electron bundles — small installer, fast startup, and smooth everyday browsing.

2. **Smart Sidebar & Tab Management**  
   Organize tabs in a clean side panel. Drag and drop to reorder pinned or regular tabs, upload your own custom icons, and automatically keep new tabs grouped right next to the tab you opened them from.

3. **Built-in Ad & Tracker Blocker**  
   Native request filtering powered by [`adblock`](https://crates.io/crates/adblock) blocks intrusive ads and trackers automatically so sites load faster and cleaner.

4. **Full-Featured PDF Studio**  
   Open local files, `blob:` PDFs, and online PDF links right inside Mark Browser:
   - Smooth continuous scrolling across all pages with lazy loading
   - Easy text selection, copying, and fixed **Find in PDF** (`Ctrl+F`)
   - Two-page book view and true fullscreen mode
   - Pin or unpin the fullscreen toolbar (auto-hides like the Windows taskbar) and dock it to any side (top, bottom, left, or right)
   - Click-to-jump **Pages** view with drag-and-drop page reordering and export
   - Two-finger trackpad pinch-to-zoom, direct native downloads, and full-document text extraction (**OCR**)

5. **Reliable, Resumable Downloads**  
   Built to handle huge files without losing progress:
   - Automatically retries dropped connections instead of stopping midway
   - **Resume** interrupted downloads right from where they stopped (including `.crdownload` files) — or choose **Restart** to start fresh
   - Closing a blank popup tab started by a download link won't kill your download
   - High-precision progress with **2-decimal percentages** (`25.43%`), 2-decimal GB sizes, live ETA, and automatic **Reconnecting…** alerts when stalled
   - Full **Downloads** page inside Settings synced live with the quick popup overlay

6. **Bookmarks Bar & Manager**  
   Turn the Bookmarks Bar on or off anytime from the menu, search/edit/reorder/remove bookmarks in one dedicated manager, and right-click any tab to instantly see whether it's already bookmarked (and remove it in one click).

7. **Customizable Home Screen & Search Bar**  
   Add, edit, reorder, or remove your Quick-Launch shortcuts right from Settings, with a sleek floating omnibar that includes a handy right-click **Paste** option (automatically disabled when the clipboard is empty).

8. **Everyday Productivity Tools**  
   - Right-click selected text anywhere (web pages, PDFs, or UI) to **Copy** or **Web search**
   - Quick **Website Notes** tied to the sites you visit
   - Share any page instantly with **QR Code** generation
   - Control playing audio or video from the **Now Playing** popup
   - Built-in **Find in Page** and per-site permissions popover
   - Smooth, subtle animations across tabs, modals, and menus (respecting reduced-motion settings)

9. **Extensions & Privacy Controls**  
   Manage browser extensions, browse privately in incognito mode, and wipe history, cookies, cache, or download records whenever you want with **Clear Browsing Data**.

10. **Talk with Tabs (Built-in AI Assistant)**  
    Ask questions about your open tabs and full PDFs (even long papers right down to the references). Connect **15 popular AI providers** — including Google Gemini, OpenAI, Anthropic Claude, xAI Grok, DeepSeek, Groq, Mistral, Perplexity, OpenRouter, Together AI, Cohere, Ollama, LM Studio, or any custom OpenAI-compatible endpoint. API keys stay saved locally on your PC, you can test connections in one click, and off-topic questions skip re-reading your tabs for faster replies.

---

## Build from Source

### Prerequisites

- **Windows 10/11** with [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/en-us/microsoft-edge/webview2/)
- **Node.js** & `npm`
- **Rust & Cargo** (Windows GNU toolchain with `windres` / MinGW-w64 on `PATH` for embedding the app icon)

### Run in Development

```powershell
git clone https://github.com/harshgupta9936/Mark-Browser.git
cd Mark-Browser
npm install
npm run dev
```

This starts the Vite frontend dev server and launches the native Rust desktop shell (`src-rust`).

### Build & Package Installer

To build the frontend, compile the Rust core, create the portable zip, and build `release/MarkBrowserSetup.exe`:

```powershell
npm run package
```

### Type-Check & Frontend Build

```powershell
npx tsc --noEmit
npm run build
```

---

## Project Structure

```text
Mark Browser/
├── src/                 # React, TypeScript, and Tailwind CSS interface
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

Bug reports, feature ideas, and pull requests are welcome! Check [CONTRIBUTING.md](CONTRIBUTING.md) or open an [issue](https://github.com/harshgupta9936/Mark-Browser/issues).

## Changelog

See [CHANGELOG.md](CHANGELOG.md) for what changed in each release, and visit **[Releases](https://github.com/harshgupta9936/Mark-Browser/releases)** to download builds.

## License

Licensed under the [MIT License](LICENSE) &copy; 2026 Harsh Gupta.
