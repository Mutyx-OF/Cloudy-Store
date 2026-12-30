/**
 * Typed wrappers around Tauri invoke and events. All UI calls go through here.
 */
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type {
  CatalogueEnvelope,
  InstalledApp,
  InstallProgress,
  Settings,
  StoreInfo,
} from "./types";

function messageOf(err: unknown): string {
  if (err && typeof err === "object" && "message" in err) {
    const m = (err as { message: unknown }).message;
    if (typeof m === "string") return m;
  }
  if (typeof err === "string") return err;
  return String(err);
}

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(cmd, args);
  } catch (err) {
    throw new Error(messageOf(err));
  }
}

export const getStoreInfo = () => call<StoreInfo>("get_store_info");
export const fetchCatalogue = () => call<CatalogueEnvelope>("fetch_catalogue");
export const getInstalled = () => call<InstalledApp[]>("get_installed");
export const getSettings = () => call<Settings>("get_settings");
export const saveSettings = (settings: Settings) => call<Settings>("save_settings", { settings });
export const setLaunchAtStartup = (enabled: boolean) =>
  call<Settings>("set_launch_at_startup", { enabled });

export const installApp = (appId: string) => call<void>("install_app", { appId });
export const cancelInstall = (appId: string) => call<boolean>("cancel_install", { appId });
export const uninstallApp = (appId: string) => call<void>("uninstall_app", { appId });
export const launchApp = (appId: string) => call<void>("launch_app", { appId });

export const setCustomThumbnail = (appId: string, sourcePath: string) =>
  call<string>("set_custom_thumbnail", { appId, sourcePath });
export const clearCustomThumbnail = (appId: string) => call<void>("clear_custom_thumbnail", { appId });
export const listCustomThumbnails = () => call<Record<string, string>>("list_custom_thumbnails");

export const onInstallProgress = (cb: (p: InstallProgress) => void): Promise<UnlistenFn> =>
  listen<InstallProgress>("install-progress", (e) => cb(e.payload));

/** Formats bytes as "12.3 MB". */
export function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null || !Number.isFinite(bytes) || bytes <= 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
