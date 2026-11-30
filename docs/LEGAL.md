# Intended use

Tuneporter is a self-hosted tool for making personal archives of video and audio you have the right to download. It is not a service for downloading content from the public internet on demand.

## What it is for

- Your own uploads, and content licensed for reuse such as Creative Commons or public-domain material.
- Educational, research and accessibility workflows where you already have permission.
- Offline listening on your own device, with no third-party service in the middle.

## What it is not for

- Downloading copyrighted music or films you do not have the right to copy.
- Bypassing paywalls, subscriptions, age gates, DRM, geo-blocks or access controls. Tuneporter does not implement any such bypass; an optional cookies file only lets you use access you already have.
- Building a public download service, redistributing files, or avoiding licensing fees.
- Mass harvesting. Playlists are capped, concurrency is bounded and requests are rate limited.

## Terms

Downloading from YouTube may violate YouTube's Terms of Service even when the content itself is free to view. The [yt-dlp project](https://github.com/yt-dlp/yt-dlp) documents this; Tuneporter inherits the same caveat. Check the terms that apply to you and to the content, and respect the creator's rights and local law.

Tuneporter is not affiliated with or endorsed by YouTube or Google.

## Data handled by the software

- **The browser** stores nothing: no cookies, no local storage, no analytics, no external fonts. It talks only to the API URL you configure.
- **The API** keeps job metadata, event logs and downloaded files in memory and under `DATA_DIR` until the TTL expires. There are no accounts and no persistent user records.
- **The downloader** receives the URL and, if you provide one, your cookies file. Treat that file as a credential.
- **Logs** contain titles, file names, byte counts and short error lines. Credential values and full paths are never placed in events.

## License

The software is MIT licensed ([LICENSE](../LICENSE)). The MIT license covers Tuneporter's own code; it does not grant any right to third-party media. yt-dlp is released under the Unlicense, and ffmpeg's license depends on the build you install.

## Reporting a legal concern

Open a security advisory through [SECURITY.md](../SECURITY.md) rather than a public issue if the concern involves someone's private data or credentials.
