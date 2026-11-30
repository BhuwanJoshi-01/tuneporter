# CLI

The CLI uses the same worker as the web app. It needs `yt-dlp` and `ffmpeg` on `PATH` and connects to YouTube directly; it does not need the API to be running except for `health`.

```bash
pnpm cli --help
```

## `probe <url>`

Prints the playlist or video metadata as JSON. No files are downloaded.

```bash
pnpm cli probe https://www.youtube.com/playlist?list=PL1234567890
pnpm cli probe https://youtu.be/dQw4w9WgXcQ
```

```json
{
  "kind": "video",
  "id": "dQw4w9WgXcQ",
  "title": "Video title",
  "entries": [{ "index": 1, "id": "dQw4w9WgXcQ", "title": "Video title", "duration": 212, "url": "…", "thumbnail": "…" }],
  "sourceUrl": "https://youtu.be/dQw4w9WgXcQ",
  "webpageUrl": "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
}
```

> With pnpm, pass extra arguments directly: `pnpm cli probe <url>`. A literal `--` before the command would be treated as the command itself.

## `download <url> [options]`

Downloads the source into a folder and prints the same event lines the web terminal shows.

| Option | Default | Meaning |
|---|---|---|
| `--format mp3\|mp4` | `mp3` | Output format |
| `--quality <value>` | `192k` / `720p` | `128k`, `192k`, `320k` or `360p`, `720p`, `1080p` |
| `--out <path>` | `./downloads` | Destination folder |

```bash
pnpm cli download https://youtu.be/dQw4w9WgXcQ --format mp3 --quality 320k --out ./music
pnpm cli download https://www.youtube.com/playlist?list=PL1234567890 --format mp4 --quality 720p
```

A single video writes one file. A playlist writes a ZIP. Work happens in a temporary directory that is removed on success or failure.

```text
[INFO   ] Resolving source and reading track list…
[INFO   ] 24 tracks selected · MP3 320k
[INFO   ] [01/24] Midnight Drive — Lo-fi Session
[DIM    ]    90% · 4.1 MB / 4.6 MB · 1.7 MiB/s
[SUCCESS]   MP3 ready
[INFO   ] Preparing ZIP with 24 MP3 files…
[SUCCESS]   ZIP ready

Saved /home/you/music/tuneporter-mp3-24-tracks.zip (108.4 MB)
```

## `health --api <url>`

Checks a running API.

```bash
pnpm cli health --api http://localhost:3000
# {"ok":true,"ts":"…","queue":{"pending":0,"active":0}}
```

## Configuration

The CLI reads the same environment variables as the API, notably `YTDLP_BIN`, `FFMPEG_BIN`, `YTDLP_COOKIES_FILE` and `MAX_PLAYLIST_SIZE`. See [docs/CONFIGURATION.md](CONFIGURATION.md).
