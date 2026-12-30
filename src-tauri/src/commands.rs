//! Tauri commands called by the frontend. This module contains no UI code.
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;

use base64::Engine;
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State};

use crate::catalogue::{self, AppEntry, Catalogue, CatalogueEnvelope};
use crate::database::{self, InstalledApp};
use crate::error::{Result, StoreError};
use crate::installer;
use crate::settings::{self, Settings};
use crate::state::AppState;
use crate::version;

#[derive(Debug, Clone, Serialize)]
pub struct InstalledView {
    #[serde(flatten)]
    pub app: InstalledApp,
    pub latest_version: Option<String>,
    pub update_available: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct InstallProgress {
    pub app_id: String,
    pub phase: String,
    pub downloaded: u64,
    pub total: Option<u64>,
    pub message: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct StoreInfo {
    pub version: String,
    pub os: String,
    pub arch: String,
}

#[derive(Serialize, Deserialize)]
struct CachedCatalogue {
    fetched_at: String,
    catalogue: Catalogue,
}

fn emit_progress(app: &AppHandle, app_id: &str, phase: &str, downloaded: u64, total: Option<u64>, message: Option<String>) {
    let _ = app.emit(
        "install-progress",
        InstallProgress {
            app_id: app_id.to_string(),
            phase: phase.to_string(),
            downloaded,
            total,
            message,
        },
    );
}

fn origin_of(url: &str) -> String {
    reqwest::Url::parse(url)
        .ok()
        .map(|u| u.origin().ascii_serialization())
        .filter(|o| o.starts_with("http"))
        .unwrap_or_else(|| "https://cloudy-catalogue.pages.dev".to_string())
}

fn to_view(app: InstalledApp, cat: &Catalogue) -> InstalledView {
    let latest = cat.applications.iter().find(|a| a.id == app.id && a.enabled);
    InstalledView {
        latest_version: latest.map(|e| e.version.clone()),
        update_available: latest
            .map(|e| version::is_newer(&e.version, &app.version))
            .unwrap_or(false),
        app,
    }
}

fn open_db(state: &AppState) -> Result<Connection> {
    Ok(database::open(&state.paths.db_path)?)
}

#[tauri::command]
pub fn get_store_info() -> StoreInfo {
    StoreInfo {
        version: env!("CARGO_PKG_VERSION").to_string(),
        os: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
    }
}

/// Fetches catalogue.json from Cloudflare Pages (or the configured URL).
/// Falls back to the last cached copy, then to the bundled list.
#[tauri::command]
pub async fn fetch_catalogue(state: State<'_, AppState>) -> Result<CatalogueEnvelope> {
    let catalogue_url = state.settings.lock().unwrap().catalogue_url.clone();
    let base_url = origin_of(&catalogue_url);
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(20))
        .user_agent(format!("CloudyStore/{}", env!("CARGO_PKG_VERSION")))
        .build()?;

    // (reachable, message)
    let failure: (bool, String) = match client
        .get(&catalogue_url)
        .header("Accept", "application/json")
        .send()
        .await
    {
        Ok(response) => {
            let status = response.status();
            if !status.is_success() {
                (true, format!("The catalogue server answered {status}."))
            } else {
                match response.text().await {
                    Ok(text) => {
                        let parsed = serde_json::from_str::<Catalogue>(&text)
                            .map_err(StoreError::from)
                            .and_then(|c| catalogue::validate(&c).map(|_| c));
                        match parsed {
                            Ok(cat) => {
                                let now = chrono::Utc::now().to_rfc3339();
                                let cached = CachedCatalogue { fetched_at: now.clone(), catalogue: cat.clone() };
                                let _ = fs::write(&state.paths.cache_path, serde_json::to_vec(&cached)?);
                                let envelope = CatalogueEnvelope {
                                    catalogue: cat,
                                    source: "remote".into(),
                                    online: true,
                                    fetched_at: Some(now),
                                    base_url,
                                    error: None,
                                };
                                *state.catalogue.lock().unwrap() = envelope.clone();
                                return Ok(envelope);
                            }
                            Err(err) => (true, err.to_string()),
                        }
                    }
                    Err(err) => (true, format!("Could not read the catalogue: {err}")),
                }
            }
        }
        Err(err) => {
            // A server answer that is not a connection problem still means online.
            let reachable = !(err.is_connect() || err.is_timeout() || err.is_request());
            (reachable, format!("Cannot reach the catalogue: {err}"))
        }
    };

    let cached: Option<CachedCatalogue> = fs::read_to_string(&state.paths.cache_path)
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .filter(|c: &CachedCatalogue| catalogue::validate(&c.catalogue).is_ok());

    let envelope = match cached {
        Some(c) => CatalogueEnvelope {
            catalogue: c.catalogue,
            source: "cache".into(),
            online: failure.0,
            fetched_at: Some(c.fetched_at),
            base_url,
            error: Some(failure.1),
        },
        None => CatalogueEnvelope {
            catalogue: catalogue::builtin(),
            source: "builtin".into(),
            online: failure.0,
            fetched_at: None,
            base_url,
            error: Some(failure.1),
        },
    };
    *state.catalogue.lock().unwrap() = envelope.clone();
    Ok(envelope)
}

#[tauri::command]
pub fn get_installed(state: State<'_, AppState>) -> Result<Vec<InstalledView>> {
    let conn = open_db(&state)?;
    let rows = database::list(&conn)?;
    let env = state.catalogue.lock().unwrap();
    Ok(rows.into_iter().map(|r| to_view(r, &env.catalogue)).collect())
}

#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> Settings {
    state.settings.lock().unwrap().clone()
}

#[tauri::command]
pub fn save_settings(state: State<'_, AppState>, settings: Settings) -> Result<Settings> {
    settings::validate(&settings)?;
    fs::create_dir_all(&settings.download_location)?;
    fs::create_dir_all(&settings.install_location)?;
    settings::save(&state.paths.settings_path, &settings)?;
    *state.settings.lock().unwrap() = settings.clone();
    Ok(settings)
}

/// Adds or removes the Cloudy Store entry in the Windows startup list.
#[tauri::command]
pub fn set_launch_at_startup(state: State<'_, AppState>, enabled: bool) -> Result<Settings> {
    #[cfg(windows)]
    {
        let exe = std::env::current_exe()?;
        let status = if enabled {
            std::process::Command::new("reg")
                .args([
                    "add",
                    r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run",
                    "/v",
                    "CloudyStore",
                    "/t",
                    "REG_SZ",
                    "/d",
                    &format!("\"{}\"", exe.display()),
                    "/f",
                ])
                .status()?
        } else {
            std::process::Command::new("reg")
                .args([
                    "delete",
                    r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run",
                    "/v",
                    "CloudyStore",
                    "/f",
                ])
                .status()?
        };
        // Deleting a missing value returns 1; that is fine when turning it off.
        if !status.success() && enabled {
            return Err(StoreError::msg("Windows did not accept the startup entry."));
        }
    }
    #[cfg(not(windows))]
    {
        let _ = enabled;
        return Err(StoreError::msg("Startup with Windows is supported on Windows only."));
    }
    let mut current = state.settings.lock().unwrap().clone();
    current.launch_at_startup = enabled;
    settings::save(&state.paths.settings_path, &current)?;
    *state.settings.lock().unwrap() = current.clone();
    Ok(current)
}

/// Starts the download, verification and install in the background.
/// Progress arrives through the "install-progress" event.
#[tauri::command]
pub async fn install_app(app: AppHandle, state: State<'_, AppState>, app_id: String) -> Result<()> {
    let entry = {
        let env = state.catalogue.lock().unwrap();
        env.catalogue
            .applications
            .iter()
            .find(|a| a.id == app_id && a.enabled)
            .cloned()
    };
    let Some(entry) = entry else {
        return Err(StoreError::msg(
            "This application is not available for download yet.",
        ));
    };
    if !entry.download_url.starts_with("https://") {
        return Err(StoreError::msg("The download link is not a secure https link."));
    }
    if entry.sha256.len() != 64 {
        return Err(StoreError::msg("The catalogue has no valid SHA-256 hash for this application."));
    }

    let cancel = {
        let mut cancels = state.cancels.lock().unwrap();
        if cancels.contains_key(&app_id) {
            return Err(StoreError::msg("This application is already downloading."));
        }
        let flag = Arc::new(AtomicBool::new(false));
        cancels.insert(app_id.clone(), flag.clone());
        flag
    };

    let handle = app.clone();
    let id = app_id.clone();
    tauri::async_runtime::spawn(async move {
        run_install(handle, id, entry, cancel).await;
    });
    Ok(())
}

#[tauri::command]
pub fn cancel_install(state: State<'_, AppState>, app_id: String) -> bool {
    let cancels = state.cancels.lock().unwrap();
    match cancels.get(&app_id) {
        Some(flag) => {
            flag.store(true, Ordering::Relaxed);
            true
        }
        None => false,
    }
}

fn finish_cancel(app: &AppHandle, app_id: &str) {
    let state = app.state::<AppState>();
    state.cancels.lock().unwrap().remove(app_id);
}

async fn run_install(app: AppHandle, app_id: String, entry: AppEntry, cancel: Arc<AtomicBool>) {
    let id = app_id.clone();
    let result: Result<()> = async {
        let state = app.state::<AppState>();
        let settings = state.settings.lock().unwrap().clone();
        let download_dir = PathBuf::from(&settings.download_location);
        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(30 * 60))
            .connect_timeout(Duration::from_secs(20))
            .user_agent(format!("CloudyStore/{}", env!("CARGO_PKG_VERSION")))
            .build()?;

        let file_name = installer::file_name_from_url(&entry.download_url);
        let package_path = download_dir.join(&file_name);

        emit_progress(&app, &app_id, "downloading", 0, entry.size_bytes, None);
        let progress = |done: u64, total: Option<u64>| {
            emit_progress(&app, &id, "downloading", done, total.or(entry.size_bytes), None);
        };
        match installer::download_file(&client, &entry.download_url, &package_path, cancel.clone(), &progress).await {
            Ok(_) => {}
            Err(err) if err.to_string() == installer::CANCELLED => {
                return Err(StoreError::msg(installer::CANCELLED));
            }
            Err(err) => return Err(err),
        }
        if cancel.load(Ordering::Relaxed) {
            return Err(StoreError::msg(installer::CANCELLED));
        }

        emit_progress(&app, &app_id, "verifying", 0, None, None);
        let hash = installer::sha256_file(&package_path).await?;
        if !hash.eq_ignore_ascii_case(&entry.sha256) {
            let _ = fs::remove_file(&package_path);
            return Err(StoreError::msg(
                "The downloaded file failed the SHA-256 check. It was deleted and not installed.",
            ));
        }

        let signature = installer::verify_signature(&package_path);
        let signed = signature.status == "Valid";
        if (entry.require_signature || settings.require_signatures) && !signed {
            return Err(StoreError::msg(format!(
                "Publisher signature check failed ({}). The package was not installed.",
                signature.status
            )));
        }
        if cancel.load(Ordering::Relaxed) {
            return Err(StoreError::msg(installer::CANCELLED));
        }

        emit_progress(&app, &app_id, "installing", 0, None, None);
        let outcome = installer::install_package(&entry, &settings, &package_path).await?;

        // Record the installation only after the package succeeded.
        let conn = rusqlite::Connection::open(&state.paths.db_path)?;
        let existing = database::get(&conn, &app_id)?;
        let now = chrono::Utc::now().to_rfc3339();
        let record = InstalledApp {
            id: entry.id.clone(),
            name: entry.name.clone(),
            version: entry.version.clone(),
            install_path: outcome.install_dir.to_string_lossy().to_string(),
            launch_exe: outcome
                .launch_exe
                .strip_prefix(&outcome.install_dir)
                .map(|p| p.to_string_lossy().to_string())
                .unwrap_or_else(|_| outcome.launch_exe.to_string_lossy().to_string()),
            uninstaller: entry.uninstaller.clone(),
            uninstall_args: entry.uninstall_args.clone(),
            package_type: entry.installer_type.clone(),
            package_url: entry.download_url.clone(),
            sha256: entry.sha256.clone(),
            installed_at: existing.map(|e| e.installed_at).unwrap_or_else(|| now.clone()),
            updated_at: now,
        };
        database::upsert(&conn, &record)?;
        let _ = signature.signer;
        Ok(())
    }
    .await;

    finish_cancel(&app, &app_id);
    match result {
        Ok(()) => emit_progress(&app, &app_id, "done", 0, None, None),
        Err(err) if err.to_string() == installer::CANCELLED => {
            emit_progress(&app, &app_id, "cancelled", 0, None, None)
        }
        Err(err) => emit_progress(&app, &app_id, "error", 0, None, Some(err.to_string())),
    }
}

#[tauri::command]
pub async fn uninstall_app(app: AppHandle, state: State<'_, AppState>, app_id: String) -> Result<()> {
    let settings = state.settings.lock().unwrap().clone();
    let conn = open_db(&state)?;
    let record = database::get(&conn, &app_id)?
        .ok_or_else(|| StoreError::msg("This application is not installed."))?;
    drop(conn);

    emit_progress(&app, &app_id, "uninstalling", 0, None, None);
    let result = installer::uninstall_package(&record, Path::new(&settings.install_location)).await;
    match result {
        Ok(()) => {
            let conn = open_db(&state)?;
            database::remove(&conn, &app_id)?;
            emit_progress(&app, &app_id, "uninstalled", 0, None, None);
            Ok(())
        }
        Err(err) => {
            emit_progress(&app, &app_id, "error", 0, None, Some(err.to_string()));
            Err(err)
        }
    }
}

#[tauri::command]
pub fn launch_app(state: State<'_, AppState>, app_id: String) -> Result<()> {
    let conn = open_db(&state)?;
    let record = database::get(&conn, &app_id)?
        .ok_or_else(|| StoreError::msg("This application is not installed."))?;
    installer::launch(&record)
}

const THUMB_EXTS: [&str; 4] = ["png", "jpg", "jpeg", "webp"];

fn thumb_data_url(path: &Path) -> Option<String> {
    let bytes = fs::read(path).ok()?;
    let ext = path.extension()?.to_string_lossy().to_lowercase();
    let mime = match ext.as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        _ => return None,
    };
    Some(format!(
        "data:{mime};base64,{}",
        base64::engine::general_purpose::STANDARD.encode(bytes)
    ))
}

fn valid_app_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 64
        && id
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

/// Copies a user-chosen image into the app data folder and returns it as a
/// data URL. Custom thumbnails override the catalogue image.
#[tauri::command]
pub fn set_custom_thumbnail(state: State<'_, AppState>, app_id: String, source_path: String) -> Result<String> {
    if !valid_app_id(&app_id) {
        return Err(StoreError::msg("Invalid application id."));
    }
    let source = PathBuf::from(&source_path);
    let ext = source
        .extension()
        .map(|e| e.to_string_lossy().to_lowercase())
        .unwrap_or_default();
    if !THUMB_EXTS.contains(&ext.as_str()) {
        return Err(StoreError::msg("Choose a PNG, JPG or WebP image."));
    }
    if !source.is_file() {
        return Err(StoreError::msg("The selected image was not found."));
    }
    fs::create_dir_all(&state.paths.thumbs_dir)?;
    for old in THUMB_EXTS {
        let _ = fs::remove_file(state.paths.thumbs_dir.join(format!("{app_id}.{old}")));
    }
    let target = state.paths.thumbs_dir.join(format!("{app_id}.{ext}"));
    fs::copy(&source, &target)?;
    thumb_data_url(&target).ok_or_else(|| StoreError::msg("Could not read the image."))
}

#[tauri::command]
pub fn clear_custom_thumbnail(state: State<'_, AppState>, app_id: String) -> Result<()> {
    if !valid_app_id(&app_id) {
        return Err(StoreError::msg("Invalid application id."));
    }
    for ext in THUMB_EXTS {
        let _ = fs::remove_file(state.paths.thumbs_dir.join(format!("{app_id}.{ext}")));
    }
    Ok(())
}

#[tauri::command]
pub fn list_custom_thumbnails(state: State<'_, AppState>) -> HashMap<String, String> {
    let mut out = HashMap::new();
    let Ok(entries) = fs::read_dir(&state.paths.thumbs_dir) else {
        return out;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if let Some(stem) = path.file_stem().and_then(|s| s.to_str()) {
            if let Some(data) = thumb_data_url(&path) {
                out.insert(stem.to_string(), data);
            }
        }
    }
    out
}
