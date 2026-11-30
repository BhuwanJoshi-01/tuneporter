# Contributing

Bug reports, playlist reports, tests on other platforms and pull requests are welcome. Tuneporter is built in public with real commits and real PRs; please do not ask for fabricated history.

## Before you start

- Read [docs/LEGAL.md](docs/LEGAL.md). Contributions that add access-control bypasses will not be accepted.
- For a large change, open an issue first so the approach can be agreed before code is written.
- Keep changes scoped. One PR should do one thing and have a clear stop condition.

## Development

```bash
git clone https://github.com/BhuwanJoshi-01/tuneporter.git
cd tuneporter
pnpm install
pnpm dev                       # API :3000, web :5173
```

Other commands:

```bash
pnpm typecheck                 # strict TypeScript, all workspaces
pnpm test                      # Vitest, offline
pnpm build                     # production frontend bundle
pnpm --filter @tuneporter/web e2e   # Playwright against the built site
```

Node 22+, pnpm, yt-dlp and ffmpeg are required for local runs. Tests themselves never need yt-dlp, ffmpeg or the network: pass a fake executor into `executeJob` instead.

## Rules for code

- **Strict TypeScript.** No `any`, no unchecked type assertions, no non-null `!` escapes where a type guard will do.
- **Pure helpers stay pure.** Anything in `packages/shared` must be deterministic, side-effect free and dependency free.
- **No network in tests.** If a test needs yt-dlp, inject a stub executor that returns fake lines and writes fake files.
- **No secrets in output.** Events must not contain credential values, environment dumps or local filesystem paths.
- **Respect the limits.** New formats should fit the existing `Format`/`Quality` union and the validation in `apps/api/src/app.ts`.
- **Accessibility.** Keep labels, focus rings, `aria-live` on the terminal and reduced-motion support.

## Pull requests

1. Fork and create a branch from `main`.
2. Make a focused change with a short commit message (`feat:`, `fix:`, `docs:`, `test:`, `refactor:`).
3. Run `pnpm typecheck`, `pnpm test` and `pnpm build`.
4. Open a PR using the template. Describe what changed, how you verified it, and any limitation you know about.
5. Be prepared for a follow-up question about offline tests or security boundaries.

## Reporting a bug

Use the bug issue template. Include the link type (video/playlist), the format and quality, the terminal lines from the log, your OS and the output of `yt-dlp --version`. Redact cookies, tokens and private URLs before posting.

## Reporting a playlist that fails

Include the playlist URL, the number of entries and the exact `job.error` or terminal line. If the playlist is private, describe it rather than linking it.

## Security issues

Do not open a public issue. Follow [SECURITY.md](SECURITY.md).

## Code of conduct

By participating you agree to [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
