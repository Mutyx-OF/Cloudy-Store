import { ArrowRight, CircleCheck, RefreshCw } from "lucide-react";
import { useStore } from "../state/StoreContext";
import { Badge, Button, EmptyState, ProgressBar } from "../components/ui";
import { formatBytes } from "../lib/tauri";

export function Updates() {
  const { updates, installed, envelope, refreshing, refreshCatalogue, install, cancel, progress, navigate } = useStore();

  const active = updates.filter((u) => {
    const job = progress[u.id];
    return job && ["downloading", "verifying", "installing"].includes(job.phase);
  });

  const updateAll = () => {
    updates.forEach((u) => {
      const job = progress[u.id];
      if (!job) void install(u.id);
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white">Updates</h1>
          <p className="mt-1 text-xs text-muted">
            Installed versions are compared with the catalogue at{" "}
            {envelope?.source === "remote" ? "Cloudflare Pages" : "the saved copy"}. Checked{" "}
            {envelope?.fetched_at ? new Date(envelope.fetched_at).toLocaleString() : "not yet"}.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" icon={RefreshCw} onClick={() => void refreshCatalogue()} disabled={refreshing}>
            {refreshing ? "Checking…" : "Check again"}
          </Button>
          {updates.length > 0 && (
            <Button variant="primary" icon={RefreshCw} onClick={updateAll} disabled={active.length > 0}>
              Update all ({updates.length})
            </Button>
          )}
        </div>
      </div>

      {installed.length === 0 ? (
        <EmptyState
          icon={RefreshCw}
          title="Nothing installed yet"
          text="Install an application from Home. Cloudy Store then checks its version automatically."
        >
          <Button variant="primary" onClick={() => navigate("home")}>
            Browse applications
          </Button>
        </EmptyState>
      ) : updates.length === 0 ? (
        <EmptyState
          icon={CircleCheck}
          title="Everything is up to date"
          text={`All ${installed.length} installed application${installed.length === 1 ? " is" : "s are"} on the latest catalogue version.`}
        />
      ) : (
        <div className="space-y-3">
          {updates.map((row) => {
            const job = progress[row.id];
            const busy = job && ["downloading", "verifying", "installing"].includes(job.phase);
            const percent =
              job?.phase === "downloading" && job.total ? Math.min(100, Math.round((job.downloaded / job.total) * 100)) : null;
            return (
              <article key={row.id} className="glass rounded-card p-4">
                <div className="flex flex-wrap items-center gap-4">
                  <div className="min-w-[200px] flex-1">
                    <div className="flex items-center gap-2">
                      <h3 className="text-[15px] font-extrabold text-white">{row.name}</h3>
                      <Badge tone="amber">Update available</Badge>
                    </div>
                    <div className="mt-1.5 flex items-center gap-2 text-xs text-muted">
                      <span className="rounded-md border border-line bg-[rgba(8,25,56,0.6)] px-2 py-0.5 font-semibold">
                        v{row.version}
                      </span>
                      <ArrowRight size={13} aria-hidden="true" />
                      <span className="rounded-md border border-[rgba(125,180,255,0.5)] bg-[rgba(37,99,235,0.25)] px-2 py-0.5 font-semibold text-cloud-soft">
                        v{row.latest_version ?? "—"}
                      </span>
                    </div>
                  </div>
                  {busy ? (
                    <Button variant="secondary" onClick={() => void cancel(row.id)}>
                      Cancel
                    </Button>
                  ) : (
                    <Button variant="primary" icon={RefreshCw} onClick={() => void install(row.id)}>
                      Update
                    </Button>
                  )}
                </div>
                {busy && job && (
                  <div className="mt-3 space-y-1.5">
                    <ProgressBar value={job.downloaded} total={job.total} indeterminate={job.phase !== "downloading"} />
                    <div className="text-[11px] text-cloud-soft">
                      {job.phase === "downloading"
                        ? `${percent != null ? `${percent}% · ` : ""}${formatBytes(job.downloaded)} / ${formatBytes(job.total)}`
                        : job.phase === "verifying"
                          ? "Checking SHA-256 hash and signature…"
                          : "Installing update…"}
                    </div>
                  </div>
                )}
                {job?.phase === "error" && (
                  <div className="mt-3 rounded-md border border-[rgba(248,113,113,0.45)] bg-[rgba(248,113,113,0.1)] px-3 py-2 text-xs text-[#ffd6d6]">
                    {job.message ?? "The update failed."} The installed version was not changed.
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
