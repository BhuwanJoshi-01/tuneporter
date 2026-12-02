# Self-hosting

There is no official public instance. Tuneporter is source you run yourself: the frontend is published to GitHub Pages, and the API runs on your own machine or server. That keeps the cost at zero for the maintainer and avoids one public downloader being abused by strangers.

## What you need

- Node 22+ and pnpm for local development, **or** Docker for a server
- `yt-dlp` **2026.8.19 or newer** — older versions only see the first ~100 videos of a playlist
- `ffmpeg`
- Outbound access to YouTube

## Run locally (recommended for most people)

```bash
git clone https://github.com/BhuwanJoshi-01/tuneporter.git
cd tuneporter
pnpm install
pnpm run cli -- --help          # verifies yt-dlp/ffmpeg are usable
pnpm dev                        # API :3000, web :5173 (Vite proxies /api)
```

Open <http://localhost:5173>. The **Demo mode** button in the header works with no API at all, so you can preview the interface before installing anything.

If port `3000` is taken on your machine, use the configurable dev proxy:

```bash
API_PROXY_TARGET=http://localhost:3100 pnpm --filter @tuneporter/api dev
API_PROXY_TARGET=http://localhost:3100 pnpm --filter @tuneporter/web dev --port 5175
PORT=3100 pnpm --filter @tuneporter/api dev   # in the first terminal
```

## Run the API with Docker

```bash
docker compose up -d --build
curl http://localhost:3000/api/health
```

The image includes Node 22, ffmpeg and a recent yt-dlp. Finished files and the state snapshot live in `./data`; the cache of already downloaded tracks lives in `./data/cache`. Back up or delete that directory as needed.

## Publish your own frontend

The static site can be hosted on GitHub Pages, Cloudflare Pages, Netlify — anywhere that serves files.

```bash
VITE_API_URL=https://your-api.example.com pnpm build
# publish apps/web/dist
```

Then add the site's exact origin to the API's `CORS_ORIGIN`, separated by commas if there are several:

```dotenv
CORS_ORIGIN=https://your-user.github.io,http://localhost:5173
```

Without `VITE_API_URL`, a deployed site falls back to `http://localhost:3000` and only demo mode works. This is deliberate: the source does not ship with someone else's API hardcoded.

## Keep it free and safe

- **Do not expose the API publicly by default.** Put it behind a VPN, a reverse proxy with authentication, or firewall rules for your own devices.
- If you do expose it, copy `.env.demo.example` to `.env` and set `PUBLIC_DEMO=1`. This clamps the playlist cap to 20, rate limits to 10 requests/minute, keeps one download and one convert worker, and shortens file lifetime to 15 minutes. The API prints the active caps at startup.
- Use a real `CORS_ORIGIN`, not `*`.
- `YTDLP_COOKIES_FILE` is optional and is a credential. Never commit a cookies file.
- See [LEGAL.md](LEGAL.md) for intended use: personal archives only, no bypass of paywalls, age gates or DRM, and respect for copyright and YouTube's terms.

## Where data goes

| Path | Contents |
|---|---|
| `data/state.json` | Job states, terminal history, download tokens |
| `data/jobs/<id>/` | Active work files and finished files |
| `data/cache/` | Reusable raw streams and converted tracks, keyed by video id, format and quality |

The cache means re-running a playlist or resuming a failed job never downloads the same track twice. Delete `data/cache` to reclaim disk space; the app will simply download those tracks again next time.

## Updating

```bash
git pull origin main
pnpm install --frozen-lockfile
pnpm typecheck && pnpm test && pnpm build
# restart the API process
```

In Docker: `docker compose up -d --build`. Updating the yt-dlp version matters most — YouTube's delivery rules change often.

## Social preview

A 1280×640 PNG is included at `docs/images/social-banner.png` (source SVG alongside it). If you fork the project, upload it under your fork's **Settings → Social preview** so links show the banner.

## Troubleshooting

See [TROUBLESHOOTING.md](TROUBLESHOOTING.md). If a fresh clone fails to list playlists with more than ~100 videos, upgrade yt-dlp to 2026.8.19 or newer.
