import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import * as api from "../lib/tauri";
import type {
  AppEntry,
  CatalogueEnvelope,
  InstalledApp,
  InstallProgress,
  PageId,
  Settings,
  StoreInfo,
} from "../lib/types";

export interface Toast {
  id: number;
  text: string;
  kind: "info" | "success" | "error";
}

type ProgressMap = Record<string, InstallProgress>;

interface StoreContextValue {
  page: PageId;
  appId: string | null;
  navigate: (page: PageId, appId?: string) => void;
  envelope: CatalogueEnvelope | null;
  apps: AppEntry[];
  installed: InstalledApp[];
  updates: InstalledApp[];
  settings: Settings | null;
  info: StoreInfo | null;
  thumbs: Record<string, string>;
  progress: ProgressMap;
  refreshing: boolean;
  toasts: Toast[];
  refreshCatalogue: () => Promise<void>;
  refreshInstalled: () => Promise<void>;
  install: (id: string) => Promise<void>;
  cancel: (id: string) => Promise<void>;
  uninstall: (id: string) => Promise<void>;
  launch: (id: string) => Promise<void>;
  saveSettings: (next: Settings) => Promise<void>;
  setLaunchAtStartup: (enabled: boolean) => Promise<void>;
  setThumbnail: (id: string, path: string) => Promise<void>;
  clearThumbnail: (id: string) => Promise<void>;
  notify: (text: string, kind?: Toast["kind"]) => void;
  appById: (id: string) => AppEntry | undefined;
  installedById: (id: string) => InstalledApp | undefined;
  thumbUrl: (app: AppEntry) => string | null;
}

const StoreContext = createContext<StoreContextValue | null>(null);

let toastSeq = 1;

export function StoreProvider({ children }: { children: ReactNode }) {
  const [page, setPage] = useState<PageId>("home");
  const [appId, setAppId] = useState<string | null>(null);
  const [envelope, setEnvelope] = useState<CatalogueEnvelope | null>(null);
  const [installed, setInstalled] = useState<InstalledApp[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [info, setInfo] = useState<StoreInfo | null>(null);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [progress, setProgress] = useState<ProgressMap>({});
  const [refreshing, setRefreshing] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const settingsRef = useRef<Settings | null>(null);
  settingsRef.current = settings;

  const notify = useCallback((text: string, kind: Toast["kind"] = "info") => {
    const id = toastSeq++;
    setToasts((prev) => [...prev.slice(-3), { id, text, kind }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5000);
  }, []);

  const refreshCatalogue = useCallback(async () => {
    setRefreshing(true);
    try {
      const next = await api.fetchCatalogue();
      setEnvelope(next);
      const rows = await api.getInstalled();
      setInstalled(rows);
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), "error");
    } finally {
      setRefreshing(false);
    }
  }, [notify]);

  const refreshInstalled = useCallback(async () => {
    try {
      setInstalled(await api.getInstalled());
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), "error");
    }
  }, [notify]);

  const navigate = useCallback((nextPage: PageId, nextAppId?: string) => {
    setPage(nextPage);
    setAppId(nextAppId ?? null);
  }, []);

  /* Initial load: settings first (so the catalogue URL is known), then data. */
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [loadedSettings, loadedInfo, loadedThumbs, rows] = await Promise.all([
          api.getSettings(),
          api.getStoreInfo(),
          api.listCustomThumbnails(),
          api.getInstalled(),
        ]);
        if (!alive) return;
        setSettings(loadedSettings);
        settingsRef.current = loadedSettings;
        setInfo(loadedInfo);
        setThumbs(loadedThumbs);
        setInstalled(rows);

        // Always load the catalogue at start; update checks use it.
        const next = await api.fetchCatalogue();
        if (!alive) return;
        setEnvelope(next);
        setInstalled(await api.getInstalled());
      } catch (err) {
        if (alive) notify(err instanceof Error ? err.message : String(err), "error");
      }
    })();
    return () => {
      alive = false;
    };
  }, [notify]);

  /* Progress events from the Rust installer. */
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let cancelled = false;
    api
      .onInstallProgress((p) => {
        if (cancelled) return;
        if (p.phase === "done" || p.phase === "uninstalled" || p.phase === "cancelled") {
          setProgress((prev) => {
            const next = { ...prev };
            delete next[p.app_id];
            return next;
          });
          void refreshInstalled();
          if (p.phase === "done") notify("Installation complete.", "success");
          if (p.phase === "uninstalled") notify("Application removed.", "success");
          if (p.phase === "cancelled") notify("Download cancelled.", "info");
          return;
        }
        setProgress((prev) => ({ ...prev, [p.app_id]: p }));
        if (p.phase === "error") {
          void refreshInstalled();
          notify(p.message ?? "The operation failed.", "error");
        }
      })
      .then((fn) => {
        if (cancelled) fn();
        else unlisten = fn;
      });
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [notify, refreshInstalled]);

  /* Background update checks. */
  useEffect(() => {
    const mins = settings?.background_check_interval_mins ?? 0;
    if (!mins) return;
    const timer = window.setInterval(() => void refreshCatalogue(), mins * 60_000);
    return () => window.clearInterval(timer);
  }, [settings?.background_check_interval_mins, refreshCatalogue]);

  /* Refresh when the connection returns. */
  useEffect(() => {
    const onOnline = () => void refreshCatalogue();
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [refreshCatalogue]);

  const install = useCallback(
    async (id: string) => {
      try {
        await api.installApp(id);
        setProgress((prev) => ({
          ...prev,
          [id]: { app_id: id, phase: "downloading", downloaded: 0, total: null, message: null },
        }));
      } catch (err) {
        notify(err instanceof Error ? err.message : String(err), "error");
      }
    },
    [notify],
  );

  const cancel = useCallback(
    async (id: string) => {
      try {
        await api.cancelInstall(id);
      } catch (err) {
        notify(err instanceof Error ? err.message : String(err), "error");
      }
    },
    [notify],
  );

  const uninstall = useCallback(
    async (id: string) => {
      try {
        await api.uninstallApp(id);
      } catch (err) {
        notify(err instanceof Error ? err.message : String(err), "error");
      }
    },
    [notify],
  );

  const launch = useCallback(
    async (id: string) => {
      try {
        await api.launchApp(id);
      } catch (err) {
        notify(err instanceof Error ? err.message : String(err), "error");
      }
    },
    [notify],
  );

  const saveSettings = useCallback(
    async (next: Settings) => {
      const saved = await api.saveSettings(next);
      setSettings(saved);
      settingsRef.current = saved;
      notify("Settings saved.", "success");
    },
    [notify],
  );

  const setLaunchAtStartup = useCallback(
    async (enabled: boolean) => {
      try {
        const saved = await api.setLaunchAtStartup(enabled);
        setSettings(saved);
        settingsRef.current = saved;
      } catch (err) {
        notify(err instanceof Error ? err.message : String(err), "error");
      }
    },
    [notify],
  );

  const setThumbnail = useCallback(
    async (id: string, path: string) => {
      try {
        const dataUrl = await api.setCustomThumbnail(id, path);
        setThumbs((prev) => ({ ...prev, [id]: dataUrl }));
        notify("Thumbnail updated.", "success");
      } catch (err) {
        notify(err instanceof Error ? err.message : String(err), "error");
      }
    },
    [notify],
  );

  const clearThumbnail = useCallback(
    async (id: string) => {
      try {
        await api.clearCustomThumbnail(id);
        setThumbs((prev) => {
          const next = { ...prev };
          delete next[id];
          return next;
        });
        notify("Custom thumbnail removed.", "info");
      } catch (err) {
        notify(err instanceof Error ? err.message : String(err), "error");
      }
    },
    [notify],
  );

  const apps = useMemo(() => envelope?.catalogue.applications ?? [], [envelope]);
  const updates = useMemo(() => installed.filter((a) => a.update_available), [installed]);
  const appById = useCallback((id: string) => apps.find((a) => a.id === id), [apps]);
  const installedById = useCallback((id: string) => installed.find((a) => a.id === id), [installed]);

  const thumbUrl = useCallback(
    (app: AppEntry): string | null => {
      if (thumbs[app.id]) return thumbs[app.id]!;
      if (!app.thumbnail) return null;
      if (app.thumbnail.startsWith("https://")) return app.thumbnail;
      const base = envelope?.base_url ?? "https://cloudy-catalogue.pages.dev";
      return `${base.replace(/\/$/, "")}${app.thumbnail}`;
    },
    [thumbs, envelope?.base_url],
  );

  const value: StoreContextValue = {
    page,
    appId,
    navigate,
    envelope,
    apps,
    installed,
    updates,
    settings,
    info,
    thumbs,
    progress,
    refreshing,
    toasts,
    refreshCatalogue,
    refreshInstalled,
    install,
    cancel,
    uninstall,
    launch,
    saveSettings,
    setLaunchAtStartup,
    setThumbnail,
    clearThumbnail,
    notify,
    appById,
    installedById,
    thumbUrl,
  };

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreContextValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore must be used inside StoreProvider");
  return ctx;
}
