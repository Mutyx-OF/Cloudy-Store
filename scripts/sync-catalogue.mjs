#!/usr/bin/env node
/**
 * Updates catalogue/catalogue.json from the latest GitHub Releases of the
 * Cloudy application repositories.
 *
 * For every entry with a repository and an existing latest release it:
 *   1. reads the release tag (version) and body (changelog),
 *   2. picks the release asset (.exe, .msi or .zip),
 *   3. downloads the asset and calculates its SHA-256,
 *   4. writes version, download_url, sha256, size_bytes and changelog.
 *
 * Manual fields (description, category, thumbnail, install_dir, launch_exe,
 * silent_args, uninstaller) are kept exactly as written in the catalogue.
 *
 * Usage: node scripts/sync-catalogue.mjs [--dry-run]
 * Env:   GITHUB_TOKEN (optional; avoids rate limits)
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cataloguePath = path.join(root, "catalogue", "catalogue.json");
const dryRun = process.argv.includes("--dry-run");
const token = process.env.GITHUB_TOKEN || "";
const headers = {
  Accept: "application/vnd.github+json",
  "User-Agent": "cloudy-catalogue-sync",
  ...(token ? { Authorization: `Bearer ${token}` } : {}),
};

function repoPath(repository) {
  const match = /github\.com\/([^/]+)\/([^/#?]+)/i.exec(repository || "");
  return match ? `${match[1]}/${match[2].replace(/\.git$/, "")}` : null;
}

function installerType(name) {
  const lower = name.toLowerCase();
  if (lower.endsWith(".msi")) return "msi";
  if (lower.endsWith(".zip")) return "zip";
  return "exe";
}

async function sha256OfUrl(url) {
  const response = await fetch(url, { headers: { "User-Agent": "cloudy-catalogue-sync" }, redirect: "follow" });
  if (!response.ok) throw new Error(`download failed: ${response.status}`);
  const hash = createHash("sha256");
  let size = 0;
  for await (const chunk of response.body) {
    hash.update(chunk);
    size += chunk.length;
  }
  return { sha256: hash.digest("hex"), size };
}

const catalogue = JSON.parse(readFileSync(cataloguePath, "utf8"));
let changed = false;

for (const app of catalogue.applications) {
  const repo = repoPath(app.repository);
  if (!repo) {
    console.log(`- ${app.id}: no GitHub repository set, skipped`);
    continue;
  }
  const releaseUrl = `https://api.github.com/repos/${repo}/releases/latest`;
  const response = await fetch(releaseUrl, { headers });
  if (response.status === 404) {
    console.log(`- ${app.id}: ${repo} has no published release yet`);
    continue;
  }
  if (!response.ok) {
    throw new Error(`${app.id}: GitHub answered ${response.status} for ${releaseUrl}`);
  }
  const release = await response.json();
  if (release.draft || release.prerelease) {
    console.log(`- ${app.id}: latest release is a draft or pre-release, skipped`);
    continue;
  }
  const assets = (release.assets || []).filter((a) => /\.(exe|msi|zip)$/i.test(a.name));
  if (assets.length === 0) {
    console.log(`- ${app.id}: release ${release.tag_name} has no .exe, .msi or .zip asset`);
    continue;
  }
  // Prefer an installer over a zip when both exist.
  assets.sort((a, b) => {
    const rank = (n) => (n.toLowerCase().endsWith(".zip") ? 1 : 0);
    return rank(a.name) - rank(b.name);
  });
  const asset = assets[0];
  const version = String(release.tag_name).replace(/^v/i, "");
  const checksumAsset = (release.assets || []).find((a) => /^sha256(s|sums)?\.txt$/i.test(a.name));
  let sha256 = null;
  let size = asset.size;

  if (checksumAsset) {
    const text = await (await fetch(checksumAsset.browser_download_url, { redirect: "follow" })).text();
    const line = text.split(/\r?\n/).find((l) => l.includes(asset.name));
    if (line && /^[0-9a-f]{64}/i.test(line.trim())) {
      sha256 = line.trim().slice(0, 64).toLowerCase();
    }
  }
  if (!sha256) {
    const result = await sha256OfUrl(asset.browser_download_url);
    sha256 = result.sha256;
    size = result.size;
  }

  const next = {
    version,
    download_url: asset.browser_download_url,
    sha256,
    size_bytes: size,
    installer_type: installerType(asset.name),
    enabled: true,
    changelog: (release.body || "").trim() || app.changelog || "Initial release.",
  };
  const before = JSON.stringify({
    version: app.version,
    download_url: app.download_url,
    sha256: app.sha256,
    size_bytes: app.size_bytes,
    installer_type: app.installer_type,
    enabled: app.enabled,
    changelog: app.changelog,
  });
  const after = JSON.stringify({
    version: next.version,
    download_url: next.download_url,
    sha256: next.sha256,
    size_bytes: next.size_bytes,
    installer_type: next.installer_type,
    enabled: next.enabled,
    changelog: next.changelog,
  });
  if (before !== after) {
    Object.assign(app, next);
    changed = true;
    console.log(`~ ${app.id}: ${version} (${asset.name}, ${size} bytes, sha256 ${sha256.slice(0, 12)}…)`);
  } else {
    console.log(`= ${app.id}: already at ${version}`);
  }
}

if (changed) {
  catalogue.updated_at = new Date().toISOString();
  if (dryRun) {
    console.log("Dry run: catalogue.json would change.");
  } else {
    writeFileSync(cataloguePath, `${JSON.stringify(catalogue, null, 2)}\n`, "utf8");
    console.log("catalogue.json updated.");
  }
} else {
  console.log("No catalogue changes.");
}
