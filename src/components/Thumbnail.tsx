import { useEffect, useState } from "react";
import type { AppEntry } from "../lib/types";
import { useStore } from "../state/StoreContext";

interface ThumbnailProps {
  app: AppEntry;
  className?: string;
}

function initials(name: string): string {
  const words = name
    .replace(/cloudy/i, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const letters = (words.length ? words : [name]).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "");
  return letters.join("") || "C";
}

/**
 * Shows the catalogue thumbnail (or a custom thumbnail the user picked).
 * If the image cannot load, a cloud-blue tile with the app initials shows.
 */
export function Thumbnail({ app, className = "" }: ThumbnailProps) {
  const { thumbUrl } = useStore();
  const src = thumbUrl(app);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={`grid place-items-center bg-[radial-gradient(120%_120%_at_0%_0%,#2563eb_0%,#0b2a63_45%,#071a3d_100%)] ${className}`}
        aria-label={app.name}
      >
        <span className="text-2xl font-extrabold tracking-tight text-white/90">{initials(app.name)}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={`${app.name} thumbnail`}
      draggable={false}
      loading="lazy"
      onError={() => setFailed(true)}
      className={`bg-[#081c40] object-cover ${className}`}
    />
  );
}
