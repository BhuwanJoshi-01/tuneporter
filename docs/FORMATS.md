# Formats

Both formats are available for single videos and playlists. The difference is what gets extracted from the source and how many files you receive.

| Choice | What the worker does | Single video | Playlist |
|---|---|---|---|
| MP3 128 kbps | `bestaudio` download, then `ffmpeg` → `libmp3lame` at 128k | one `.mp3` | ZIP of `.mp3` files |
| MP3 192 kbps | same, at 192k (default) | one `.mp3` | ZIP of `.mp3` files |
| MP3 320 kbps | same, at 320k | one `.mp3` | ZIP of `.mp3` files |
| MP4 360p | `bestvideo[height<=360]+bestaudio` → merge | one `.mp4` | ZIP of `.mp4` files |
| MP4 720p | same, at 720p (default) | one `.mp4` | ZIP of `.mp4` files |
| MP4 1080p | same, at 1080p | one `.mp4` | ZIP of `.mp4` files |

MP3 conversion happens in a separate phase *after all tracks have downloaded*, with up to `CONVERT_CONCURRENCY` ffmpeg processes at a time. MP4 files are muxed during the download phase and need no second pass.

## Quality guidance

- **MP3 128 kbps** is fine for speech, podcasts and voice recordings.
- **MP3 192 kbps** is the default: a good size/quality balance for music.
- **MP3 320 kbps** is the largest and closest to the source. It does not add information the source does not have.
- **MP4 360p** keeps files small when you mainly want the audio but need a video container.
- **MP4 720p** is the default and looks good on phones and laptops.
- **MP4 1080p** selects the best stream at or below 1080p. On a source below 1080p it downloads the highest available resolution.

## Naming

Single files are named `NN - Title.mp3` (or `.mp4`), where `NN` is the playlist position. Titles are sanitised: path separators, control characters and `:*?"<>|` become underscores, whitespace is collapsed, and the name is capped at 110 characters.

Playlist ZIPs are named `tuneporter-<format>-<count>-tracks.zip`, for example `tuneporter-mp3-24-tracks.zip`. The ZIP contains the numbered files at its root, in playlist order.

## Limits

- Up to `MAX_PLAYLIST_SIZE` tracks per job (200 by default).
- Files expire after `FILE_TTL_MS` (one hour by default).
- A source with no downloadable videos, a failed conversion or a missing output file produces `job.error` with a short message.

## What is not produced

No subtitles, no cover art, no ID3 tags beyond what yt-dlp's audio extractor writes, no playlist `.m3u` file, and no metadata database. Tuneporter moves streams to disk; it does not build a music library.
