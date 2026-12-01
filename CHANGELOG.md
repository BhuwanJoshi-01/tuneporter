# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses semantic versioning.

## [Unreleased]

### Fixed

- YouTube HTTP 403 on high-quality DASH streams: the worker now retries once with a compatible client (`android` by default), cleans up partial files and reports the downgrade in the terminal.
- Progress speeds are shown in human-readable units instead of raw bytes per second.
- MP3 jobs no longer hit a guaranteed 403 first: they start with the compatible client directly.
- A transient "Requested format is not available" from YouTube now retries once with `tv_embedded` instead of failing the whole track.
- Playlist pagination: require yt-dlp >= 2026.8.19 (Docker image and docs updated) so playlists with more than ~100 videos list every entry.

### Added

- `YTDLP_PLAYER_CLIENT` and `YTDLP_FALLBACK_CLIENT` settings, with troubleshooting guidance.
- Session persistence: the browser restores an active job after refresh, and the API snapshots jobs, event history and file tokens to `DATA_DIR/state.json`. Interrupted jobs are re-queued on startup with a visible resume note. A worker-status pill polls `/api/health`.
- Idempotent downloads: a filesystem cache under `DATA_DIR/cache` skips tracks already downloaded or converted, and `POST /api/jobs/:id/resume` recovers files from a failed job's work directory. The UI offers a Resume button on failure.

### Fixed

- A single unavailable or private video no longer aborts the whole playlist. Such tracks are skipped with a terminal warning, listed in the result, and can be retried by resuming later.

### Added for self-hosting

- `PUBLIC_DEMO=1` profile that clamps playlists to 20 tracks, rate limits to 10/min, one worker and a 15-minute file TTL, with a startup log of the active caps.
- Self-hosting guide, strict `.env.demo.example` and a `scripts/run-local.sh` one-command local start. No official public instance is run by the maintainer.

### Changed

- Downloads now run in a bounded parallel pool (`TRACK_CONCURRENCY`, default 2), followed by a separate bounded MP3 conversion phase (`CONVERT_CONCURRENCY`, default 2) after every download finishes. Previously tracks were processed one at a time, download-then-convert.
- `MAX_PLAYLIST_SIZE` default raised from 200 to 1000; playlist metadata now requests up to `PROBE_MAX_ENTRIES` (5000) so selections are not silently truncated.
- Progress events carry an `overall` percentage so the UI stays correct when tracks finish out of order.

## [0.1.0] — 2026-11-30

### Added

- Monorepo with `packages/shared`, `apps/api` and `apps/web`.
- YouTube URL parser with a strict host allowlist and discriminated-union results.
- Fastify API with probe, job creation, job state, SSE event stream and expiring file route.
- Bounded job queue, event bus with replay, rate limiter and TTL sweeper.
- yt-dlp worker with per-track progress, MP3 conversion, MP4 merging and streaming ZIP output.
- React interface with playlist selection, format and quality pickers, skeleton loading states and a live terminal driven by real events.
- Clearly labelled demo mode for the static site.
- CLI with `probe`, `download` and `health` commands.
- GitHub Actions for CI, Pages deployment, releases and CodeQL.
- Documentation: architecture, API, CLI, formats, configuration, deployment, troubleshooting, intended use and roadmap.
- 34 offline unit tests and 2 Playwright end-to-end tests.

### Known limitations

- In-memory job state; a restart loses in-flight jobs.
- No authentication, only a per-IP rate limit.
- Files expire after one hour by default.

[0.1.0]: https://github.com/BhuwanJoshi-01/tuneporter/releases/tag/v0.1.0
