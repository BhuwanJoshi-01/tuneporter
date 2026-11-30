# Roadmap

Tuneporter 0.1.0 is a working single-instance tool. These are deliberate next steps, not promises with dates.

## Next

- **Persist jobs in Redis.** Move `JobStore`, `EventBus` and `FileRegistry` behind interfaces and add a Redis implementation so jobs survive a restart and several API instances can share a queue.
- **Object storage.** Store finished files in S3/R2 with presigned URLs instead of a local disk, for deployments where the API is ephemeral.
- **Resume and retry.** Keep partial downloads and retry a failed track instead of restarting the playlist.

## Later

- **Authentication and quotas.** Optional token-based access for public deployments, with per-user limits instead of per-IP only.
- **Format presets.** Save a named preset (for example "podcast mp3 128k") in browser storage.
- **Metadata sidecar.** Optionally write a small `.json` or `.m3u` with titles and order alongside the ZIP.
- **Subtitle selection.** Opt-in subtitle tracks for MP4, with a clear format note.
- **CLI parity.** `--entry-ids` and `--dry-run` for the command line.
- **Windows and macOS install scripts.** The Docker path already works everywhere Docker runs; native installers would be convenience only.

## Explicitly out of scope

- Age-gate, paywall, DRM or region bypass.
- A public multi-tenant download service.
- Music-library features: tagging, cover art, deduplication, syncing.
- Rendering thumbnails in the web UI, because that would add third-party requests.

Contributions are welcome, especially tests on other platforms and reports from real playlists. See [CONTRIBUTING.md](../CONTRIBUTING.md).
