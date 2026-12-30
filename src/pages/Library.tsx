import { useState } from "react";
import { FolderOpen, LibraryBig, Play, RefreshCw, Trash2 } from "lucide-react";
import { useStore } from "../state/StoreContext";
import { Thumbnail } from "../components/Thumbnail";
import { Badge, Button, EmptyState, ProgressBar } from "../components/ui";
import { formatBytes } from "../lib/tauri";

export function Library() {
  const { installed, appById, navigate, launch, uninstall, install, progress } = useStore();
  const [confirmId, setConfirmId] = useState<string | null>(null);

  if (installed.length === 0) {
    return (
      <EmptyState
        icon={LibraryBig}
        title="Your library is empty"
        text="Applications you install from Cloudy Store appear here, with a Launch button and update status. No account is needed."
      >
        <Button variant="primary" onClick={() => navigate("home")}>
          Browse applications
        </Button>
      </EmptyState>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-white">My Library</h1>
        <p className="mt-1 text-xs text-muted">
          {installed.length} installed application{installed.length === 1 ? "" : "s"}. This list comes from the local
          database, so it works offline.
        </p>
      </div>

      {installed.map((row) => {
        const entry = appById(row.id);
        const job = progress[row.id];
        const busy = job && ["downloading", "verifying", "installing", "uninstalling"].includes(job.phase);
        const confirming = confirmId === row.id;
        return (
          <article key={row.id} className="glass flex flex-wrap items-center gap-4 rounded-card p-4">
            {entry ? (
              <button type="button" onClick={() => navigate("app", row.id)} className="overflow-hidden rounded-lg" aria-label={row.name}>
                <Thumbnail app={entry} className="h-[72px] w-[128px]" />
              </button>
            ) : (
              <div className="grid h-[72px] w-[128px] place-items-center rounded-lg bg-elevated text-lg font-extrabold text-cloud-soft">
                {row.name.slice(0, 2).toUpperCase()}
              </div>
            )}

            <div className="min-w-[200px] flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-[15px] font-extrabold text-white">{row.name}</h3>
                <span className="rounded-md border border-line bg-[rgba(8,25,56,0.6)] px-1.5 py-0.5 text-[11px] font-semibold text-cloud-soft">
                  v{row.version}
                </span>
                {row.update_available && <Badge tone="amber">Update available</Badge>}
                {!row.update_available && entry?.enabled && <Badge tone="green">Up to date</Badge>}
              </div>
              <div className="mt-1 break-all text-xs text-dim">{row.install_path}</div>
              <div className="mt-1 text-[11px] text-dim">
                {row.package_type.toUpperCase()} · installed {row.installed_at.slice(0, 10)}
                {row.update_available && row.latest_version ? ` · latest v${row.latest_version}` : ""}
              </div>
              {busy && job && (
                <div className="mt-2 max-w-md space-y-1">
                  <ProgressBar
                    value={job.downloaded}
                    total={job.total}
                    indeterminate={job.phase !== "downloading"}
                  />
                  <div className="text-[11px] text-cloud-soft">
                    {job.phase === "downloading"
                      ? `Downloading ${formatBytes(job.downloaded)}${job.total ? ` / ${formatBytes(job.total)}` : ""}`
                      : job.phase === "verifying"
                        ? "Checking file hash…"
                        : job.phase === "installing"
                          ? "Installing…"
                          : "Removing…"}
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button variant="launch" icon={Play} disabled={!!busy} onClick={() => void launch(row.id)}>
                Launch
              </Button>
              {row.update_available && (
                <Button variant="primary" icon={RefreshCw} disabled={!entry?.enabled || !!busy} onClick={() => void install(row.id)}>
                  Update
                </Button>
              )}
              {confirming ? (
                <>
                  <Button
                    variant="danger"
                    icon={Trash2}
                    disabled={!!busy}
                    onClick={() => {
                      setConfirmId(null);
                      void uninstall(row.id);
                    }}
                  >
                    Confirm uninstall
                  </Button>
                  <Button variant="ghost" onClick={() => setConfirmId(null)}>
                    Cancel
                  </Button>
                </>
              ) : (
                <Button variant="secondary" icon={Trash2} disabled={!!busy} onClick={() => setConfirmId(row.id)}>
                  Uninstall
                </Button>
              )}
              <span title="Managed by the installation manager" className="ml-1 text-dim">
                <FolderOpen size={15} aria-hidden="true" />
              </span>
            </div>
          </article>
        );
      })}
    </div>
  );
}
