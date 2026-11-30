# Security policy

## Supported versions

| Version | Supported |
|---|---|
| 0.1.x | yes |

## Reporting a vulnerability

Use GitHub's private vulnerability reporting on this repository, or email `bhuwanj766@gmail.com`. Please include:

- what the issue allows, and who could exploit it
- a minimal reproduction
- the affected version or commit

Do not open a public issue for a vulnerability, and do not include real cookies, tokens or private media URLs in a report.

## What is in scope

- URL validation and server-side request forgery. Only the allowlisted YouTube hosts may be passed to yt-dlp.
- Command construction. Arguments are passed as an array to `spawn`, never through a shell.
- Path handling. Job directories are UUIDs; output names are sanitised before use in ZIP entries and headers.
- Download tokens. Tokens are random, expire and are not logged.
- CORS and rate limiting.
- Secret handling. The repo contains no real credentials; `.env` is gitignored.

## What is out of scope

- Vulnerabilities in yt-dlp, ffmpeg or YouTube itself. Report those upstream.
- The absence of authentication on a self-hosted instance. This is a documented design choice; put a reverse proxy and rate limits in front of a public deployment.
- Copyright or Terms-of-Service questions. See [docs/LEGAL.md](docs/LEGAL.md).

## Response

You should get an acknowledgement within a week. Fixes are released as a patch version with a note in [CHANGELOG.md](CHANGELOG.md). If a report is declined, you will get a reason.
