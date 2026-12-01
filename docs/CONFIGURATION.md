# Configuration

Every setting is an environment variable. Copy `.env.example` to `.env` at the repository root and edit it. The API reads it through `process.env`; the frontend only sees variables prefixed with `VITE_` at build time.

## API

| Variable | Default | Description |
|---|---|---|
| `PUBLIC_DEMO` | unset | Set to `1` to clamp all limits for an instance exposed to other people |
| `HOST` | `0.0.0.0` | Address to bind |
| `PORT` | `3000` | API port |
| `CORS_ORIGIN` | `http://localhost:5173,http://localhost:4173,https://bhuwanjoshi-01.github.io` | Comma-separated browser origins allowed to call the API |
| `DATA_DIR` | `./data` | Root for `jobs/<id>/` work directories |
| `FILE_TTL_MS` | `3600000` | Milliseconds a finished file stays downloadable |
| `MAX_PLAYLIST_SIZE` | `1000` | Maximum entries accepted per job |
| `PROBE_MAX_ENTRIES` | `5000` | Maximum entries requested from YouTube when listing a playlist |
| `MAX_CONCURRENT_JOBS` | `2` | Parallel jobs |
| `TRACK_CONCURRENCY` | `2` | Parallel downloads inside one job |
| `CONVERT_CONCURRENCY` | `2` | Parallel ffmpeg conversions after all downloads finish |
| `RATE_LIMIT_PER_MINUTE` | `30` | Probe and job-start requests per IP per minute |
| `YTDLP_BIN` | `yt-dlp` | Downloader executable (name on `PATH` or absolute path) |
| `FFMPEG_BIN` | `ffmpeg` | Encoder executable; absolute paths are passed as `--ffmpeg-location` |
| `YTDLP_COOKIES_FILE` | unset | Optional Netscape-format cookies file for login-required sessions |
| `YTDLP_PLAYER_CLIENT` | yt-dlp default | Preferred YouTube client for downloads and probes, e.g. `tv_embedded`, `android_vr` |
| `YTDLP_FALLBACK_CLIENT` | `android` | Client tried automatically when the preferred stream returns HTTP 403; set empty to disable |

Numeric values fall back to the default when empty, non-numeric or zero or less.

## Frontend

| Variable | Default | Description |
|---|---|---|
| `VITE_API_URL` | empty in dev (Vite proxy), `http://localhost:3000` in a production build | Base URL for API requests. No trailing slash needed. |

Build with the variable set:

```bash
VITE_API_URL=https://api.example.com pnpm build
```

If it is left unset on a deployed static site, the browser will try `http://localhost:3000` and demo mode is the only working path. The UI labels demo mode clearly.

## Example `.env`

```dotenv
PORT=3000
CORS_ORIGIN=http://localhost:5173,https://bhuwanjoshi-01.github.io
DATA_DIR=./data
FILE_TTL_MS=3600000
MAX_PLAYLIST_SIZE=200
MAX_CONCURRENT_JOBS=2
RATE_LIMIT_PER_MINUTE=30
# YTDLP_COOKIES_FILE=/secrets/cookies.txt
# VITE_API_URL=https://api.example.com
```

`.env` is gitignored. `.env.example` is committed and contains placeholders only. No secret is ever written to a log or an event: `makeEvent` messages use source titles, file names, byte counts and short yt-dlp error lines only.

## Tuning notes

- A job runs in two phases: all downloads in parallel (`TRACK_CONCURRENCY`), then all MP3 conversions in parallel (`CONVERT_CONCURRENCY`). MP4 has no second conversion pass. The pool is bounded, so a 1000-track playlist uses the same number of processes as a 5-track one.
- Raise `MAX_CONCURRENT_JOBS` only if the host has disk I/O and bandwidth to spare. On a machine with little free RAM, keep it at `1` and keep both track/convert concurrency at `1` or `2`.
- `PROBE_MAX_ENTRIES` only controls metadata listing. The job cap is `MAX_PLAYLIST_SIZE`; a selection above it is rejected with a clear message instead of being silently cut off.
- Lower `FILE_TTL_MS` on a small disk. Finished files stay in `DATA_DIR/jobs/<id>/` until the sweeper removes them.
- If the API is behind a reverse proxy, make sure it forwards the client IP so `RATE_LIMIT_PER_MINUTE` is per visitor, not per proxy.
- `YTDLP_COOKIES_FILE` is opt-in. Treat the file as a credential: mount it read-only and never commit it.

### Public demo profile

`PUBLIC_DEMO=1` clamps the limits regardless of what the other variables say: at most 20 tracks per job, 50 probe entries, 1 concurrent job, 1 download worker, 1 convert worker, 10 requests per minute and a 15-minute file lifetime. The active caps are printed at startup. Copy `.env.demo.example` to `.env` to get a safe starting point. This profile is for someone who exposes their own instance; Tuneporter does not run a public instance for you.

### yt-dlp version

Use **yt-dlp 2026.8.19 or newer**. Older versions read only the first ~100 entries of a YouTube playlist, so a 475-video playlist appears as 100. The Docker image installs a compatible version; for a local run, upgrade with `python3 -m pip install -U yt-dlp` or install into a venv and point `YTDLP_BIN` at it.

### YouTube HTTP 403

YouTube sometimes returns `403 Forbidden` for the high-quality DASH streams while the progressive stream still works. Tuneporter retries once with `YTDLP_FALLBACK_CLIENT` (default `android`) and prints a warning in the terminal. That fallback may cap MP4 at 360p; MP3 is unaffected. To keep high resolutions, supply `YTDLP_COOKIES_FILE` from your own logged-in session, or set `YTDLP_PLAYER_CLIENT` to a client that works from your network. See [TROUBLESHOOTING.md](TROUBLESHOOTING.md).
