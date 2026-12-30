# Cloudy Store thumbnails

Put your own custom thumbnails in this folder. Cloudy Store loads them from
Cloudflare Pages (`https://cloudy-catalogue.pages.dev/images/<file>`), so
replacing an image does not need a new Cloudy Store release.

Use these exact file names:

| Application | File |
| --- | --- |
| Cloudy Roblox External | `roblox.png` |
| ELO Ghost | `elo-ghost.png` |
| Cloudy Game Launcher | `game-launcher.png` |
| Cloudy Wallpaper Engine | `wallpaper-engine.png` |

Notes:

- PNG, JPG or WebP work. Change the matching `thumbnail` path in `catalogue.json` if you use another extension.
- Recommended size: 1280 x 720 (16:9) or 1200 x 750 (16:10).
- Until an image exists, Cloudy Store shows a Cloud Blue tile with the app initials.
- You can also upload a local thumbnail per application in Cloudy Store under Settings > Thumbnails. Local images override the Cloudflare image on that PC.
- `banners/cloudy-banner.png` is reserved for the store banner.
