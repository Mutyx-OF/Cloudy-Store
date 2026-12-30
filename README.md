# Cloudy Store

Cloudy Store is a Windows desktop store for Cloudy applications. Install Cloudy
Store once, then discover, install, launch, update and uninstall every Cloudy
app from one place. Built with Tauri 2, Rust and TypeScript (React + Vite),
styled in Cloud Blue.

## What works in this version (0.1.0)

- Cloud Blue interface: Home, App Details, My Library, Updates, Settings, Sign in.
- Catalogue loaded from Cloudflare Pages (`catalogue.json`), with a cached copy
  for offline use and a bundled fallback list of the four Cloudy apps.
- Custom thumbnails from the catalogue, plus local thumbnail upload per app in
  Settings (PNG, JPG, WebP) that overrides the hosted image.
- Local SQLite database (`%APPDATA%\com.mutyx.cloudystore\store.db`) of
  installed apps: id, name, version, path, date, package and hash.
- Installation manager in Rust: HTTPS download with live progress, cancel,
  resume of interrupted downloads, SHA-256 check, Authenticode signature check
  (PowerShell), and one adapter per package type (EXE, MSI, ZIP).
- Update detection: installed versions are compared with the catalogue
  (launch, background interval, or manual). Update, Update all, rollback-safe
  ZIP swap, DB stays on the old version when an install fails.
- Launch and uninstall managed apps. Uninstall refuses unsafe folders.
- Cloudy Store self-updater with the Tauri updater plugin (signed manifest).
- GitHub Actions: signed Store release, catalogue sync + Cloudflare Pages
  deploy, and a template workflow for each app repository.

Not done yet (needs your accounts, keys or assets):

- The other three app repositories (`Cloudy-Roblox-External`, `Cloudy-ELO-Ghost`,
  `Cloudy-Game-Launcher`) do not exist on GitHub yet. Their catalogue entries
  are `enabled: false` until they have a release. `cloudy-wallpaper-engine` is
  live and installs from the store with its real v0.1.0 installer.
- The Cloudflare Pages project `cloudy-catalogue` is not created yet. Deploy
  it from this repo (see below); until then the app uses cache/bundled list.
- Your custom thumbnails: upload them to `catalogue/images/` with the file
  names listed in `catalogue/images/README.md`. No artwork was generated.

## Development

Requirements: Node 20+, Rust (stable), Tauri prerequisites for Windows
(MSVC build tools, WebView2).

```bash
npm install
npm run tauri dev      # run the app in development
npm run typecheck      # TypeScript check
cd src-tauri && cargo test --lib   # Rust tests
npm run tauri build    # NSIS installer
```

## Project layout

```
src/                     React UI (pages, components, state, typed Tauri calls)
src-tauri/src/
  catalogue.rs           catalogue schema, validation, cache, bundled fallback
  settings.rs            settings file, path safety
  database.rs            SQLite installed-app database
  installer.rs           download, verify, EXE/MSI/ZIP adapters, launch, uninstall
  commands.rs            Tauri commands + install progress events
  version.rs             version compare (semver-like)
catalogue/               Cloudflare Pages root: catalogue.json, images/, banners/
scripts/sync-catalogue.mjs  updates catalogue.json from GitHub Releases
.github/workflows/       signed Store release + catalogue deploy
templates/               release workflow to copy into each app repository
.signing/                local signing key (git-ignored, never commit)
```

## Catalogue and Cloudflare Pages

The app fetches `https://cloudy-catalogue.pages.dev/catalogue.json`. You can
change the URL in Settings. Thumbnails are resolved against the same origin.

Create the Pages project once (free plan):

1. Push this repository to GitHub as `Mutyx-OF/Cloudy-Store`.
2. Cloudflare dashboard > Workers & Pages > Create > Pages > Direct Upload, or
   use Wrangler: `npx wrangler pages project create cloudy-catalogue --production-branch main`.
3. Add repository secrets `CLOUDFLARE_API_TOKEN` (Pages: Edit) and
   `CLOUDFLARE_ACCOUNT_ID`.
4. Run the "Sync and deploy Cloudy catalogue" workflow (it also runs on a
   6-hour schedule and when the catalogue changes).

`catalogue.json` schema fields per application: `id`, `name`, `version`,
`description`, `category`, `thumbnail`, `download_url`, `sha256`, `changelog`,
`enabled`, `repository`, `architecture`, `installer_type` (`exe`/`msi`/`zip`),
`release_channel`, `size_bytes`, `min_windows`, `install_dir`, `launch_exe`,
`silent_args`, `uninstaller`, `uninstall_args`, `require_signature`.

Automated flow for a new app release:

1. Push a version tag in the app repository (use `templates/app-release-workflow.yml`).
2. The app workflow publishes the release, writes `sha256.txt`, and calls
   Cloudy-Store `repository_dispatch` (`catalogue-sync`).
3. Cloudy Store's workflow runs `scripts/sync-catalogue.mjs`, which reads the
   latest release, hashes the asset, updates `catalogue.json`, commits it, and
   deploys `catalogue/` to Cloudflare Pages.

Manual run: `node scripts/sync-catalogue.mjs` (add `--dry-run` to preview).

## Cloudy Store self-updates

- Signing key pair generated with `npx tauri signer generate`.
- Public key is in `src-tauri/tauri.conf.json` under `plugins.updater.pubkey`.
- Private key is in `.signing/cloudy-store.key` on this PC (git-ignored). Move
  it to GitHub secrets and keep a safe backup; if it is lost, signed Store
  updates cannot be produced.
- Repository secrets needed by `release-store.yml`:
  - `TAURI_SIGNING_PRIVATE_KEY` (contents of `cloudy-store.key`)
  - `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` (empty for this key)
- Create a tag `v0.1.0` on `Mutyx-OF/Cloudy-Store`. The workflow builds with
  the signing key, creates the NSIS installer, `.sig` files and `latest.json`,
  and publishes them to the GitHub Release. Installed stores read
  `.../releases/latest/download/latest.json`.

## Security rules

- Catalogue entries are data. The backend only accepts `https://` downloads,
  validates 64-character SHA-256, limits installer types to exe/msi/zip, rejects
  `..` in paths and refuses unsafe delete targets.
- Installed apps under `%LOCALAPPDATA%\Programs\Cloudy` by default (no admin
  needed). You can set `C:\Program Files\Cloudy` in Settings; installers that
  need admin rights show the normal Windows prompt.
- EXE installers run with their silent arguments (`/S` by default). If an
  installer uses a different silent switch, set `silent_args` in the catalogue.
- Signing keys never go into the repository. Signing and deploy credentials
  live in GitHub Actions secrets.
