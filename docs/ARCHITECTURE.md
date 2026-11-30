# Architecture

Tuneporter is three small pieces with one shared contract package. The browser never downloads from YouTube; the API does all the work and streams progress back.

```
packages/shared   pure types + URL parser + format resolver + display helpers
       ▲                    ▲
       │                    │
  apps/web (React)     apps/api (Fastify)
  GitHub Pages         Docker / Node 22
```

## Packages

| Path | Role | Runtime deps |
|---|---|---|
| `packages/shared` | Contracts used by both apps. URL allowlist, quality options, byte/duration formatting. | none |
| `apps/api` | HTTP routes, job store, event bus, bounded queue, yt-dlp/ffmpeg worker, ZIP writer, file registry, CLI. | fastify, @fastify/cors, archiver |
| `apps/web` | React single page: probe, select, configure, live terminal, direct download. | react, framer-motion |

## Request lifecycle

1. **Probe.** `POST /api/probe` validates the URL with `parseYouTubeUrl`, rejects non-YouTube hosts, then runs `yt-dlp --dump-single-json --flat-playlist --skip-download --playlist-end N`. The result is a `ProbeResult` with stable entry ids.
2. **Create.** `POST /api/jobs` validates format/quality compatibility and the selection, creates a `Job` in `JobStore`, publishes `job.queued`, and pushes it to `JobQueue`.
3. **Run.** The queue handler runs `executeJob` with a bounded number of concurrent workers. The worker resolves the entries again (so a playlist cannot change between probe and download), then for each entry starts `yt-dlp`, parses progress lines, and emits events.
4. **Convert.** MP3 uses yt-dlp's `ExtractAudio` postprocessor with `libmp3lame`. MP4 uses a format selector with a height ceiling and `--merge-output-format mp4`.
5. **Archive.** Two or more outputs are streamed into a ZIP with `archiver`. One output is returned directly.
6. **Publish.** `FileRegistry` mints a random token, records an expiry, and returns a `JobResult`. `GET /api/files/:token` streams the file with `Content-Disposition: attachment`.

## Event bus

`EventBus` keeps a bounded replay buffer (400 events) per job and fans out to SSE listeners. A browser that reconnects mid-job sees the earlier lines again. A 15-second keepalive comment prevents proxy timeouts.

Event types, in order: `job.queued`, `worker.note`, `source.resolved`, `selection.accepted`, `download.start`, `download.progress`, `download.done`, `convert.start`, `convert.done`, `archive.add`, `archive.done`, `job.ready`, `job.error`.

The web client also polls `GET /api/jobs/:id` every 2.5 seconds as a safety net, so a dropped SSE connection cannot hide the final result.

## Storage and TTL

- Job metadata and event history: process memory (`Map`).
- Work files: `data/jobs/<jobId>/`, created with `mkdir -p`.
- Finished files: stay in the same directory and are addressed by token.
- A 60-second sweeper removes expired tokens, unlinks expired files, drops finished jobs and prunes rate-limit buckets.

Nothing is written outside `DATA_DIR`. There is no database.

## Concurrency and limits

`JobQueue` runs at most `MAX_CONCURRENT_JOBS` jobs at a time and keeps the rest pending in memory. Playlists are downloaded sequentially inside a job, with progress reported per track. Caps: `MAX_PLAYLIST_SIZE` entries, `RATE_LIMIT_PER_MINUTE` probes/job starts per IP, 1 MiB JSON body limit.

## Security boundaries

- `parseYouTubeUrl` accepts only `youtube.com`, `music.youtube.com`, `youtube-nocookie.com` and `youtu.be`; credentials in URLs, non-http schemes and oversized URLs are rejected.
- Entry URLs used by the worker are generated from validated 11-character video ids, not copied from untrusted metadata.
- Download filenames are sanitised before being used in ZIP entries and HTTP headers.
- Download tokens are 144-bit random values and expire; job ids are UUIDs.
- CORS is restricted to configured origins. The frontend makes no third-party requests.
- Tests inject a fake executor, so CI never starts yt-dlp or contacts YouTube.

## Why no Redis

A single-instance tool does not need a broker: the queue, event bus and token registry are simple in-memory structures with explicit cleanup. That keeps deployment to one container. Multi-instance persistence is a documented [roadmap](ROADMAP.md) item, not a hidden limitation.
