pub mod catalogue;
pub mod commands;
pub mod database;
pub mod error;
pub mod installer;
pub mod settings;
pub mod state;
pub mod version;

use tauri::Manager;

use crate::state::AppState;

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let state = AppState::new(app.handle())?;
            app.manage(state);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_store_info,
            commands::fetch_catalogue,
            commands::get_installed,
            commands::get_settings,
            commands::save_settings,
            commands::set_launch_at_startup,
            commands::install_app,
            commands::cancel_install,
            commands::uninstall_app,
            commands::launch_app,
            commands::set_custom_thumbnail,
            commands::clear_custom_thumbnail,
            commands::list_custom_thumbnails,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Cloudy Store");
}
