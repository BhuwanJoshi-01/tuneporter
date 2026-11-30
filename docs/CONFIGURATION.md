# Configuration

Every setting is an environment variable. Copy `.env.example` to `.env` at the repository root and edit it. The API reads it through `process.env`; the frontend only sees variables prefixed with `VITE_` at build time.

## API

| Variable | Default | Description |
|---|---|---|
| `HOST` | `0.0.0.0` | Address to bind |
| `PORT` | `3000` | API port |
| `CORS_ORIGIN` | `http://localhost:5173,http://localhost:4173,https://bhuwanjoshi-01.github.io` | Comma-separated browser origins allowed to call the API |
| `DATA_DIR` | `./data` | Root for `jobs/<id>/` work directories |
| `FILE_TTL_MS` | `3600000` | Milliseconds a finished file stays downloadable |
| `MAX_PLAYLIST_SIZE` | `200` | Maximum entries accepted per job |
| `MAX_CONCURRENT_JOBS` | `2` | Parallel jobs |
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

- Raise `MAX_CONCURRENT_JOBS` only if the host has disk I/O and bandwidth to spare. Each job runs its own yt-dlp and ffmpeg processes.
- Lower `FILE_TTL_MS` on a small disk. Finished files stay in `DATA_DIR/jobs/<id>/` until the sweeper removes them.
- If the API is behind a reverse proxy, make sure it forwards the client IP so `RATE_LIMIT_PER_MINUTE` is per visitor, not per proxy.
- `YTDLP_COOKIES_FILE` is opt-in. Treat the file as a credential: mount it read-only and never commit it.

### YouTube HTTP 403

YouTube sometimes returns `403 Forbidden` for the high-quality DASH streams while the progressive stream still works. Tuneporter retries once with `YTDLP_FALLBACK_CLIENT` (default `android`) and prints a warning in the terminal. That fallback may cap MP4 at 360p; MP3 is unaffected. To keep high resolutions, supply `YTDLP_COOKIES_FILE` from your own logged-in session, or set `YTDLP_PLAYER_CLIENT` to a client that works from your network. See [TROUBLESHOOTING.md](TROUBLESHOOTING.md).
