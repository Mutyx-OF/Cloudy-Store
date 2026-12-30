export interface AppEntry {
  id: string;
  name: string;
  version: string;
  description: string;
  category: string;
  thumbnail: string;
  download_url: string;
  sha256: string;
  changelog: string;
  enabled: boolean;
  repository: string;
  architecture: string;
  installer_type: string;
  release_channel: string;
  size_bytes: number | null;
  min_windows: string | null;
  install_dir: string | null;
  launch_exe: string | null;
  silent_args: string[] | null;
  uninstaller: string | null;
  uninstall_args: string[] | null;
  require_signature: boolean;
}

export interface Catalogue {
  store_name: string;
  catalogue_version: number;
  updated_at?: string | null;
  applications: AppEntry[];
}

export interface CatalogueEnvelope {
  catalogue: Catalogue;
  source: "remote" | "cache" | "builtin";
  online: boolean;
  fetched_at: string | null;
  base_url: string;
  error: string | null;
}

export interface InstalledApp {
  id: string;
  name: string;
  version: string;
  install_path: string;
  launch_exe: string;
  uninstaller: string | null;
  uninstall_args: string[] | null;
  package_type: string;
  package_url: string;
  sha256: string;
  installed_at: string;
  updated_at: string;
  latest_version: string | null;
  update_available: boolean;
}

export interface InstallProgress {
  app_id: string;
  phase: "downloading" | "verifying" | "installing" | "uninstalling" | "done" | "cancelled" | "uninstalled" | "error";
  downloaded: number;
  total: number | null;
  message: string | null;
}

export interface Settings {
  catalogue_url: string;
  download_location: string;
  install_location: string;
  check_updates_on_launch: boolean;
  background_check_interval_mins: number;
  launch_at_startup: boolean;
  require_signatures: boolean;
  glass_effects: boolean;
}

export interface StoreInfo {
  version: string;
  os: string;
  arch: string;
}

export type PageId = "home" | "app" | "library" | "updates" | "settings" | "signin";
