# FAQ

## Is this a public YouTube downloader?

No. It is a self-hosted tool for your own use. You run the API on your own machine or server and point your own static site at it. There is no hosted instance, no account system and no public queue. See [intended use](LEGAL.md).

## Why is there no backend on GitHub Actions?

GitHub Actions runs short, ephemeral CI jobs. It has no persistent HTTP endpoint, cannot stream a long-lived job log to a browser, and is not meant to serve user traffic. Tuneporter uses Actions for exactly what it is good at: typechecking, tests, builds, releases and publishing the static frontend. The API runs in one Node process or Docker container.

## What happens if I refresh the page or restart the API?

The browser saves the active job id and the whole selection in `localStorage`. On refresh it re-fetches the job, restores the screen and reconnects the SSE stream, which replays the terminal history. The API snapshots jobs, event logs and file tokens to `DATA_DIR/state.json`; on restart it restores them and re-queues any job that was still running, with a `worker.note` line saying it is resuming. The job keeps the same id and the same download link.

A killed process cannot resume mid-file, so an interrupted job starts again from track one. Everything else — parameters, history and the finished-file token — survives.

## What if a track fails in the middle of a playlist?

The job stops with an error and shows a **Resume · skip already downloaded tracks** button. Pressing it re-queues the same job; every track already on disk (including the 135 files left by an interrupted run) is imported into `DATA_DIR/cache`, so only the missing tracks are downloaded. Re-pasting the same playlist and pressing Start does the same thing.

A 403 on one track is usually YouTube rate limiting. Resume after a short pause rather than restarting the whole playlist.

## Can I download a playlist as separate MP3 files?

Yes. Choose MP3 and press start. Any selection with more than one track is packed into a ZIP with numbered files. A single track is delivered as one MP3.

## Can I download a playlist as MP4 files?

Yes. Choose MP4 and a resolution. Each selected video is merged into an `.mp4`, and multiple videos are packed into a ZIP.

## What happens to my files after downloading?

They stay in `DATA_DIR/jobs/<id>/` until `FILE_TTL_MS` elapses (one hour by default), then the sweeper deletes the file and invalidates the token. A restart of the API also invalidates all outstanding links.

## Do you store my links or history?

Only in memory for the lifetime of the job. There is no database, no account and no persistent history. Job metadata and event logs disappear when the TTL passes or the process exits.

## Does the website load thumbnails or fonts from third parties?

No. Thumbnail URLs are part of the probe API response for API clients, but the web interface does not request them. Fonts are system/local. The browser only calls your configured API.

## What if YouTube changes and yt-dlp stops working?

Update yt-dlp in the container or on the host. The project documents the binaries as configurable. Some content may require your own cookies; that is opt-in and never committed.

## Can I use this from a terminal?

Yes. `pnpm cli probe <url>` prints metadata and `pnpm cli download <url> --format mp3 --quality 192k --out ./music` downloads directly. See [CLI.md](CLI.md).

## How many tracks can one job handle?

Up to `MAX_PLAYLIST_SIZE`, 200 by default. Tracks are downloaded sequentially inside one job; several jobs can run in parallel up to `MAX_CONCURRENT_JOBS`.

## Why does demo mode exist?

The published site is static and has no API configured by default. Demo mode lets you see the full interface and terminal without a server. It is labelled as a simulation everywhere it appears and never produces a downloadable file.

## How do I point the site at my API?

Build the frontend with `VITE_API_URL=https://your-api.example.com pnpm build`, or set the same value as a repository variable so the Pages workflow picks it up. Add your site's origin to the API's `CORS_ORIGIN`. See [DEPLOYMENT.md](DEPLOYMENT.md).
