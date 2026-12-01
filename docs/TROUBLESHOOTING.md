# Troubleshooting

Start with the browser terminal: it shows the real error from the worker, not a generic message. Then use the checks below.

## "Only youtube.com ... links are supported"

The URL parser rejects hosts outside its allowlist. Use a full YouTube link. Short links from other services, redirects and search URLs are not resolved. Credentials in URLs (`https://user:pass@youtube.com/...`) are also rejected.

## "No video or playlist found"

Some links do not contain a video id: channel pages, home feeds, search results and `watch` links without `v=`. Open the video or playlist and copy its address bar URL.

Auto-generated mixes (`list=RD…`), recommendation lists and channel uploads (`list=UU…`) are deliberately rejected because they are not stable playlists.

## "Could not read YouTube metadata"

yt-dlp ran but returned no usable JSON. Common causes:

- The video or playlist is private, deleted or region-blocked.
- The network blocks YouTube from the machine running the API.
- yt-dlp is outdated. Update it: `python3 -m pip install -U yt-dlp`.

Test the downloader directly:

```bash
yt-dlp --dump-single-json --flat-playlist --skip-download '<url>' | head -c 500
```

## "ERROR: unable to download video data: HTTP Error 403: Forbidden"

This is a YouTube delivery restriction, not a bug in your link. YouTube frequently blocks unauthenticated DASH streams (the higher-quality audio/video formats) from some networks and IP ranges. The progressive stream usually still works.

What Tuneporter does automatically:

1. It attempts the preferred client (yt-dlp's default, or `YTDLP_PLAYER_CLIENT` if set).
2. If that stream returns 403, it prints `HTTP 403 from the preferred stream · retrying with a compatible YouTube client` in the terminal and retries with `YTDLP_FALLBACK_CLIENT` (`android` by default).
3. If the retry succeeds, it prints a second warning: MP4 may be capped at 360p. MP3 quality is unaffected.

If you need the original resolution, do one of these:

- **Supply your own cookies.** Export a Netscape-format `cookies.txt` from a browser where you are signed in to YouTube, mount it read-only, and set `YTDLP_COOKIES_FILE`. Treat that file as a credential: never commit it.
- **Choose another client.** Set `YTDLP_PLAYER_CLIENT` to a client that works from your network, for example `tv_embedded`. Test it first:

  ```bash
  yt-dlp --no-playlist --no-warnings -F \
    --extractor-args 'youtube:player_client=tv_embedded' '<url>'
  ```

- **Update yt-dlp.** YouTube changes its delivery rules often. `python3 -m pip install -U yt-dlp` inside the container image, or rebuild the image (`docker compose up -d --build`).

If both attempts fail with 403, the IP is likely being rate limited. Wait a while, reduce `MAX_CONCURRENT_JOBS`, or run the API from a different network. Tuneporter does not bypass paywalls, age gates or access controls.

## The playlist shows fewer tracks than expected

YouTube serves playlists in pages of about 100 entries. Older yt-dlp versions only read the first page, so a 475-video playlist appears as exactly 100 videos — even though the metadata reports `playlist_count: 475`. This was a yt-dlp bug, fixed in **2026.8.19** (upstream issue #16943 / PR #16948).

Tuneporter's probe asks for up to `PROBE_MAX_ENTRIES` (5000) and the job cap is `MAX_PLAYLIST_SIZE` (1000), so neither of those is the 100 you are seeing. Check your version and the real count:

```bash
yt-dlp --version
yt-dlp --flat-playlist --dump-single-json --playlist-end 5000 '<playlist-url>' |
  python3 -c 'import sys,json; d=json.load(sys.stdin); print(d.get("playlist_count"), len(d.get("entries") or []))'
```

The two numbers should match. If they don't, upgrade yt-dlp:

```bash
python3 -m pip install -U yt-dlp          # system install
# or, for the project-local install:
/home/bhuwan/tuneporter/.venv/bin/pip install -U yt-dlp
```

The Docker image installs `yt-dlp>=2026.8.19`, so rebuilding (`docker compose up -d --build`) also fixes it. Restart the API after upgrading — it resolves `yt-dlp` from `PATH` when a job starts.

The UI now also shows a clear error if a selection exceeds `MAX_PLAYLIST_SIZE` rather than silently cutting it off.

## "Video unavailable" or sign-in errors

Tuneporter does not bypass age gates, member-only content, paywalls or DRM. If you have legitimate access, you can supply your own cookies:

```dotenv
YTDLP_COOKIES_FILE=/secrets/cookies.txt
```

Mount the file read-only and never commit it. It is a credential.

## The terminal stops at 0%

The API connects to the browser over SSE. If a proxy buffers responses, events arrive late or not at all. See the nginx configuration in [DEPLOYMENT.md](DEPLOYMENT.md) — `proxy_buffering off` is required. The client also polls job state every 2.5 seconds, so the result should still appear even if the stream is broken.

## "This download has expired"

Files are removed after `FILE_TTL_MS` (one hour by default) or on API restart. Start a new job. To keep files longer, raise the TTL and give the container more disk:

```dotenv
FILE_TTL_MS=10800000
```

## CORS error in the browser console

The Pages origin is not in `CORS_ORIGIN`. Add the exact origin (scheme, host and port) and restart the API. Wildcards are not used on purpose.

## "Is the API running?"

That message means the frontend could not reach the API. In development, make sure `pnpm dev` started both apps, or run `pnpm dev:api` and `pnpm dev:web` in two terminals. On a deployed site, check `VITE_API_URL` in the built bundle and `GET /api/health` on the API host.

## Jobs never start

Check queue counts in `GET /api/health`. If `active` stays at the `MAX_CONCURRENT_JOBS` limit, earlier jobs are still running. If `pending` grows, the workers are failing; look at the job's `job.error` event.

## Rate limited

`RATE_LIMIT_PER_MINUTE` applies to probes and job starts per IP. Wait for the `Retry-After` interval, or raise the limit for a trusted local network. Behind a reverse proxy, forward `X-Forwarded-For` so the limit applies per visitor.

## No MP3 file was produced

ffmpeg must be installed and reachable. Verify:

```bash
ffmpeg -version
yt-dlp --version
pnpm cli download '<url>' --format mp3 --quality 192k --out /tmp/tp-test
```

If `FFMPEG_BIN` is an absolute path, the worker passes it to yt-dlp as `--ffmpeg-location`.

## Playwright tests fail locally

Install the browser once:

```bash
pnpm --filter @tuneporter/web exec playwright install chromium
```

The e2e test uses demo mode only and never needs the API or the network.

## Tests pass but `docker compose up` fails

The image needs outbound network access to install packages at build time and to reach YouTube at run time. Check the Docker daemon's network and proxy settings. Finished files need a writable `./data` directory.
