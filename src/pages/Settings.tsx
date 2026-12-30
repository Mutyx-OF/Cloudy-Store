import { useEffect, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { check } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { CloudDownload, FolderOpen, ImageUp, RefreshCw, RotateCcw, Save } from "lucide-react";
import { useStore } from "../state/StoreContext";
import { Thumbnail } from "../components/Thumbnail";
import { Button, Toggle } from "../components/ui";
import type { Settings } from "../lib/types";

function Row({ title, text, children }: { title: string; text?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-line-soft py-3 last:border-b-0">
      <div className="min-w-0">
        <div className="text-[13px] font-semibold text-text">{title}</div>
        {text && <div className="mt-0.5 text-xs text-muted">{text}</div>}
      </div>
      <div className="flex flex-none items-center gap-2">{children}</div>
    </div>
  );
}

function Panel({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <section className="glass rounded-card p-5">
      <h2 className="text-base font-extrabold tracking-tight text-white">{title}</h2>
      {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

export function SettingsPage() {
  const {
    settings,
    apps,
    info,
    envelope,
    refreshing,
    refreshCatalogue,
    saveSettings,
    setLaunchAtStartup,
    setThumbnail,
    clearThumbnail,
    notify,
  } = useStore();
  const [draft, setDraft] = useState<Settings | null>(settings);
  const [saving, setSaving] = useState(false);
  const [updateStatus, setUpdateStatus] = useState<string>("");
  const [checkingStore, setCheckingStore] = useState(false);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  if (!draft) {
    return <div className="skeleton h-64 rounded-card" />;
  }

  const dirty = settings ? JSON.stringify(draft) !== JSON.stringify(settings) : false;
  const patch = (part: Partial<Settings>) => setDraft((prev) => (prev ? { ...prev, ...part } : prev));

  const pickFolder = async (field: "download_location" | "install_location") => {
    const picked = await open({ directory: true, multiple: false, defaultPath: draft[field] || undefined });
    if (typeof picked === "string") patch({ [field]: picked } as Partial<Settings>);
  };

  const save = async () => {
    setSaving(true);
    try {
      await saveSettings(draft);
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), "error");
    } finally {
      setSaving(false);
    }
  };

  const pickThumbnail = async (appId: string) => {
    const picked = await open({
      multiple: false,
      directory: false,
      filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "webp"] }],
    });
    if (typeof picked === "string") await setThumbnail(appId, picked);
  };

  const checkStoreUpdate = async () => {
    setCheckingStore(true);
    setUpdateStatus("Checking GitHub Releases for a new Cloudy Store version…");
    try {
      const update = await check();
      if (!update) {
        setUpdateStatus("Cloudy Store is up to date.");
        return;
      }
      setUpdateStatus(`Version ${update.version} is available. Downloading signed update…`);
      await update.downloadAndInstall((event) => {
        if (event.event === "Finished") setUpdateStatus("Update installed. Restarting Cloudy Store…");
      });
      await relaunch();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setUpdateStatus(`Store update check failed: ${message}`);
    } finally {
      setCheckingStore(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white">Settings</h1>
          <p className="mt-1 text-xs text-muted">Catalogue, folders, updates, appearance and thumbnails.</p>
        </div>
        <Button variant="primary" icon={Save} onClick={() => void save()} disabled={!dirty || saving}>
          {saving ? "Saving…" : dirty ? "Save changes" : "Saved"}
        </Button>
      </div>

      <Panel
        title="Catalogue"
        subtitle="catalogue.json and thumbnails are hosted on Cloudflare Pages. Replace the images there; no store release is needed."
      >
        <label className="mb-1 block text-xs font-semibold text-muted" htmlFor="catalogue-url">
          Catalogue URL
        </label>
        <div className="flex gap-2">
          <input
            id="catalogue-url"
            value={draft.catalogue_url}
            onChange={(e) => patch({ catalogue_url: e.target.value })}
            className="h-9 flex-1 rounded-md border border-line bg-[rgba(8,25,56,0.7)] px-3 text-xs text-text focus:border-primary-line focus:outline-none"
            placeholder="https://cloudy-catalogue.pages.dev/catalogue.json"
            spellCheck={false}
          />
          <Button variant="secondary" icon={RefreshCw} onClick={() => void refreshCatalogue()} disabled={refreshing}>
            {refreshing ? "Loading…" : "Reload"}
          </Button>
        </div>
        <div className="mt-2 text-xs text-dim">
          Source: {envelope?.source ?? "—"}
          {envelope?.fetched_at ? ` · updated ${new Date(envelope.fetched_at).toLocaleString()}` : ""}
          {envelope?.error ? ` · ${envelope.error}` : ""}
        </div>
      </Panel>

      <Panel title="Folders" subtitle="Downloads are kept here for reinstall and repair. Applications install under the installation folder.">
        <Row title="Download location">
          <input
            value={draft.download_location}
            onChange={(e) => patch({ download_location: e.target.value })}
            className="h-9 w-[340px] rounded-md border border-line bg-[rgba(8,25,56,0.7)] px-3 text-xs text-text focus:border-primary-line focus:outline-none"
            spellCheck={false}
          />
          <Button variant="secondary" icon={FolderOpen} onClick={() => void pickFolder("download_location")}>
            Browse
          </Button>
        </Row>
        <Row title="Installation location">
          <input
            value={draft.install_location}
            onChange={(e) => patch({ install_location: e.target.value })}
            className="h-9 w-[340px] rounded-md border border-line bg-[rgba(8,25,56,0.7)] px-3 text-xs text-text focus:border-primary-line focus:outline-none"
            spellCheck={false}
          />
          <Button variant="secondary" icon={FolderOpen} onClick={() => void pickFolder("install_location")}>
            Browse
          </Button>
        </Row>
      </Panel>

      <Panel title="Updates and startup">
        <Row title="Check for app updates on launch" text="Fetch the catalogue when Cloudy Store starts.">
          <Toggle
            label="Check for app updates on launch"
            checked={draft.check_updates_on_launch}
            onChange={(v) => patch({ check_updates_on_launch: v })}
          />
        </Row>
        <Row title="Background update check" text="Ask Cloudflare Pages for a newer catalogue while the store is open.">
          <select
            value={draft.background_check_interval_mins}
            onChange={(e) => patch({ background_check_interval_mins: Number(e.target.value) })}
            className="h-9 rounded-md border border-line bg-[rgba(8,25,56,0.7)] px-2.5 text-xs text-text focus:border-primary-line focus:outline-none"
          >
            <option value={0}>Off</option>
            <option value={15}>Every 15 minutes</option>
            <option value={30}>Every 30 minutes</option>
            <option value={60}>Every hour</option>
            <option value={180}>Every 3 hours</option>
          </select>
        </Row>
        <Row title="Launch at Windows startup" text="Start Cloudy Store when you sign in to Windows.">
          <Toggle
            label="Launch at Windows startup"
            checked={settings?.launch_at_startup ?? false}
            onChange={(v) => void setLaunchAtStartup(v)}
          />
        </Row>
        <Row title="Require trusted publisher signatures" text="Reject installers that are not signed by a trusted publisher, even when their SHA-256 hash is correct.">
          <Toggle
            label="Require trusted publisher signatures"
            checked={draft.require_signatures}
            onChange={(v) => patch({ require_signatures: v })}
          />
        </Row>
      </Panel>

      <Panel title="Appearance" subtitle="Cloud Blue is the store theme: deep navy, cloud blue and light blue.">
        <Row title="Soft glass effects" text="Glass panels use a light blur and gradient. Turn off for a flat, faster look.">
          <Toggle
            label="Soft glass effects"
            checked={draft.glass_effects}
            onChange={(v) => patch({ glass_effects: v })}
          />
        </Row>
      </Panel>

      <Panel
        title="Thumbnails"
        subtitle="Upload your own images for each application. They are saved locally and replace the Cloudflare image. Use PNG, JPG or WebP."
      >
        <div className="grid gap-3 md:grid-cols-2">
          {apps.map((app) => (
            <div key={app.id} className="flex items-center gap-3 rounded-lg border border-line bg-[rgba(8,25,56,0.5)] p-3">
              <Thumbnail app={app} className="h-[54px] w-[96px] rounded-md" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-semibold text-text">{app.name}</div>
                <div className="truncate text-[11px] text-dim">{app.thumbnail}</div>
              </div>
              <Button variant="secondary" icon={ImageUp} onClick={() => void pickThumbnail(app.id)}>
                Upload
              </Button>
              <Button variant="ghost" icon={RotateCcw} onClick={() => void clearThumbnail(app.id)} aria-label={`Reset ${app.name} thumbnail`} />
            </div>
          ))}
        </div>
      </Panel>

      <Panel
        title="Cloudy Store updates"
        subtitle="Cloudy Store updates itself with the signed Tauri updater, separate from the application catalogue."
      >
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="secondary" icon={CloudDownload} onClick={() => void checkStoreUpdate()} disabled={checkingStore}>
            {checkingStore ? "Checking…" : "Check for Store updates"}
          </Button>
          <span className="text-xs text-muted">{updateStatus || `Installed version: ${info?.version ?? "…"}`}</span>
        </div>
      </Panel>

      <Panel title="About Cloudy Store">
        <div className="grid gap-2 text-xs text-muted sm:grid-cols-2">
          <div>
            <span className="text-dim">Version:</span> {info?.version ?? "…"}
          </div>
          <div>
            <span className="text-dim">Developer:</span> Cloudy (MutyX)
          </div>
          <div>
            <span className="text-dim">Platform:</span> Windows 10 / 11 ({info?.arch ?? "x64"})
          </div>
          <div>
            <span className="text-dim">Catalogue host:</span> Cloudflare Pages
          </div>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-muted">
          Cloudy Store is a free desktop store for Cloudy applications. The catalogue is treated as data only: every
          download must use HTTPS, match its SHA-256 hash, and pass the publisher signature check when required.
        </p>
      </Panel>
    </div>
  );
}
