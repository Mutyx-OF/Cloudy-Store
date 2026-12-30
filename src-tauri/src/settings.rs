use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::error::{Result, StoreError};

pub const DEFAULT_CATALOGUE_URL: &str = "https://cloudy-catalogue.pages.dev/catalogue.json";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    /// URL of catalogue.json. Hosted on Cloudflare Pages by default.
    pub catalogue_url: String,
    /// Where downloaded installers are kept.
    pub download_location: String,
    /// Root folder for managed applications.
    pub install_location: String,
    /// Check the catalogue for updates when Cloudy Store starts.
    pub check_updates_on_launch: bool,
    /// Background catalogue check interval in minutes. 0 = off.
    pub background_check_interval_mins: u64,
    /// Start Cloudy Store when Windows starts.
    pub launch_at_startup: bool,
    /// Reject packages that are not signed by a trusted publisher.
    pub require_signatures: bool,
    /// Soft glass effects on cards and panels.
    pub glass_effects: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            catalogue_url: DEFAULT_CATALOGUE_URL.to_string(),
            download_location: String::new(),
            install_location: String::new(),
            check_updates_on_launch: true,
            background_check_interval_mins: 60,
            launch_at_startup: false,
            require_signatures: false,
            glass_effects: true,
        }
    }
}

impl Settings {
    /// Fills empty folder fields with safe defaults under the user's profile.
    pub fn with_defaults(mut self, local_app_data: &Path) -> Self {
        if self.download_location.trim().is_empty() {
            self.download_location = local_app_data
                .join("Cloudy Store")
                .join("downloads")
                .to_string_lossy()
                .to_string();
        }
        if self.install_location.trim().is_empty() {
            self.install_location = local_app_data
                .join("Programs")
                .join("Cloudy")
                .to_string_lossy()
                .to_string();
        }
        self
    }
}

/// Validates the editable fields before they are saved or used.
pub fn validate(settings: &Settings) -> Result<()> {
    let url = settings.catalogue_url.trim();
    if !(url.starts_with("https://") || url.starts_with("http://localhost")) {
        return Err(StoreError::msg(
            "Catalogue URL must start with https:// (http://localhost is allowed for testing).",
        ));
    }
    reqwest::Url::parse(url).map_err(|_| StoreError::msg("Catalogue URL is not a valid URL."))?;

    for (label, value) in [
        ("Download location", &settings.download_location),
        ("Installation location", &settings.install_location),
    ] {
        let path = Path::new(value.trim());
        if value.trim().is_empty() || !path.is_absolute() {
            return Err(StoreError::msg(format!("{label} must be an absolute folder path.")));
        }
        if value.contains("..") {
            return Err(StoreError::msg(format!("{label} must not contain '..'.")));
        }
    }
    Ok(())
}

pub fn load(path: &Path, local_app_data: &Path) -> Settings {
    let stored = fs::read_to_string(path)
        .ok()
        .and_then(|text| serde_json::from_str::<Settings>(&text).ok());
    stored
        .unwrap_or_default()
        .with_defaults(local_app_data)
}

pub fn save(path: &Path, settings: &Settings) -> Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::write(path, serde_json::to_vec_pretty(settings)?)?;
    Ok(())
}

/// Expands %VAR% placeholders (Windows style) in a path template.
pub fn expand_env(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut rest = input;
    while let Some(start) = rest.find('%') {
        out.push_str(&rest[..start]);
        let after = &rest[start + 1..];
        match after.find('%') {
            Some(end) => {
                let name = &after[..end];
                match std::env::var(name) {
                    Ok(value) => out.push_str(&value),
                    Err(_) => {
                        out.push('%');
                        out.push_str(name);
                        out.push('%');
                    }
                }
                rest = &after[end + 1..];
            }
            None => {
                out.push_str(&rest[start..]);
                rest = "";
            }
        }
    }
    out.push_str(rest);
    out
}

/// Resolves an installation folder template into an absolute, normalised path.
/// `folder` is the app folder under the install root when no template is set.
pub fn resolve_path(template: Option<&str>, root: &Path, default_folder: &str) -> Result<PathBuf> {
    let path = match template.map(str::trim).filter(|s| !s.is_empty()) {
        Some(t) => {
            if t.contains("..") {
                return Err(StoreError::msg("Install path must not contain '..'."));
            }
            let expanded = expand_env(t);
            let candidate = PathBuf::from(expanded);
            if candidate.is_absolute() {
                candidate
            } else {
                root.join(candidate)
            }
        }
        None => root.join(default_folder),
    };
    if !path.is_absolute() || path.parent().is_none() {
        return Err(StoreError::msg("Install path is not a safe absolute folder."));
    }
    Ok(path)
}

/// Refuses to delete a drive root, a top-level folder, or the install root itself.
pub fn is_safe_to_delete(target: &Path, install_root: &Path) -> bool {
    let components = target.components().count();
    if components < 3 {
        return false;
    }
    if target == install_root {
        return false;
    }
    let norm = |p: &Path| p.to_string_lossy().replace('/', "\\").to_lowercase();
    let t = norm(target);
    let root = norm(install_root);
    let local = std::env::var("LOCALAPPDATA")
        .map(|v| v.to_lowercase())
        .unwrap_or_default();
    // Inside the install root, or inside the user's profile (per-user installs).
    (t.starts_with(&format!("{root}\\"))) || (!local.is_empty() && t.starts_with(&format!("{local}\\")))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn expands_env_placeholders() {
        let text = expand_env("C:/Users/%USERNAME%/Apps");
        assert!(!text.contains('%'), "placeholder must be replaced: {text}");
        assert!(text.starts_with("C:/Users/"));
    }

    #[test]
    fn rejects_unsafe_paths() {
        let root = Path::new("C:/Users/Test/Programs/Cloudy");
        assert!(resolve_path(Some("../Escape"), root, "app").is_err());
        assert!(resolve_path(None, root, "app").unwrap().ends_with("app"));
    }

    #[test]
    fn protects_important_folders() {
        let root = Path::new("C:/Users/Test/Programs/Cloudy");
        assert!(!is_safe_to_delete(Path::new("C:/"), root));
        assert!(!is_safe_to_delete(Path::new("C:/Windows"), root));
        assert!(!is_safe_to_delete(root, root));
        assert!(is_safe_to_delete(&root.join("cloudy-elo"), root));
    }
}
