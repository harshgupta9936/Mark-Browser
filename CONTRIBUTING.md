# Contributing to Mark Browser

Thank you for helping improve Mark Browser!

## Getting Started

1. Fork the repository and clone your fork.
2. Make sure you have **Windows 10/11**, **Node.js**, **Rust/Cargo** (GNU toolchain with `windres`), and the **Microsoft Edge WebView2 Runtime**.
3. Install frontend dependencies and start development:
   ```powershell
   npm install
   npm run dev
   ```

## Before Opening a Pull Request

- Keep changes focused and minimal.
- Run type-checking and a production build:
  ```powershell
  npx tsc --noEmit
  npm run build
  ```
- If you modify `src-rust/` or `src-installer/`, verify the Rust build works locally.
- Do not commit build artifacts (`dist/`, `release/`, `target/`), `node_modules/`, logs, or secrets.

## Reporting Bugs & Requesting Features

Use the issue templates on the [Issues](https://github.com/harshgupta9936/Mark-Browser/issues) page so we can triage reports quickly.

## Releasing a New Version

1. Bump versions in `package.json`, `src-rust/Cargo.toml`, and `src-installer/Cargo.toml`.
2. Update `CHANGELOG.md` and push to `main`.
3. Run `npm run package` to generate fresh `release/MarkBrowserSetup.exe` and `release/MarkBrowserPayload.zip`.
4. Create a new GitHub Release tagged `vX.Y.Z`, attach both files, and keep **"Set as the latest release"** checked.
