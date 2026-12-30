use serde::{Deserialize, Serialize};

use crate::error::{Result, StoreError};
use crate::version;

pub const CATALOGUE_VERSION: u32 = 1;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Catalogue {
    pub store_name: String,
    pub catalogue_version: u32,
    #[serde(default)]
    pub updated_at: Option<String>,
    pub applications: Vec<AppEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppEntry {
    pub id: String,
    pub name: String,
    pub version: String,
    pub description: String,
    pub category: String,
    /// Relative path under the catalogue host ("/images/x.png") or an https URL.
    pub thumbnail: String,
    /// Installer download URL. Empty means the app is not released yet.
    #[serde(default)]
    pub download_url: String,
    #[serde(default)]
    pub sha256: String,
    #[serde(default)]
    pub changelog: String,
    #[serde(default = "default_enabled")]
    pub enabled: bool,
    #[serde(default)]
    pub repository: String,
    #[serde(default = "default_arch")]
    pub architecture: String,
    /// exe, msi or zip.
    #[serde(default = "default_installer")]
    pub installer_type: String,
    #[serde(default = "default_channel")]
    pub release_channel: String,
    #[serde(default)]
    pub size_bytes: Option<u64>,
    #[serde(default)]
    pub min_windows: Option<String>,
    /// Installation folder. Empty = "<install location>/<id>". Supports %VAR%.
    #[serde(default)]
    pub install_dir: Option<String>,
    /// Main executable relative to the install folder.
    #[serde(default)]
    pub launch_exe: Option<String>,
    /// Silent arguments for an exe installer. Default ["/S"].
    #[serde(default)]
    pub silent_args: Option<Vec<String>>,
    /// Uninstaller executable relative to the install folder.
    #[serde(default)]
    pub uninstaller: Option<String>,
    /// Arguments for the uninstaller. Default ["/S"].
    #[serde(default)]
    pub uninstall_args: Option<Vec<String>>,
    /// Reject the package if it has no valid Authenticode signature.
    #[serde(default)]
    pub require_signature: bool,
}

fn default_enabled() -> bool {
    true
}
fn default_arch() -> String {
    "x64".to_string()
}
fn default_installer() -> String {
    "exe".to_string()
}
fn default_channel() -> String {
    "stable".to_string()
}

/// Result of a catalogue refresh, with where the data came from.
#[derive(Debug, Clone, Serialize)]
pub struct CatalogueEnvelope {
    pub catalogue: Catalogue,
    /// "remote", "cache" or "builtin".
    pub source: String,
    pub online: bool,
    pub fetched_at: Option<String>,
    /// Origin used to resolve relative image paths.
    pub base_url: String,
    pub error: Option<String>,
}

fn valid_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 64
        && id
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
        && !id.starts_with('-')
        && !id.ends_with('-')
}

fn valid_thumbnail(path: &str) -> bool {
    if path.starts_with("https://") {
        return true;
    }
    path.starts_with("/images/")
        && !path.contains("..")
        && !path.contains("://")
        && path.len() <= 200
        && path
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || "/-._".contains(c))
}

/// Validates the catalogue as untrusted data. Returns all problems in one message.
pub fn validate(catalogue: &Catalogue) -> Result<()> {
    let mut problems: Vec<String> = Vec::new();

    if catalogue.catalogue_version != CATALOGUE_VERSION {
        problems.push(format!(
            "Unsupported catalogue_version {} (expected {CATALOGUE_VERSION}).",
            catalogue.catalogue_version
        ));
    }
    if catalogue.store_name.trim().is_empty() {
        problems.push("store_name is empty.".into());
    }
    if catalogue.applications.is_empty() {
        problems.push("applications list is empty.".into());
    }

    let mut seen: Vec<&str> = Vec::new();
    for (index, app) in catalogue.applications.iter().enumerate() {
        let label = if app.id.is_empty() {
            format!("application #{index}")
        } else {
            format!("application '{}'", app.id)
        };
        if !valid_id(&app.id) {
            problems.push(format!("{label}: id must use lowercase letters, digits and '-'."));
        }
        if seen.contains(&app.id.as_str()) {
            problems.push(format!("{label}: duplicate id."));
        }
        seen.push(app.id.as_str());

        if app.name.trim().is_empty() {
            problems.push(format!("{label}: name is empty."));
        }
        if !version::is_valid(&app.version) {
            problems.push(format!("{label}: version '{}' is not valid.", app.version));
        }
        if app.category.trim().is_empty() {
            problems.push(format!("{label}: category is empty."));
        }
        if !valid_thumbnail(&app.thumbnail) {
            problems.push(format!(
                "{label}: thumbnail must start with /images/ or https:// (got '{}').",
                app.thumbnail
            ));
        }
        if !["exe", "msi", "zip"].contains(&app.installer_type.as_str()) {
            problems.push(format!(
                "{label}: installer_type '{}' is not supported (exe, msi, zip).",
                app.installer_type
            ));
        }
        if let Some(exe) = &app.launch_exe {
            if exe.contains("..") || exe.starts_with('/') || exe.starts_with('\\') {
                problems.push(format!("{label}: launch_exe must be a relative file name."));
            }
        }
        if let Some(un) = &app.uninstaller {
            if un.contains("..") || un.starts_with('/') || un.starts_with('\\') {
                problems.push(format!("{label}: uninstaller must be a relative file name."));
            }
        }
        if app.enabled {
            if !app.download_url.starts_with("https://") {
                problems.push(format!("{label}: download_url must start with https://."));
            }
            if app.sha256.len() != 64 || !app.sha256.chars().all(|c| c.is_ascii_hexdigit()) {
                problems.push(format!("{label}: sha256 must be 64 hexadecimal characters."));
            }
        } else if !app.download_url.is_empty() && !app.download_url.starts_with("https://") {
            problems.push(format!("{label}: download_url must start with https://."));
        }
    }

    if problems.is_empty() {
        Ok(())
    } else {
        Err(StoreError::msg(format!(
            "Catalogue is not valid: {}",
            problems.join(" ")
        )))
    }
}

/// Bundled fallback used when no cache exists and the network is offline.
/// It lists the Cloudy applications; only released apps have a download URL.
pub fn builtin() -> Catalogue {
    let app = |id: &str,
               name: &str,
               version: &str,
               description: &str,
               category: &str,
               thumbnail: &str,
               repository: &str| AppEntry {
        id: id.to_string(),
        name: name.to_string(),
        version: version.to_string(),
        description: description.to_string(),
        category: category.to_string(),
        thumbnail: thumbnail.to_string(),
        download_url: String::new(),
        sha256: String::new(),
        changelog: String::new(),
        enabled: false,
        repository: repository.to_string(),
        architecture: default_arch(),
        installer_type: default_installer(),
        release_channel: default_channel(),
        size_bytes: None,
        min_windows: Some("10".into()),
        install_dir: None,
        launch_exe: None,
        silent_args: None,
        uninstaller: None,
        uninstall_args: None,
        require_signature: false,
    };

    let mut apps = vec![
        app(
            "cloudy-roblox",
            "Cloudy Roblox External",
            "1.0.0",
            "Cloudy Roblox application.",
            "Gaming",
            "/images/roblox.png",
            "https://github.com/Mutyx-OF/Cloudy-Roblox-External",
        ),
        app(
            "cloudy-elo",
            "ELO Ghost",
            "1.0.0",
            "Cloudy chess application.",
            "Utilities",
            "/images/elo-ghost.png",
            "https://github.com/Mutyx-OF/Cloudy-ELO-Ghost",
        ),
        app(
            "cloudy-launcher",
            "Cloudy Game Launcher",
            "1.0.0",
            "Cloudy game launcher.",
            "Gaming",
            "/images/game-launcher.png",
            "https://github.com/Mutyx-OF/Cloudy-Game-Launcher",
        ),
        AppEntry {
            download_url: "https://github.com/Mutyx-OF/cloudy-wallpaper-engine/releases/download/v0.1.0/Cloudy.Wallpaper.Engine_0.1.0_x64-setup.exe".into(),
            sha256: "5ce7674bdbd9565edf82a001078f4b5c4984b2ffbe0c34da948a423a0f9b85ae".into(),
            changelog: "First public release: video and image wallpapers, Discover catalog, playlists, multi-monitor support.".into(),
            enabled: true,
            size_bytes: Some(2_692_005),
            install_dir: Some("%LOCALAPPDATA%/Cloudy Wallpaper Engine".into()),
            launch_exe: Some("cloudy-wallpaper-engine.exe".into()),
            silent_args: Some(vec!["/S".into()]),
            uninstaller: Some("uninstall.exe".into()),
            uninstall_args: Some(vec!["/S".into()]),
            ..app(
                "cloudy-wallpaper",
                "Cloudy Wallpaper Engine",
                "0.1.0",
                "Cloudy wallpaper application.",
                "Personalisation",
                "/images/wallpaper-engine.png",
                "https://github.com/Mutyx-OF/cloudy-wallpaper-engine",
            )
        },
    ];
    if let Some(wallpaper) = apps.iter_mut().find(|a| a.id == "cloudy-wallpaper") {
        wallpaper.version = "0.1.0".into();
    }
    Catalogue {
        store_name: "Cloudy Store".into(),
        catalogue_version: CATALOGUE_VERSION,
        updated_at: None,
        applications: apps,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builtin_catalogue_is_valid() {
        let cat = builtin();
        assert_eq!(cat.applications.len(), 4);
        assert!(validate(&cat).is_ok());
    }

    #[test]
    fn rejects_bad_entries() {
        let mut cat = builtin();
        cat.applications[0].enabled = true;
        cat.applications[0].download_url = "http://example.com/setup.exe".into();
        cat.applications[0].thumbnail = "/images/../../secret.png".into();
        let err = validate(&cat).unwrap_err().to_string();
        assert!(err.contains("https://"));
        assert!(err.contains("thumbnail"));
    }

    #[test]
    fn rejects_duplicate_ids() {
        let mut cat = builtin();
        let dup = cat.applications[0].clone();
        cat.applications.push(dup);
        assert!(validate(&cat).unwrap_err().to_string().contains("duplicate"));
    }
}
