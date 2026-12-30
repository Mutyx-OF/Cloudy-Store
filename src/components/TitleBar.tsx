import { Minus, Square, X } from "lucide-react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import logoUrl from "../assets/cloudy-logo.png";

/** Custom title bar. The bar is the window drag region. */
export function TitleBar() {
  const win = getCurrentWindow();
  return (
    <header
      data-tauri-drag-region
      className="flex h-10 flex-none items-center justify-between border-b border-line-soft bg-sidebar pl-3 pr-1"
    >
      <div data-tauri-drag-region className="flex items-center gap-2 text-xs font-semibold text-muted">
        <img src={logoUrl} alt="" aria-hidden="true" className="h-5 w-5 object-contain" draggable={false} />
        <span data-tauri-drag-region>Cloudy Store</span>
      </div>
      <div className="flex items-center">
        <button
          type="button"
          aria-label="Minimize"
          onClick={() => void win.minimize()}
          className="flex h-9 w-11 items-center justify-center text-muted hover:bg-white/10 hover:text-text"
        >
          <Minus size={15} />
        </button>
        <button
          type="button"
          aria-label="Maximize"
          onClick={() => void win.toggleMaximize()}
          className="flex h-9 w-11 items-center justify-center text-muted hover:bg-white/10 hover:text-text"
        >
          <Square size={12} />
        </button>
        <button
          type="button"
          aria-label="Close"
          onClick={() => void win.close()}
          className="flex h-9 w-11 items-center justify-center text-muted hover:bg-red-500 hover:text-white"
        >
          <X size={16} />
        </button>
      </div>
    </header>
  );
}
