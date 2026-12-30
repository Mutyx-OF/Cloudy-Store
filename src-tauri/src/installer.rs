//! Installation manager: download, verify, install, launch and uninstall.
//! Every package type has its own adapter: exe, msi and zip.
use std::ffi::OsString;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

use futures_util::StreamExt;
use sha2::{Digest, Sha256};
use tokio::io::{AsyncReadExt, AsyncWriteExt};

use crate::catalogue::AppEntry;
use crate::database::InstalledApp;
use crate::error::{Result, StoreError};
use crate::settings::{self, Settings};

pub const CANCELLED: &str = "Cancelled";

pub struct SignatureInfo {
    pub status: String,
    pub signer: Option<String>,
}

pub struct InstallOutcome {
    pub install_dir: PathBuf,
    pub launch_exe: PathBuf,
}

fn partial_path(dest: &Path) -> PathBuf {
    let mut name: OsString = dest.as_os_str().to_os_string();
    name.push(".part");
    PathBuf::from(name)
}

/// Turns a download URL into a safe local file name.
pub fn file_name_from_url(url: &str) -> String {
    let without_query = url.split(['?', '#']).next().unwrap_or(url);
    let raw = without_query.rsplit('/').next().unwrap_or("package.bin");
    let cleaned: String = raw
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || "._-".contains(c) { c } else { '_' })
        .collect();
    let trimmed = cleaned.trim_matches('.').to_string();
    if trimmed.is_empty() {
        "package.bin".into()
    } else {
        trimmed
    }
}

/// Downloads a package to `dest`, resuming a partial file when the server
/// allows it. The partial file stays on disk when cancelled or interrupted.
pub async fn download_file<F>(
    client: &reqwest::Client,
    url: &str,
    dest: &Path,
    cancel: Arc<AtomicBool>,
    on_progress: &F,
) -> Result<PathBuf>
where
    F: Fn(u64, Option<u64>) + Send + Sync,
{
    let partial = partial_path(dest);
    if let Some(parent) = dest.parent() {
        tokio::fs::create_dir_all(parent).await?;
    }
    let mut existing = tokio::fs::metadata(&partial).await.map(|m| m.len()).unwrap_or(0);

    let mut request = client.get(url);
    if existing > 0 {
        request = request.header(reqwest::header::RANGE, format!("bytes={existing}-"));
    }
    let response = request.send().await?;
    let status = response.status();

    if status == reqwest::StatusCode::RANGE_NOT_SATISFIABLE && existing > 0 {
        // The partial file is already the full package.
        tokio::fs::rename(&partial, dest).await?;
        on_progress(existing, Some(existing));
        return Ok(dest.to_path_buf());
    }
    let response = response.error_for_status()?;

    let content_length = response.content_length();
    let (mut file, total): (tokio::fs::File, Option<u64>) =
        if status == reqwest::StatusCode::PARTIAL_CONTENT {
            (
                tokio::fs::OpenOptions::new().append(true).open(&partial).await?,
                content_length.map(|len| len + existing),
            )
        } else {
            existing = 0;
            (tokio::fs::File::create(&partial).await?, content_length)
        };

    let mut downloaded = existing;
    on_progress(downloaded, total);
    let mut last_emit = Instant::now();
    let mut stream = response.bytes_stream();
    while let Some(chunk) = stream.next().await {
        if cancel.load(Ordering::Relaxed) {
            let _ = file.flush().await;
            return Err(StoreError::msg(CANCELLED));
        }
        let chunk = chunk?;
        file.write_all(&chunk).await?;
        downloaded += chunk.len() as u64;
        if last_emit.elapsed() >= Duration::from_millis(120) {
            on_progress(downloaded, total);
            last_emit = Instant::now();
        }
    }
    file.flush().await?;
    drop(file);
    tokio::fs::rename(&partial, dest).await?;
    on_progress(downloaded, total);
    Ok(dest.to_path_buf())
}

pub async fn sha256_file(path: &Path) -> Result<String> {
    let mut file = tokio::fs::File::open(path).await?;
    let mut hasher = Sha256::new();
    let mut buffer = vec![0u8; 64 * 1024];
    loop {
        let read = file.read(&mut buffer).await?;
        if read == 0 {
            break;
        }
        hasher.update(&buffer[..read]);
    }
    Ok(hex::encode(hasher.finalize()))
}

/// Checks the Authenticode signature on Windows. On other platforms it
/// returns "Unsupported" and callers treat that as unsigned.
#[cfg(windows)]
pub fn verify_signature(path: &Path) -> SignatureInfo {
    let script = "try { $s = Get-AuthenticodeSignature -LiteralPath $env:CLOUDY_SIG_FILE -ErrorAction Stop; \
                  Write-Output (\"$($s.Status)|$($s.SignerCertificate.Subject)\") } \
                  catch { Write-Output \"Error|$($_.Exception.Message)\" }";
    let output = Command::new("powershell")
        .args(["-NoProfile", "-NonInteractive", "-Command", script])
        .env("CLOUDY_SIG_FILE", path)
        .output();
    match output {
        Ok(out) if out.status.success() => {
            let text = String::from_utf8_lossy(&out.stdout);
            let line = text.lines().next().unwrap_or("").trim();
            let (status, subject) = line.split_once('|').unwrap_or((line, ""));
            SignatureInfo {
                status: if status.is_empty() { "UnknownError".into() } else { status.to_string() },
                signer: if subject.trim().is_empty() { None } else { Some(subject.trim().to_string()) },
            }
        }
        Ok(out) => {
            let stderr = String::from_utf8_lossy(&out.stderr);
            let first = stderr.lines().next().unwrap_or("").trim();
            SignatureInfo {
                status: if first.is_empty() { "Error".into() } else { format!("Error: {first}") },
                signer: None,
            }
        }
        Err(e) => SignatureInfo { status: format!("Error: {e}"), signer: None },
    }
}

#[cfg(not(windows))]
pub fn verify_signature(_path: &Path) -> SignatureInfo {
    SignatureInfo { status: "Unsupported".into(), signer: None }
}

fn run_and_wait(program: &Path, args: &[String]) -> Result<bool> {
    let status = Command::new(program)
        .args(args)
        .status()
        .map_err(|e| StoreError::msg(format!("Cannot start {}: {e}", program.display())))?;
    Ok(status.success())
}

fn run_and_wait_str(program: &str, args: &[String]) -> Result<bool> {
    let status = Command::new(program)
        .args(args)
        .status()
        .map_err(|e| StoreError::msg(format!("Cannot start {program}: {e}")))?;
    Ok(status.success())
}

/// Extracts a zip safely (no path traversal), staging next to the target and
/// swapping folders so a failed update keeps the old installation.
fn install_zip(package: &Path, install_dir: &Path) -> Result<()> {
    let parent = install_dir
        .parent()
        .ok_or_else(|| StoreError::msg("Install folder has no parent folder."))?;
    fs::create_dir_all(parent)?;
    let folder = install_dir
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| "app".into());
    let tag = &uuid::Uuid::new_v4().to_string()[..8];
    let staging = parent.join(format!(".{folder}.staging-{tag}"));
    let backup = parent.join(format!(".{folder}.backup-{tag}"));
    fs::create_dir_all(&staging)?;

    let extract = || -> Result<()> {
        let file = fs::File::open(package)?;
        let mut archive = zip::ZipArchive::new(file)?;
        for i in 0..archive.len() {
            let mut entry = archive.by_index(i)?;
            let Some(rel) = entry.enclosed_name() else {
                return Err(StoreError::msg("Package contains an unsafe file path."));
            };
            // Skip macOS resource forks that some zip tools add.
            if rel.components().any(|c| c.as_os_str() == "__MACOSX") {
                continue;
            }
            let out = staging.join(&rel);
            if entry.is_dir() {
                fs::create_dir_all(&out)?;
                continue;
            }
            if let Some(dir) = out.parent() {
                fs::create_dir_all(dir)?;
            }
            let mut target = fs::File::create(&out)?;
            std::io::copy(&mut entry, &mut target)?;
        }
        Ok(())
    };
    if let Err(err) = extract() {
        let _ = fs::remove_dir_all(&staging);
        return Err(err);
    }

    let had_old = install_dir.exists();
    if had_old {
        fs::rename(install_dir, &backup)?;
    }
    match fs::rename(&staging, install_dir) {
        Ok(()) => {
            if had_old {
                let _ = fs::remove_dir_all(&backup);
            }
            Ok(())
        }
        Err(err) => {
            let _ = fs::remove_dir_all(&staging);
            if had_old {
                let _ = fs::rename(&backup, install_dir);
            }
            Err(StoreError::msg(format!("Could not apply the package: {err}")))
        }
    }
}

fn find_launch_exe(dir: &Path) -> Option<PathBuf> {
    let entries = fs::read_dir(dir).ok()?;
    let mut fallback: Option<PathBuf> = None;
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_file() {
            let name = entry.file_name().to_string_lossy().to_lowercase();
            if name.ends_with(".exe") && !name.contains("unins") && !name.contains("setup") {
                return Some(path);
            }
        } else if path.is_dir() && fallback.is_none() {
            fallback = find_launch_exe(&path);
        }
    }
    fallback
}

fn resolve_launch_exe(entry: &AppEntry, install_dir: &Path) -> Result<PathBuf> {
    if let Some(rel) = entry.launch_exe.as_deref().filter(|s| !s.trim().is_empty()) {
        let candidate = install_dir.join(rel);
        if candidate.is_file() {
            return Ok(candidate);
        }
        return Err(StoreError::msg(format!(
            "Install finished, but the program '{}' was not found in {}.",
            rel,
            install_dir.display()
        )));
    }
    find_launch_exe(install_dir).ok_or_else(|| {
        StoreError::msg("Install finished, but no program (.exe) was found in the install folder.")
    })
}

/// Runs the right adapter for the entry's installer_type.
pub async fn install_package(
    entry: &AppEntry,
    settings: &Settings,
    package: &Path,
) -> Result<InstallOutcome> {
    let root = PathBuf::from(&settings.install_location);
    let install_dir = settings::resolve_path(entry.install_dir.as_deref(), &root, &entry.id)?;
    let package = package.to_path_buf();
    let kind = entry.installer_type.clone();
    let silent_args = entry
        .silent_args
        .clone()
        .unwrap_or_else(|| vec!["/S".to_string()]);
    let staging_dir = install_dir.clone();

    let dir_for_task = staging_dir.clone();
    let kind_task = kind.clone();
    tauri::async_runtime::spawn_blocking(move || -> Result<()> {
        match kind_task.as_str() {
            "zip" => install_zip(&package, &dir_for_task),
            "exe" => {
                fs::create_dir_all(&dir_for_task)?;
                let ok = run_and_wait(&package, &silent_args)?;
                if !ok {
                    return Err(StoreError::msg(
                        "The installer ended with an error. The application was not installed.",
                    ));
                }
                Ok(())
            }
            "msi" => {
                fs::create_dir_all(&dir_for_task)?;
                let mut args = vec![
                    "/i".to_string(),
                    package.to_string_lossy().to_string(),
                    "/qn".to_string(),
                    "/norestart".to_string(),
                ];
                args.push(format!("INSTALLDIR={}", dir_for_task.display()));
                let ok = run_and_wait_str("msiexec", &args)?;
                if !ok {
                    return Err(StoreError::msg(
                        "Windows Installer returned an error. The application was not installed.",
                    ));
                }
                Ok(())
            }
            other => Err(StoreError::msg(format!(
                "Installer type '{other}' is not supported."
            ))),
        }
    })
    .await
    .map_err(|e| StoreError::msg(format!("Install task failed: {e}")))??;

    let launch_exe = resolve_launch_exe(entry, &install_dir)?;
    Ok(InstallOutcome {
        install_dir,
        launch_exe,
    })
}

/// Starts the installed program detached from Cloudy Store.
pub fn launch(record: &InstalledApp) -> Result<()> {
    let exe = PathBuf::from(&record.install_path).join(&record.launch_exe);
    if !exe.is_file() {
        return Err(StoreError::msg(format!(
            "The program file is missing: {}",
            exe.display()
        )));
    }
    let mut cmd = Command::new(&exe);
    if let Some(dir) = exe.parent() {
        cmd.current_dir(dir);
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const DETACHED_PROCESS: u32 = 0x0000_0008;
        const CREATE_NEW_PROCESS_GROUP: u32 = 0x0000_0200;
        cmd.creation_flags(DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP);
    }
    cmd.spawn()
        .map_err(|e| StoreError::msg(format!("Cannot start {}: {e}", record.name)))?;
    Ok(())
}

/// Runs the uninstaller when present and removes the app folder when it is
/// safe to delete.
pub async fn uninstall_package(record: &InstalledApp, install_root: &Path) -> Result<()> {
    let dir = PathBuf::from(&record.install_path);
    let uninstaller = record
        .uninstaller
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .map(|rel| dir.join(rel))
        .filter(|p| p.is_file());
    let args = record
        .uninstall_args
        .clone()
        .unwrap_or_else(|| vec!["/S".to_string()]);
    let root = install_root.to_path_buf();
    let dir_task = dir.clone();

    tauri::async_runtime::spawn_blocking(move || -> Result<()> {
        if let Some(uninstaller) = uninstaller {
            let _ = run_and_wait(&uninstaller, &args);
            std::thread::sleep(Duration::from_millis(600));
        }
        if dir_task.exists() {
            if settings::is_safe_to_delete(&dir_task, &root) {
                fs::remove_dir_all(&dir_task)?;
            } else {
                return Err(StoreError::msg(
                    "Refused to delete an unsafe folder. Remove the application manually.",
                ));
            }
        }
        Ok(())
    })
    .await
    .map_err(|e| StoreError::msg(format!("Uninstall task failed: {e}")))??;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitizes_file_names() {
        assert_eq!(
            file_name_from_url("https://example.com/My%20App Setup.exe?raw=1"),
            "My_20App_Setup.exe"
        );
        assert_eq!(file_name_from_url("https://example.com/"), "package.bin");
    }

    #[test]
    fn zip_adapter_extracts_and_replaces() {
        let base = std::env::temp_dir().join(format!("cloudy-zip-test-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&base).unwrap();
        let zip_path = base.join("app.zip");
        {
            let file = fs::File::create(&zip_path).unwrap();
            let mut zip = zip::ZipWriter::new(file);
            let opts = zip::write::SimpleFileOptions::default();
            zip.start_file("elo.exe", opts).unwrap();
            std::io::Write::write_all(&mut zip, b"v1").unwrap();
            zip.start_file("data/config.json", opts).unwrap();
            std::io::Write::write_all(&mut zip, b"{}").unwrap();
            zip.finish().unwrap();
        }
        let target = base.join("elo");
        install_zip(&zip_path, &target).unwrap();
        assert!(target.join("elo.exe").is_file());
        assert!(target.join("data/config.json").is_file());
        assert_eq!(fs::read(target.join("elo.exe")).unwrap(), b"v1");
        assert_eq!(find_launch_exe(&target).unwrap(), target.join("elo.exe"));
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn zip_adapter_rejects_path_traversal() {
        let base = std::env::temp_dir().join(format!("cloudy-zip-test-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&base).unwrap();
        let zip_path = base.join("bad.zip");
        {
            let file = fs::File::create(&zip_path).unwrap();
            let mut zip = zip::ZipWriter::new(file);
            let opts = zip::write::SimpleFileOptions::default();
            zip.start_file("../evil.exe", opts).unwrap();
            std::io::Write::write_all(&mut zip, b"bad").unwrap();
            zip.finish().unwrap();
        }
        let target = base.join("out");
        let err = install_zip(&zip_path, &target).err().expect("must fail");
        assert!(err.to_string().contains("unsafe"), "{err}");
        assert!(!base.join("evil.exe").exists());
        let _ = fs::remove_dir_all(&base);
    }
}
