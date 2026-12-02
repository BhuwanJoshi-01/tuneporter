# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses semantic versioning.

## [0.2.0] — 2026-12-02

### Added

- `PUBLIC_DEMO=1` profile that clamps playlists to 20 tracks, rate limits to 10/min, one job, one download worker, one convert worker and a 15-minute file TTL, with the active caps logged at startup. See `.env.demo.example`.
- Self-hosting guide, one-command `scripts/run-local.sh`, and a note that no official public instance is run.
- Session persistence: the browser restores the active job after a refresh, and the API snapshots jobs, terminal history and download tokens to `DATA_DIR/state.json`. Interrupted jobs re-queue on startup with a visible resume note. The header polls `/api/health` to show worker status.
- Idempotent downloads: a cache at `DATA_DIR/cache` keyed by video id, format and quality skips tracks already downloaded or converted. `POST /api/jobs/:id/resume` recovers files from a failed job's work directory, and the UI offers a Resume button.
- `YTDLP_PLAYER_CLIENT` and `YTDLP_FALLBACK_CLIENT` settings, with troubleshooting guidance.

### Changed

- Downloads now run in a bounded parallel pool (`TRACK_CONCURRENCY`, default 2), followed by a separate bounded MP3 conversion phase (`CONVERT_CONCURRENCY`, default 2) after every download finishes. Previously tracks were processed one at a time, download-then-convert.
- `MAX_PLAYLIST_SIZE` raised from 200 to 1000; playlist metadata requests up to `PROBE_MAX_ENTRIES` (5000), so selections are not silently truncated.
- Progress events carry an `overall` percentage so the bar stays correct when tracks finish out of order.

### Fixed

- YouTube HTTP 403 on high-quality DASH streams: the worker retries with a compatible client, cleans up partial files and reports the downgrade. MP3 jobs start with the compatible client, so they no longer emit a guaranteed 403 per track.
- A transient "Requested format is not available" now retries once with `tv_embedded` instead of failing the track.
- Playlist pagination: require yt-dlp >= 2026.8.19. Older versions only listed the first ~100 entries of a 475-video playlist.
- A single unavailable, private or deleted video no longer aborts the whole playlist. It is skipped with a terminal warning, listed in the result and retried on a later resume.
- Progress speeds are shown in human-readable units instead of raw bytes per second.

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

### Known limitations at the time

- In-memory job state; a restart lost in-flight jobs. Addressed in 0.2.0.
- No authentication, only a per-IP rate limit. Still true; use the `PUBLIC_DEMO` profile or keep the API private.
- Files expired after one hour by default. Still configurable via `FILE_TTL_MS`.

[0.2.0]: https://github.com/BhuwanJoshi-01/tuneporter/releases/tag/v0.2.0
[0.1.0]: https://github.com/BhuwanJoshi-01/tuneporter/releases/tag/v0.1.0
