import { spawn } from 'child_process';
import path from 'path';
import os from 'os';
import fs from 'fs';

const homeDir = os.homedir();
const cargoBin = path.join(homeDir, '.cargo', 'bin');
const localAppData = process.env.LOCALAPPDATA || path.join(homeDir, 'AppData', 'Local');
const mingwBin = path.join(localAppData, 'Microsoft', 'WinGet', 'Packages', 'BrechtSanders.WinLibs.POSIX.UCRT_Microsoft.Winget.Source_8wekyb3d8bbwe', 'mingw64', 'bin');

const env = { ...process.env };
env.PATH = `${cargoBin};${mingwBin};${env.PATH || ''}`;

// Ensure WebView2Loader.dll is in target/debug
const rootDir = process.cwd();
const dllSrc = path.join(rootDir, 'src-rust', 'WebView2Loader.dll');
const dllDest = path.join(rootDir, 'src-rust', 'target', 'debug', 'WebView2Loader.dll');
try {
  if (fs.existsSync(dllSrc) && (!fs.existsSync(dllDest) || fs.statSync(dllSrc).size !== fs.statSync(dllDest).size)) {
    fs.mkdirSync(path.dirname(dllDest), { recursive: true });
    fs.copyFileSync(dllSrc, dllDest);
  }
} catch (e) {}

console.log('[Mark] Starting Native Chromium Browser (Rust Engine)...');

const cargoExe = fs.existsSync(path.join(cargoBin, 'cargo.exe'))
  ? path.join(cargoBin, 'cargo.exe')
  : 'cargo';

const child = spawn(cargoExe, ['run', '--manifest-path', 'src-rust/Cargo.toml'], {
  stdio: 'inherit',
  env
});

child.on('exit', (code) => {
  process.exit(code || 0);
});
