import { useMemo, useState } from "react";
import { ArrowRight, CloudDownload, Download, Play, Search, Sparkles, TriangleAlert } from "lucide-react";
import { useStore } from "../state/StoreContext";
import { Thumbnail } from "../components/Thumbnail";
import { Badge, Button, EmptyState, ProgressBar, SectionTitle } from "../components/ui";
import type { AppEntry } from "../lib/types";

function AppCard({ app }: { app: AppEntry }) {
  const { navigate, installedById, progress, install, launch, cancel } = useStore();
  const installed = installedById(app.id);
  const job = progress[app.id];
  const busy = job && ["downloading", "verifying", "installing"].includes(job.phase);
  const percent =
    job?.phase === "downloading" && job.total ? Math.min(100, Math.round((job.downloaded / job.total) * 100)) : null;

  return (
    <article className="glass card-lift flex flex-col overflow-hidden rounded-card">
      <button
        type="button"
        onClick={() => navigate("app", app.id)}
        className="relative block w-full overflow-hidden text-left"
        aria-label={`Open ${app.name}`}
      >
        <Thumbnail app={app} className="aspect-[16/9] w-full" />
        <div className="absolute left-3 top-3 flex gap-1.5">
          <Badge>{app.category}</Badge>
          {installed?.update_available && <Badge tone="amber">Update</Badge>}
          {!app.enabled && <Badge tone="gray">Coming soon</Badge>}
        </div>
      </button>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-[15px] font-extrabold tracking-tight text-white">{app.name}</h3>
          <span className="flex-none rounded-md border border-line bg-[rgba(8,25,56,0.6)] px-1.5 py-0.5 text-[11px] font-semibold text-cloud-soft">
            v{installed?.version ?? app.version}
          </span>
        </div>
        <p className="line-clamp-2 min-h-[36px] text-xs leading-relaxed text-muted">{app.description}</p>

        {busy && (
          <div className="space-y-1.5">
            <ProgressBar value={job.downloaded} total={job.total} indeterminate={job.phase !== "downloading"} />
            <div className="flex items-center justify-between text-[11px] text-cloud-soft">
              <span>
                {job.phase === "downloading" && percent != null
                  ? `Downloading ${percent}%`
                  : job.phase === "verifying"
                    ? "Checking file hash…"
                    : "Installing…"}
              </span>
              <button type="button" onClick={() => void cancel(app.id)} className="font-semibold text-muted hover:text-white">
                Cancel
              </button>
            </div>
          </div>
        )}

        <div className="mt-auto flex items-center gap-2 pt-1">
          {busy ? (
            <Button variant="secondary" icon={CloudDownload} className="flex-1" disabled>
              Working…
            </Button>
          ) : installed ? (
            <Button variant="launch" icon={Play} className="flex-1" onClick={() => void launch(app.id)}>
              Launch
            </Button>
          ) : (
            <Button
              variant="primary"
              icon={Download}
              className="flex-1"
              disabled={!app.enabled}
              onClick={() => void install(app.id)}
            >
              {app.enabled ? "Install" : "Not released"}
            </Button>
          )}
          <Button variant="secondary" icon={ArrowRight} onClick={() => navigate("app", app.id)} aria-label={`Details for ${app.name}`} />
        </div>
      </div>
    </article>
  );
}

export function Home() {
  const { apps, installed, updates, envelope, refreshing, refreshCatalogue, navigate } = useStore();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");

  const categories = useMemo(() => {
    const set = new Set<string>();
    apps.forEach((a) => set.add(a.category));
    return ["All", ...Array.from(set).sort()];
  }, [apps]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return apps.filter((app) => {
      if (category !== "All" && app.category !== category) return false;
      if (!q) return true;
      return (
        app.name.toLowerCase().includes(q) ||
        app.description.toLowerCase().includes(q) ||
        app.category.toLowerCase().includes(q)
      );
    });
  }, [apps, query, category]);

  const featured = filtered.slice(0, 3);
  const rest = filtered.slice(3);
  const cacheNotice = envelope?.error && envelope.source !== "remote";

  return (
    <div className="space-y-7">
      {/* Hero */}
      <section className="glass relative overflow-hidden rounded-hero p-7">
        <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-[radial-gradient(circle,rgba(56,189,248,0.35),transparent_65%)]" />
        <div className="pointer-events-none absolute -bottom-28 left-1/3 h-64 w-64 rounded-full bg-[radial-gradient(circle,rgba(37,99,235,0.38),transparent_65%)]" />
        <div className="relative flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-xl">
            <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-[rgba(125,180,255,0.35)] bg-[rgba(37,99,235,0.18)] px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-cloud-soft">
              <Sparkles size={12} aria-hidden="true" /> Cloud Blue
            </div>
            <h1 className="text-3xl font-extrabold leading-tight tracking-tight text-white">
              Everything Cloudy, in one place.
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              Install, launch and update every Cloudy application from one small store. Install Cloudy Store once;
              it keeps the rest current.
            </p>
          </div>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => navigate("library")}>
              My Library ({installed.length})
            </Button>
            <Button variant="primary" onClick={() => navigate("updates")}>
              Updates ({updates.length})
            </Button>
          </div>
        </div>
        <div className="relative mt-6 flex flex-wrap gap-2 text-xs text-muted">
          <span className="rounded-md border border-line bg-[rgba(8,25,56,0.55)] px-2.5 py-1">
            {apps.length} application{apps.length === 1 ? "" : "s"}
          </span>
          <span className="rounded-md border border-line bg-[rgba(8,25,56,0.55)] px-2.5 py-1">
            {installed.length} installed
          </span>
          <span className="rounded-md border border-line bg-[rgba(8,25,56,0.55)] px-2.5 py-1">
            {updates.length} update{updates.length === 1 ? "" : "s"} available
          </span>
          <span className="rounded-md border border-line bg-[rgba(8,25,56,0.55)] px-2.5 py-1">
            {envelope?.source === "remote"
              ? "Catalogue live from Cloudflare Pages"
              : envelope?.source === "cache"
                ? "Catalogue from cache"
                : "Bundled catalogue"}
          </span>
        </div>
      </section>

      {cacheNotice && (
        <div className="flex items-start gap-2.5 rounded-lg border border-[rgba(251,191,36,0.4)] bg-[rgba(251,191,36,0.1)] px-4 py-3 text-[13px] text-[#ffe7b0]">
          <TriangleAlert size={16} className="mt-0.5 flex-none text-warning" aria-hidden="true" />
          <div className="flex-1">
            {envelope?.online ? "The catalogue could not be used. " : "You are offline. "}
            {envelope?.source === "cache"
              ? "Showing the last saved catalogue. Installed applications still launch."
              : "Showing the bundled application list."}{" "}
            <span className="text-muted">{envelope?.error}</span>
          </div>
          <Button variant="ghost" onClick={() => void refreshCatalogue()} disabled={refreshing}>
            {refreshing ? "Retrying…" : "Retry"}
          </Button>
        </div>
      )}

      {/* Search and categories */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[260px] flex-1">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-dim" aria-hidden="true" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search applications by name or description"
            className="h-10 w-full rounded-md border border-line bg-[rgba(8,25,56,0.7)] pl-9 pr-3 text-[13px] text-text placeholder:text-dim focus:border-primary-line focus:outline-none"
            aria-label="Search applications"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`h-8 rounded-full border px-3.5 text-xs font-semibold ${
                category === cat
                  ? "border-[rgba(125,180,255,0.55)] bg-[rgba(37,99,235,0.3)] text-white"
                  : "border-line bg-[rgba(8,25,56,0.5)] text-muted hover:bg-white/5"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState icon={Search} title="No applications found" text={`Nothing matches “${query}”. Try another name or category.`} />
      ) : (
        <>
          <section>
            <SectionTitle title="Featured" subtitle="Applications from the Cloudy catalogue." />
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {featured.map((app) => (
                <AppCard key={app.id} app={app} />
              ))}
            </div>
          </section>

          {rest.length > 0 && (
            <section>
              <SectionTitle title="More applications" subtitle="Recommended and recently updated Cloudy apps." />
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                {rest.map((app) => (
                  <AppCard key={app.id} app={app} />
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
