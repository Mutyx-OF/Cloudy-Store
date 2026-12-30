use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::AtomicBool;
use std::sync::{Arc, Mutex};

use tauri::{AppHandle, Manager};

use crate::catalogue::{self, CatalogueEnvelope};
use crate::database;
use crate::error::Result;
use crate::settings::{self, Settings};

/// File locations owned by Cloudy Store under the app data folder.
pub struct AppPaths {
    pub db_path: PathBuf,
    pub settings_path: PathBuf,
    pub cache_path: PathBuf,
    pub thumbs_dir: PathBuf,
}

/// Shared backend state. Network and install work never holds these locks
/// across await points.
pub struct AppState {
    pub paths: AppPaths,
    pub settings: Mutex<Settings>,
    pub catalogue: Mutex<CatalogueEnvelope>,
    /// Cancel flags for active downloads/installs, keyed by application id.
    pub cancels: Mutex<HashMap<String, Arc<AtomicBool>>>,
}

impl AppState {
    pub fn new(app: &AppHandle) -> Result<Self> {
        let data_dir = app
            .path()
            .app_data_dir()
            .unwrap_or_else(|_| std::env::temp_dir().join("cloudy-store"));
        let local_app_data = std::env::var("LOCALAPPDATA")
            .map(PathBuf::from)
            .unwrap_or_else(|_| data_dir.clone());

        std::fs::create_dir_all(&data_dir)?;
        let paths = AppPaths {
            db_path: data_dir.join("store.db"),
            settings_path: data_dir.join("settings.json"),
            cache_path: data_dir.join("catalogue-cache.json"),
            thumbs_dir: data_dir.join("thumbnails"),
        };

        // Open the database once at start so schema errors show up early.
        let _ = database::open(&paths.db_path)?;

        let settings = settings::load(&paths.settings_path, &local_app_data);
        let catalogue = CatalogueEnvelope {
            catalogue: catalogue::builtin(),
            source: "builtin".into(),
            online: true,
            fetched_at: None,
            base_url: "https://cloudy-catalogue.pages.dev".into(),
            error: None,
        };
        Ok(Self {
            paths,
            settings: Mutex::new(settings),
            catalogue: Mutex::new(catalogue),
            cancels: Mutex::new(HashMap::new()),
        })
    }
}
