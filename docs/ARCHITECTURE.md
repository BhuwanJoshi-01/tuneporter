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
3. **Run.** The queue handler runs `executeJob`. The worker resolves the entries again (so a playlist cannot change between probe and download), then downloads all selected entries in a bounded parallel pool, parsing progress and emitting both per-track and overall percentages.
4. **Convert.** Only after every download has finished does a second bounded pool run `ffmpeg` with `libmp3lame` for MP3. MP4 was already muxed by yt-dlp during download with `--merge-output-format mp4`, so it skips this phase.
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

Nothing is written outside `DATA_DIR`. There is no database in the usual sense, but `DATA_DIR/state.json` is an atomic snapshot of jobs, event history and file tokens, rewritten with a debounce whenever an event is published. On startup the API hydrates from it and **re-queues any job that was queued or running** when the process died, after removing its partial work directory and appending a `worker.note` explaining the resume. Completed jobs keep their full log and their download token, so a browser that reconnects after a restart sees both the old lines and the new ones.

The browser stores the same session (`jobId`, URL, probe result, selection, format, quality) in `localStorage`. On refresh it re-fetches the job, restores the stage and reconnects the SSE stream; the event bus replays history, so the terminal is not blank. A small worker-status pill polls `/api/health` every five seconds so it is obvious when the API is offline.

A restart cannot resume a killed ffmpeg/yt-dlp *process*, so an in-flight job is retried from the beginning. Its identity, parameters, log history and eventual download link are preserved.

## Download cache (idempotency)

`DATA_DIR/cache` stores every downloaded stream and converted output as `<video-id>-<phase>-<quality>.<ext>`, where `phase` is `raw` or `final`. The files are their own index, so no separate database is needed.

Before downloading a track the worker checks for a cached raw stream and skips yt-dlp on a hit. Before converting it checks for a cached final MP3 and skips ffmpeg on a hit. The result is that re-running a URL, retrying after a 403, or resuming a failed job never downloads the same track twice.

`POST /api/jobs/:id/resume` imports any valid files left in a failed job's work directory into the cache, re-queues the job and publishes a note saying how many tracks were recovered. The browser shows a **Resume** button on a failed job.

## Concurrency and limits

`JobQueue` runs at most `MAX_CONCURRENT_JOBS` jobs at a time and keeps the rest pending in memory.

Each job has two phases:

1. **Download phase** — up to `TRACK_CONCURRENCY` yt-dlp processes run in parallel. Each writes its raw stream into the job directory and reports progress with its track index and an overall percentage.
2. **Convert phase** — after *every* download finishes, up to `CONVERT_CONCURRENCY` ffmpeg processes convert the raw audio to MP3. MP4 files were already muxed by yt-dlp, so they skip this phase.
3. **Archive phase** — the finished files are streamed into a ZIP.

A bounded pool keeps memory flat regardless of playlist length: a 1000-track job never has more than a handful of active processes. Caps: `MAX_PLAYLIST_SIZE` entries per job, `PROBE_MAX_ENTRIES` entries when listing, `RATE_LIMIT_PER_MINUTE` probes/job starts per IP, 1 MiB JSON body limit.

## Security boundaries

- `parseYouTubeUrl` accepts only `youtube.com`, `music.youtube.com`, `youtube-nocookie.com` and `youtu.be`; credentials in URLs, non-http schemes and oversized URLs are rejected.
- Entry URLs used by the worker are generated from validated 11-character video ids, not copied from untrusted metadata.
- Download filenames are sanitised before being used in ZIP entries and HTTP headers.
- Download tokens are 144-bit random values and expire; job ids are UUIDs.
- CORS is restricted to configured origins. The frontend makes no third-party requests.
- Tests inject a fake executor, so CI never starts yt-dlp or contacts YouTube.

## Why no Redis

A single-instance tool does not need a broker: the queue, event bus and token registry are simple in-memory structures with explicit cleanup. That keeps deployment to one container. Multi-instance persistence is a documented [roadmap](ROADMAP.md) item, not a hidden limitation.
