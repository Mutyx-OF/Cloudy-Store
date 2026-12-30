import { Sidebar } from "./components/Sidebar";
import { TitleBar } from "./components/TitleBar";
import { useStore } from "./state/StoreContext";
import { Home } from "./pages/Home";
import { AppDetails } from "./pages/AppDetails";
import { Library } from "./pages/Library";
import { Updates } from "./pages/Updates";
import { SettingsPage } from "./pages/Settings";
import { SignIn } from "./pages/SignIn";
import { CircleAlert, CircleCheck, Info } from "lucide-react";

function Toasts() {
  const { toasts } = useStore();
  if (!toasts.length) return null;
  return (
    <div className="pointer-events-none fixed bottom-5 right-5 z-50 flex w-[340px] flex-col gap-2">
      {toasts.map((toast) => {
        const Icon = toast.kind === "error" ? CircleAlert : toast.kind === "success" ? CircleCheck : Info;
        return (
          <div
            key={toast.id}
            className={`toast-enter pointer-events-auto flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-[13px] shadow-card ${
              toast.kind === "error"
                ? "border-[rgba(248,113,113,0.45)] bg-[#2a1118] text-[#ffd6d6]"
                : "border-[rgba(125,180,255,0.35)] bg-[#0c244d] text-text"
            }`}
          >
            <Icon
              size={16}
              className={`mt-0.5 flex-none ${toast.kind === "error" ? "text-danger" : toast.kind === "success" ? "text-success" : "text-sky"}`}
              aria-hidden="true"
            />
            <span className="flex-1 leading-snug">{toast.text}</span>
          </div>
        );
      })}
    </div>
  );
}

export default function App() {
  const { page, settings } = useStore();

  return (
    <div
      className={`flex h-full flex-col bg-shell text-text ${
        settings?.glass_effects === false ? "glass-off" : ""
      }`}
    >
      <TitleBar />
      <div className="flex min-h-0 flex-1">
        <Sidebar />
        <main className="cloud-backdrop min-w-0 flex-1 overflow-y-auto">
          <div key={page} className="page-enter mx-auto max-w-[1180px] px-8 py-7">
            {page === "home" && <Home />}
            {page === "app" && <AppDetails />}
            {page === "library" && <Library />}
            {page === "updates" && <Updates />}
            {page === "settings" && <SettingsPage />}
            {page === "signin" && <SignIn />}
          </div>
        </main>
      </div>
      <Toasts />
    </div>
  );
}
