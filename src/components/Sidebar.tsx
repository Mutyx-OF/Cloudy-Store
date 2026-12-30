import type { LucideIcon } from "lucide-react";
import { House, LibraryBig, RefreshCw, Settings as SettingsIcon, UserRound, Wifi, WifiOff } from "lucide-react";
import { useStore } from "../state/StoreContext";
import type { PageId } from "../lib/types";
import logoUrl from "../assets/cloudy-logo.png";

interface NavItem {
  id: PageId;
  label: string;
  icon: LucideIcon;
}

const NAV_ITEMS: NavItem[] = [
  { id: "home", label: "Home", icon: House },
  { id: "library", label: "My Library", icon: LibraryBig },
  { id: "updates", label: "Updates", icon: RefreshCw },
  { id: "settings", label: "Settings", icon: SettingsIcon },
];

const SOURCE_LABEL: Record<string, string> = {
  remote: "Cloudflare catalogue",
  cache: "Cached catalogue",
  builtin: "Bundled list",
};

export function Sidebar() {
  const { page, navigate, installed, updates, envelope, info, thumbs } = useStore();
  const online = envelope?.online ?? false;

  const badge = (id: PageId): number => {
    if (id === "library") return installed.length;
    if (id === "updates") return updates.length;
    return 0;
  };

  return (
    <aside className="flex w-[232px] flex-none flex-col border-r border-line-soft bg-[linear-gradient(180deg,rgba(12,34,74,0.6),rgba(5,15,36,0.95))] px-3.5 py-[18px]">
      <div className="flex items-center gap-2.5 px-1.5 pb-6">
        <div className="grid h-11 w-11 flex-none place-items-center rounded-xl border border-[rgba(125,180,255,0.28)] bg-[linear-gradient(135deg,#1d4ed8,#38bdf8)] shadow-[0_6px_20px_rgba(37,99,235,0.45)]">
          <img src={logoUrl} alt="" aria-hidden="true" className="h-9 w-9 object-contain" />
        </div>
        <div className="leading-tight">
          <div className="text-base font-extrabold tracking-tight text-white">Cloudy</div>
          <div className="text-xs text-cloud-soft">Store</div>
        </div>
      </div>

      <nav className="flex flex-col gap-1" aria-label="Main navigation">
        {NAV_ITEMS.map((item) => {
          const active = page === item.id || (item.id === "home" && page === "app");
          const Icon = item.icon;
          const count = badge(item.id);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigate(item.id)}
              aria-current={active ? "page" : undefined}
              className={`flex h-10 items-center gap-3 rounded-md border px-3 text-left text-[13px] font-semibold transition-colors ${
                active
                  ? "border-[rgba(125,180,255,0.45)] bg-[linear-gradient(90deg,rgba(37,99,235,0.34),rgba(56,189,248,0.12))] text-white"
                  : "border-transparent text-faint hover:bg-white/5"
              }`}
            >
              <Icon
                size={18}
                strokeWidth={1.8}
                className={active ? "text-sky-soft" : "text-dim"}
                aria-hidden="true"
              />
              <span className="flex-1">{item.label}</span>
              {count > 0 && (
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    item.id === "updates" ? "bg-sky text-[#04203a]" : "bg-white/10 text-cloud-soft"
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <button
        type="button"
        onClick={() => navigate("signin")}
        className={`mt-4 flex h-10 items-center gap-3 rounded-md border px-3 text-left text-[13px] font-semibold transition-colors ${
          page === "signin"
            ? "border-[rgba(125,180,255,0.45)] bg-[rgba(37,99,235,0.25)] text-white"
            : "border-line text-faint hover:bg-white/5"
        }`}
      >
        <UserRound size={18} strokeWidth={1.8} className={page === "signin" ? "text-sky-soft" : "text-dim"} />
        Sign in
        <span className="ml-auto text-[10px] font-semibold uppercase tracking-wide text-dim">Optional</span>
      </button>

      <div className="mt-auto space-y-2 px-2 text-xs leading-relaxed text-dim">
        <div className="flex items-center gap-2">
          {online ? (
            <Wifi size={14} className="text-success" aria-hidden="true" />
          ) : (
            <WifiOff size={14} className="text-warning" aria-hidden="true" />
          )}
          <span className={online ? "text-success" : "text-warning"}>
            {online ? "Online" : "Offline"}
          </span>
          <span className="text-dim">· {SOURCE_LABEL[envelope?.source ?? "builtin"] ?? ""}</span>
        </div>
        <div>{Object.keys(thumbs).length} custom thumbnail(s)</div>
        <div>Cloudy Store {info?.version ?? "…"}</div>
      </div>
    </aside>
  );
}
