import { ArrowLeft, CloudDownload, Download, Play, RefreshCw, Trash2 } from "lucide-react";
import { useStore } from "../state/StoreContext";
import { Thumbnail } from "../components/Thumbnail";
import { Badge, Button, EmptyState, ProgressBar } from "../components/ui";
import { formatBytes } from "../lib/tauri";

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-line-soft py-2 last:border-b-0">
      <span className="text-xs text-dim">{label}</span>
      <span className="max-w-[65%] break-words text-right text-xs font-semibold text-faint">{value}</span>
    </div>
  );
}

export function AppDetails() {
  const { appId, appById, installedById, navigate, progress, install, cancel, uninstall, launch } = useStore();
  const app = appId ? appById(appId) : undefined;

  if (!app) {
    return (
      <div className="space-y-5">
        <Button variant="ghost" icon={ArrowLeft} onClick={() => navigate("home")}>
          Back to Home
        </Button>
        <EmptyState icon={CloudDownload} title="Application not found" text="This application is not in the loaded catalogue." />
      </div>
    );
  }

  const installed = installedById(app.id);
  const job = progress[app.id];
  const busy = job && ["downloading", "verifying", "installing", "uninstalling"].includes(job.phase);
  const failed = job?.phase === "error";
  const percent =
    job?.phase === "downloading" && job.total ? Math.min(100, Math.round((job.downloaded / job.total) * 100)) : null;
  const canInstall = app.enabled && app.download_url.startsWith("https://");

  return (
    <div className="space-y-5">
      <Button variant="ghost" icon={ArrowLeft} onClick={() => navigate("home")}>
        Back to Home
      </Button>

      <section className="glass overflow-hidden rounded-hero">
        <div className="grid gap-6 p-6 lg:grid-cols-[420px_1fr]">
          <div className="relative overflow-hidden rounded-card border border-line">
            <Thumbnail app={app} className="aspect-[16/10] w-full" />
            <div className="absolute left-3 top-3 flex gap-1.5">
              <Badge>{app.category}</Badge>
              {installed?.update_available && <Badge tone="amber">Update available</Badge>}
              {installed && !installed.update_available && <Badge tone="green">Installed</Badge>}
            </div>
          </div>

          <div className="flex min-w-0 flex-col">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
              <span className="rounded-md border border-line bg-[rgba(8,25,56,0.6)] px-2 py-0.5 font-semibold text-cloud-soft">
                v{installed?.version ?? app.version}
              </span>
              {installed && installed.version !== app.version && (
                <span className="text-dim">Installed version {installed.version}</span>
              )}
              <span>{app.installer_type.toUpperCase()} installer</span>
              <span>· {app.architecture}</span>
            </div>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-white">{app.name}</h1>
            <p className="mt-2 text-sm leading-relaxed text-muted">{app.description}</p>

            {/* Progress / error */}
            {busy && job && (
              <div className="mt-5 space-y-2 rounded-lg border border-line bg-[rgba(8,25,56,0.6)] p-3.5">
                {job.phase === "downloading" && (
                  <>
                    <div className="flex justify-between text-xs text-cloud-soft">
                      <span>{percent != null ? `Downloading ${percent}%` : "Downloading…"}</span>
                      <span>
                        {formatBytes(job.downloaded)} / {formatBytes(job.total ?? app.size_bytes)}
                      </span>
                    </div>
                    <ProgressBar value={job.downloaded} total={job.total} />
                  </>
                )}
                {job.phase === "verifying" && (
                  <>
                    <div className="text-xs text-cloud-soft">Checking SHA-256 hash and publisher signature…</div>
                    <ProgressBar value={0} total={null} indeterminate />
                  </>
                )}
                {job.phase === "installing" && (
                  <>
                    <div className="text-xs text-cloud-soft">Installing {app.name}…</div>
                    <ProgressBar value={0} total={null} indeterminate />
                  </>
                )}
                {job.phase === "uninstalling" && (
                  <div className="text-xs text-cloud-soft">Removing {app.name}…</div>
                )}
                {job.phase === "downloading" && (
                  <button type="button" onClick={() => void cancel(app.id)} className="text-xs font-semibold text-muted hover:text-white">
                    Cancel download
                  </button>
                )}
              </div>
            )}
            {failed && (
              <div className="mt-5 rounded-lg border border-[rgba(248,113,113,0.45)] bg-[rgba(248,113,113,0.1)] px-3.5 py-2.5 text-xs leading-relaxed text-[#ffd6d6]">
                {job?.message ?? "The operation failed."}
              </div>
            )}

            <div className="mt-6 flex flex-wrap gap-2">
              {installed && !busy && (
                <Button variant="launch" icon={Play} onClick={() => void launch(app.id)}>
                  Launch
                </Button>
              )}
              {!installed && !busy && (
                <Button variant="primary" icon={Download} disabled={!canInstall} onClick={() => void install(app.id)}>
                  {canInstall ? "Install" : "Not released yet"}
                </Button>
              )}
              {installed?.update_available && !busy && (
                <Button variant="primary" icon={RefreshCw} onClick={() => void install(app.id)}>
                  Update to {installed.latest_version ?? app.version}
                </Button>
              )}
              {installed && !busy && (
                <Button variant="danger" icon={Trash2} onClick={() => void uninstall(app.id)}>
                  Uninstall
                </Button>
              )}
              {(busy || failed) && !busy && installed && (
                <Button variant="primary" icon={Download} onClick={() => void install(app.id)}>
                  Retry
                </Button>
              )}
            </div>
            {!canInstall && !installed && (
              <p className="mt-2 text-xs text-dim">
                This application has no published release in the catalogue yet. It will appear here when its GitHub
                release is published.
              </p>
            )}
          </div>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <section className="glass rounded-card p-5">
          <h2 className="text-base font-extrabold tracking-tight text-white">Changelog</h2>
          <p className="mt-1 text-xs text-dim">Version {app.version}</p>
          <div className="mt-3 whitespace-pre-wrap text-[13px] leading-relaxed text-faint">
            {app.changelog.trim() || "No changelog text is listed for this release."}
          </div>
        </section>

        <section className="glass rounded-card p-5">
          <h2 className="text-base font-extrabold tracking-tight text-white">Details</h2>
          <div className="mt-2">
            <InfoRow label="Version" value={`${app.version} (${app.release_channel})`} />
            <InfoRow label="Category" value={app.category} />
            <InfoRow label="Package" value={`${app.installer_type.toUpperCase()} · ${app.architecture}`} />
            <InfoRow label="Package size" value={formatBytes(app.size_bytes)} />
            <InfoRow label="Minimum Windows" value={app.min_windows ? `Windows ${app.min_windows}` : "Windows 10"} />
            <InfoRow label="Publisher" value="Cloudy (MutyX)" />
            <InfoRow label="Repository" value={app.repository || "—"} />
            {installed && (
              <>
                <InfoRow label="Installed version" value={installed.version} />
                <InfoRow label="Installed on" value={installed.installed_at.slice(0, 10)} />
                <InfoRow label="Installed at" value={installed.install_path} />
              </>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
