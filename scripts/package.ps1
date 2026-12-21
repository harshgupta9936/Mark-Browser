$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

$CargoBin = Join-Path $env:USERPROFILE ".cargo\bin"
$MingwBin = Join-Path $env:LOCALAPPDATA "Microsoft\WinGet\Packages\BrechtSanders.WinLibs.POSIX.UCRT_Microsoft.Winget.Source_8wekyb3d8bbwe\mingw64\bin"
$env:PATH = "$CargoBin;$MingwBin;C:\mingw64\bin;$env:PATH"

Write-Host "[1/5] Building React/Vite frontend (dist)..."
if (Test-Path "icon.ico") {
    Copy-Item "icon.ico" "src-rust\mark.ico" -Force
}
npm run build
if ($LASTEXITCODE -ne 0) { throw "Vite build failed" }

Write-Host "[2/5] Building Mark Browser Core (Release)..."
cargo build --release --manifest-path "src-rust\Cargo.toml"
if ($LASTEXITCODE -ne 0) { throw "Cargo release build failed" }

Write-Host "[3/5] Staging standalone portable package..."
$ReleaseDir = Join-Path $Root "release"
$PortableDir = Join-Path $ReleaseDir "MarkBrowser-Portable"
if (Test-Path $PortableDir) { Remove-Item -Recurse -Force $PortableDir }
New-Item -ItemType Directory -Force -Path $PortableDir | Out-Null

Copy-Item "src-rust\target\release\mark_browser_core.exe" (Join-Path $PortableDir "MarkBrowser.exe") -Force
Copy-Item "src-rust\WebView2Loader.dll" (Join-Path $PortableDir "WebView2Loader.dll") -Force
Copy-Item "src-rust\mark.ico" (Join-Path $PortableDir "mark.ico") -Force
Copy-Item "dist" (Join-Path $PortableDir "dist") -Recurse -Force

Write-Host "[4/5] Compressing installer payload..."
$PayloadZip = Join-Path $ReleaseDir "MarkBrowserPayload.zip"
if (Test-Path $PayloadZip) { Remove-Item -Force $PayloadZip }
Compress-Archive -Path "$PortableDir\*" -DestinationPath $PayloadZip -CompressionLevel Optimal

Write-Host "[5/5] Building Windows Setup Installer (MarkBrowserSetup.exe)..."
cargo build --release --manifest-path "src-installer\Cargo.toml"
if ($LASTEXITCODE -ne 0) { throw "Installer release build failed" }

$SetupDest = Join-Path $ReleaseDir "MarkBrowserSetup.exe"
Copy-Item "src-installer\target\release\mark_browser_setup.exe" $SetupDest -Force

Write-Host ""
Write-Host "Build complete!"
Write-Host "  Installer : $SetupDest"
Write-Host "  Portable  : $PortableDir\MarkBrowser.exe"
