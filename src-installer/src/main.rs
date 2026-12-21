#![windows_subsystem = "windows"]

use std::fs;
use std::io::Cursor;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;

use windows_sys::Win32::UI::WindowsAndMessaging::{
    IDOK, IDYES, MB_ICONERROR, MB_ICONINFORMATION, MB_OK, MB_OKCANCEL, MB_YESNO, MessageBoxW,
};

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const PAYLOAD_ZIP: &[u8] = include_bytes!("../../release/MarkBrowserPayload.zip");

fn to_wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

fn msg_box(title: &str, body: &str, flags: u32) -> i32 {
    let t = to_wide(title);
    let b = to_wide(body);
    unsafe { MessageBoxW(0, b.as_ptr(), t.as_ptr(), flags) }
}

fn run_ps(script: &str) {
    let _ = Command::new("powershell")
        .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", script])
        .creation_flags(CREATE_NO_WINDOW)
        .status();
}

fn install_dir() -> PathBuf {
    let local = std::env::var("LOCALAPPDATA").unwrap_or_else(|_| "C:\\Users\\Public".to_string());
    PathBuf::from(local).join("Programs").join("Mark Browser")
}

fn escape_ps_single(s: &str) -> String {
    s.replace('\'', "''")
}

fn do_uninstall(silent: bool) {
    if !silent {
        let res = msg_box(
            "Uninstall Mark Browser",
            "Remove Mark Browser from this computer?\n\nYour personal browsing profile in %LOCALAPPDATA%\\MarkBrowser will be preserved.",
            MB_YESNO | MB_ICONINFORMATION,
        );
        if res != IDYES {
            return;
        }
    }

    let dir = install_dir();
    let _ = Command::new("taskkill")
        .args(["/F", "/IM", "MarkBrowser.exe"])
        .creation_flags(CREATE_NO_WINDOW)
        .status();

    let ps = r#"
$desktop = [Environment]::GetFolderPath('Desktop')
$startMenu = [Environment]::GetFolderPath('Programs')
Remove-Item -Force -ErrorAction SilentlyContinue (Join-Path $desktop 'Mark Browser.lnk')
Remove-Item -Force -ErrorAction SilentlyContinue (Join-Path $startMenu 'Mark Browser.lnk')
Remove-Item -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\MarkBrowser' -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\App Paths\MarkBrowser.exe' -Recurse -Force -ErrorAction SilentlyContinue
"#;
    run_ps(ps);

    let dir_str = dir.to_string_lossy().to_string();
    let _ = Command::new("cmd")
        .args([
            "/C",
            &format!(
                "ping -n 2 127.0.0.1 >NUL & rmdir /S /Q \"{}\"",
                dir_str
            ),
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .spawn();

    if !silent {
        msg_box(
            "Mark Browser Uninstalled",
            "Mark Browser has been uninstalled successfully.",
            MB_OK | MB_ICONINFORMATION,
        );
    }
}

fn extract_payload(target: &Path) -> Result<(), String> {
    if target.exists() {
        let _ = fs::remove_dir_all(target);
    }
    fs::create_dir_all(target).map_err(|e| format!("Failed to create install folder: {}", e))?;

    let reader = Cursor::new(PAYLOAD_ZIP);
    let mut archive =
        zip::ZipArchive::new(reader).map_err(|e| format!("Invalid installer archive: {}", e))?;

    for i in 0..archive.len() {
        let mut file = archive
            .by_index(i)
            .map_err(|e| format!("Archive read error: {}", e))?;
        let Some(rel_path) = file.enclosed_name() else {
            continue;
        };
        let out_path = target.join(rel_path);
        if file.is_dir() {
            fs::create_dir_all(&out_path)
                .map_err(|e| format!("Directory creation failed: {}", e))?;
        } else {
            if let Some(parent) = out_path.parent() {
                fs::create_dir_all(parent)
                    .map_err(|e| format!("Parent directory creation failed: {}", e))?;
            }
            let mut outfile =
                fs::File::create(&out_path).map_err(|e| format!("File create failed: {}", e))?;
            std::io::copy(&mut file, &mut outfile)
                .map_err(|e| format!("File extract failed: {}", e))?;
        }
    }
    Ok(())
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let silent = args.iter().any(|a| a.eq_ignore_ascii_case("--silent") || a == "/S");
    if args.iter().any(|a| a.eq_ignore_ascii_case("--uninstall")) {
        do_uninstall(silent);
        return;
    }

    let dir = install_dir();
    if !silent {
        let prompt = format!(
            "Install Mark Browser 1.0.0 on this PC?\n\nInstall location:\n{}\n\nThis will create Desktop & Start Menu shortcuts and register Mark Browser in Windows Apps.",
            dir.display()
        );
        if msg_box("Mark Browser Setup", &prompt, MB_OKCANCEL | MB_ICONINFORMATION) != IDOK {
            return;
        }
    }

    // Stop running instances before upgrading files
    let _ = Command::new("taskkill")
        .args(["/F", "/IM", "MarkBrowser.exe"])
        .creation_flags(CREATE_NO_WINDOW)
        .status();

    if let Err(err) = extract_payload(&dir) {
        msg_box("Mark Browser Setup Error", &err, MB_OK | MB_ICONERROR);
        return;
    }

    let exe_path = dir.join("MarkBrowser.exe");
    let ico_path = dir.join("mark.ico");
    let uninstaller_path = dir.join("Uninstall.exe");
    if let Ok(self_exe) = std::env::current_exe() {
        let _ = fs::copy(self_exe, &uninstaller_path);
    }

    let ps = format!(
        r#"
$ws = New-Object -ComObject WScript.Shell
$exe = '{exe}'
$ico = '{ico}'
$dir = '{dir}'
$uninst = '{uninst}'
foreach ($folder in @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Programs'))) {{
    $lnk = $ws.CreateShortcut((Join-Path $folder 'Mark Browser.lnk'))
    $lnk.TargetPath = $exe
    $lnk.WorkingDirectory = $dir
    $lnk.IconLocation = "$ico,0"
    $lnk.Description = 'Mark Browser'
    $lnk.Save()
}}
$uninstKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\MarkBrowser'
New-Item -Path $uninstKey -Force | Out-Null
New-ItemProperty -Path $uninstKey -Name 'DisplayName' -Value 'Mark Browser' -PropertyType String -Force | Out-Null
New-ItemProperty -Path $uninstKey -Name 'DisplayVersion' -Value '1.0.0' -PropertyType String -Force | Out-Null
New-ItemProperty -Path $uninstKey -Name 'Publisher' -Value 'Mark Browser' -PropertyType String -Force | Out-Null
New-ItemProperty -Path $uninstKey -Name 'InstallLocation' -Value $dir -PropertyType String -Force | Out-Null
New-ItemProperty -Path $uninstKey -Name 'DisplayIcon' -Value $ico -PropertyType String -Force | Out-Null
New-ItemProperty -Path $uninstKey -Name 'UninstallString' -Value "`"$uninst`" --uninstall" -PropertyType String -Force | Out-Null
New-ItemProperty -Path $uninstKey -Name 'NoModify' -Value 1 -PropertyType DWord -Force | Out-Null
New-ItemProperty -Path $uninstKey -Name 'NoRepair' -Value 1 -PropertyType DWord -Force | Out-Null

$appPathKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\App Paths\MarkBrowser.exe'
New-Item -Path $appPathKey -Force | Out-Null
New-ItemProperty -Path $appPathKey -Name '(Default)' -Value $exe -PropertyType String -Force | Out-Null
New-ItemProperty -Path $appPathKey -Name 'Path' -Value $dir -PropertyType String -Force | Out-Null
"#,
        exe = escape_ps_single(&exe_path.to_string_lossy()),
        ico = escape_ps_single(&ico_path.to_string_lossy()),
        dir = escape_ps_single(&dir.to_string_lossy()),
        uninst = escape_ps_single(&uninstaller_path.to_string_lossy()),
    );
    run_ps(&ps);

    if !silent {
        let res = msg_box(
            "Mark Browser Installed",
            "Mark Browser has been installed successfully!\n\nLaunch Mark Browser now?",
            MB_YESNO | MB_ICONINFORMATION,
        );
        if res == IDYES {
            let _ = Command::new(&exe_path).current_dir(&dir).spawn();
        }
    }
}
