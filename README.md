# Tuneporter

**Your YouTube playlists, as local MP3 or MP4 files. No ads, no tracking, no account.**

![Tuneporter: a YouTube playlist becomes a live terminal log and a direct MP3 or MP4 download](docs/images/hero.svg)

Paste a YouTube video or playlist link, choose the tracks you want, pick MP3 or MP4, and watch the server work in a live terminal before downloading the result directly. Playlists arrive as a ZIP; single videos arrive as one file. There are no ads, no cookies, no analytics and no sign-in.

[![CI](https://github.com/BhuwanJoshi-01/tuneporter/actions/workflows/ci.yml/badge.svg)](https://github.com/BhuwanJoshi-01/tuneporter/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Website](https://img.shields.io/badge/website-live-1e1e24.svg)](https://bhuwanjoshi-01.github.io/tuneporter/)

**Website:** <https://bhuwanjoshi-01.github.io/tuneporter/>

```bash
git clone https://github.com/BhuwanJoshi-01/tuneporter.git
cd tuneporter
pnpm install && pnpm dev
```

> Tuneporter is for personal archives of content you have the right to download. It does not bypass paywalls, age gates, DRM or regional restrictions. See [intended use](docs/LEGAL.md).

## Features

- **Videos and playlists.** A watch, shorts, embed, youtu.be or playlist link is accepted. The whole playlist is listed before anything is downloaded.
- **Select what matters.** Download every track or tick only the ones you want. Selection is by video id, so duplicates in a playlist are handled correctly.
- **MP3 or MP4, both ways.** MP3 at 128/192/320 kbps, MP4 at 360p/720p/1080p. Both formats work for single videos and for playlists.
- **ZIP for playlists.** More than one track is packed into a streaming ZIP archive with numbered, filesystem-safe names. A single track downloads as one file.
- **Two-phase parallel pipeline.** All tracks download first in a bounded pool, then MP3 conversion runs in a second bounded pool. Long playlists are fast without spawning hundreds of processes.
- **A real terminal, not a fake animation.** Every line comes from the worker over Server-Sent Events: resolving, fetching, progress, codec, ZIP, ready. Reconnecting replays the log.
- **Refresh- and restart-safe.** The browser restores its session after a refresh, and the API persists jobs, logs and download tokens to `DATA_DIR/state.json`. A job interrupted by a restart is re-queued automatically and shown as resuming.
- **Idempotent downloads.** Every finished track is cached under `DATA_DIR/cache` by video id, format and quality. Re-running a playlist, or resuming a failed job, skips everything already on disk. A failed job can be resumed from the UI or `POST /api/jobs/:id/resume`.
- **Beautiful loading states.** Skeleton track lists while probing, a live progress bar, and a terminal with timestamps, level colours and a copy-log button.
- **No ads, no tracking.** No external fonts, no thumbnails from third parties, no cookies, no analytics, no accounts. The only network call is to your own API.
- **Demo mode.** The static site can show the whole flow without a backend. It is labelled as a simulation and produces no files.
- **A CLI too.** `probe`, `download` and `health` commands share the exact same worker as the web app. See [docs/CLI.md](docs/CLI.md).
- **Small and auditable.** Pure TypeScript helpers with discriminated unions, offline tests with a stubbed downloader, and no runtime network access in the test suite.

## Quick start

Needs Node 22+, pnpm, `yt-dlp` and `ffmpeg` on `PATH`.

```bash
git clone https://github.com/BhuwanJoshi-01/tuneporter.git
cd tuneporter
pnpm install
pnpm dev                 # API on :3000, web on :5173 with /api proxied
```

Open <http://localhost:5173>. Use **Demo mode** in the header if you only want to see the interface.

To run just the API in Docker:

```bash
docker compose up -d --build
curl http://localhost:3000/api/health
```

To point a deployed static site at a remote API, build with `VITE_API_URL`:

```bash
VITE_API_URL=https://api.example.com pnpm build
```

## Usage

1. Paste a YouTube link and press **Analyze link**.
2. Review the track list. Use **Select all** or tick individual tracks.
3. Choose **MP3** or **MP4**, then a quality.
4. Press **Start download** and watch the terminal.
5. When it says **Ready to download**, click the direct download button.

The same flow from the command line:

```bash
pnpm cli probe https://www.youtube.com/playlist?list=PL...
pnpm cli download https://youtu.be/dQw4w9WgXcQ --format mp3 --quality 320k --out ./music
pnpm cli download https://www.youtube.com/playlist?list=PL... --format mp4 --quality 720p
pnpm cli health --api http://localhost:3000
```

## Supported inputs and outputs

| Input | MP3 | MP4 | Delivery |
|---|---|---|---|
| Single video (`watch`, `shorts`, `embed`, `youtu.be`) | 128 / 192 / 320 kbps | 360p / 720p / 1080p | one file |
| Playlist (`/playlist?list=`, or a watch link with `list=`) | 128 / 192 / 320 kbps | 360p / 720p / 1080p | ZIP of numbered files |
| Partial playlist selection | yes | yes | one file or ZIP |

Auto-generated recommendation, mix and channel-upload lists are deliberately rejected. See [docs/FORMATS.md](docs/FORMATS.md).

## API

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/health` | Liveness and queue counts |
| `POST` | `/api/probe` | `{ url }` → playlist or video metadata |
| `POST` | `/api/jobs` | `{ sourceUrl, entryIds, format, quality }` → `{ id }` |
| `GET` | `/api/jobs/:id` | Current job state and result |
| `GET` | `/api/jobs/:id/events` | SSE stream of worker events, with replay |
| `GET` | `/api/files/:token` | Stream the finished file, with an expiring token |

Full request and response examples: [docs/API.md](docs/API.md).

## How it works

```
 Browser (GitHub Pages or Vite)          Fastify API                    Worker
 ────────────────────────────────        ─────────────────              ─────────────────
 POST /api/probe ─────────────────────▶  parse + host allowlist
                                         yt-dlp --flat-playlist ─────▶ YouTube metadata
                                         tracks [] ◀───────────────────

 POST /api/jobs ──────────────────────▶  JobStore + bounded queue
 GET  /api/jobs/:id/events ◀──────────── EventBus ◀── download.start / progress / done
                                         │             convert.start / done
                                         │             archive.add / done
                                         ▼
                                    yt-dlp → ffmpeg → streaming ZIP
                                         │
 GET  /api/files/:token ◀─────────────── data/jobs/<id>/   (expires after 1 hour)
```

The frontend never talks to YouTube. The API never accepts a local path or an arbitrary URL; only allowlisted YouTube hosts are parsed. Details in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Configuration

All settings are environment variables. Defaults are safe for local use.

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `3000` | API port |
| `HOST` | `0.0.0.0` | Bind address |
| `CORS_ORIGIN` | localhost + Pages | Comma-separated allowed browser origins |
| `DATA_DIR` | `./data` | Where jobs and finished files live |
| `FILE_TTL_MS` | `3600000` | How long a finished file stays downloadable |
| `MAX_PLAYLIST_SIZE` | `1000` | Track cap per job |
| `PROBE_MAX_ENTRIES` | `5000` | Metadata entries requested from YouTube |
| `MAX_CONCURRENT_JOBS` | `2` | Parallel jobs |
| `TRACK_CONCURRENCY` | `2` | Parallel downloads inside a job |
| `CONVERT_CONCURRENCY` | `2` | Parallel MP3 conversions after downloads |
| `RATE_LIMIT_PER_MINUTE` | `30` | Probes and job starts per IP per minute |
| `YTDLP_BIN` / `FFMPEG_BIN` | from `PATH` | Executable locations |
| `YTDLP_COOKIES_FILE` | unset | Optional Netscape cookies file for restricted sessions |
| `YTDLP_PLAYER_CLIENT` | yt-dlp default | Preferred YouTube client for downloads |
| `YTDLP_FALLBACK_CLIENT` | `android` | Client used when a stream returns HTTP 403 |
| `VITE_API_URL` | dev proxy | API base URL baked into the static frontend |

Full table: [docs/CONFIGURATION.md](docs/CONFIGURATION.md). Deployment: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Testing

```bash
pnpm typecheck     # strict TypeScript across all workspaces
pnpm test          # Vitest, fully offline: yt-dlp is stubbed
pnpm --filter @tuneporter/web e2e   # Playwright, demo flow against the built site
```

No test contacts YouTube. The worker takes an injectable executor, so tests feed it fake lines and fake files instead of starting real processes. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Hosting and sharing

**There is no official public instance.** The frontend is free on GitHub Pages, but the API needs a real process for yt-dlp and ffmpeg, so everyone runs their own. That keeps this project free for the maintainer and avoids one public downloader being abused.

See [docs/SELF-HOSTING.md](docs/SELF-HOSTING.md) for local development, Docker, publishing your own static site, and wiring up CORS. If you choose to expose your own instance to other people, set `PUBLIC_DEMO=1` (see `.env.demo.example`): it clamps playlists to 20 tracks, rate limits to 10 req/min, uses one worker, and expires files in 15 minutes. Even then, personal use only — see [docs/LEGAL.md](docs/LEGAL.md).

## Documentation

- [Architecture](docs/ARCHITECTURE.md) — components, event lifecycle, storage and limits
- [API reference](docs/API.md) — every endpoint with examples
- [CLI](docs/CLI.md) — probe, download and health commands
- [FAQ](docs/FAQ.md) — answers about hosting, files, privacy and limits
- [Formats](docs/FORMATS.md) — what MP3 and MP4 mean here, and how ZIPs are named
- [Configuration](docs/CONFIGURATION.md) — every environment variable
- [Self-hosting](docs/SELF-HOSTING.md) — run it yourself, publish your own frontend, keep it free
- [Deployment](docs/DEPLOYMENT.md) — Docker, GitHub Pages, CORS and reverse proxy
- [Troubleshooting](docs/TROUBLESHOOTING.md) — the failures people actually hit
- [Intended use](docs/LEGAL.md) — what this is and is not for
- [Roadmap](docs/ROADMAP.md) — what comes next

## Limitations / out of scope

- **One instance, one API.** Jobs, events and tokens are snapshotted to `DATA_DIR/state.json` and restored on restart; an interrupted job is re-queued from the beginning. Multi-instance Redis persistence is on the [roadmap](docs/ROADMAP.md).
- **No authentication or multi-user quotas.** There is a per-IP rate limit only. Put the API behind a reverse proxy if it is public.
- **YouTube can change.** Login-required, age-restricted, member-only or region-blocked videos may need `YTDLP_COOKIES_FILE`; Tuneporter does not attempt to defeat those checks.
- **No editing, metadata tagging or album art.** The output is the audio or video stream, numbered for playlist order.
- **Files expire.** Finished downloads are removed after `FILE_TTL_MS` and links stop working.
- **Not a YouTube downloader for the public internet.** It is a self-hosted tool for your own use, not a service open to strangers.

## Credits

Built on [yt-dlp](https://github.com/yt-dlp/yt-dlp) and [ffmpeg](https://ffmpeg.org/). Tuneporter is not affiliated with or endorsed by YouTube or Google.

## License

MIT. See [LICENSE](LICENSE).
