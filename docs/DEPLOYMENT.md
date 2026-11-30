# Deployment

Tuneporter has two deployables: a static frontend and one API container. GitHub Actions builds and tests them; it does not run the service.

## 1. Run the API

The image includes Node 22, ffmpeg, Python and yt-dlp.

```bash
docker compose up -d --build
curl http://localhost:3000/api/health
```

`docker-compose.yml` mounts `./data` for finished files and reads `.env`. Change the port and other settings there.

To run without Docker:

```bash
pnpm install
pnpm build:shared
pnpm start
```

Keep the API on a machine with outbound internet access and enough disk for a few concurrent jobs. It needs no inbound access except from your browser.

## 2. Publish the frontend

`.github/workflows/deploy-pages.yml` builds the web app and publishes `apps/web/dist` to GitHub Pages on every push to `main`. Enable **Pages → Source → GitHub Actions** in repository settings once.

For a custom API URL, add a repository variable `VITE_API_URL` or edit the workflow's build step. The built site is fully static: it makes no requests except to that API.

Local preview of the production build:

```bash
pnpm build
pnpm --filter @tuneporter/web preview
```

## 3. CORS

The browser origin must appear in `CORS_ORIGIN`. The default includes the Pages URL and the two local dev ports. If you deploy under a custom domain, add it:

```dotenv
CORS_ORIGIN=https://tuneporter.example.com,https://bhuwanjoshi-01.github.io
```

## 4. Reverse proxy

A TLS terminator in front of the API must support streaming responses; SSE and file streams are long-lived. For nginx:

```nginx
location /api/ {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Connection '';
    proxy_buffering off;
    proxy_cache off;
    proxy_read_timeout 3600s;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
}
```

`proxy_buffering off` matters: without it, terminal events arrive in chunks instead of as they happen.

## 5. Operations

- Finished files and job directories live under `DATA_DIR`. The sweeper removes expired files every 60 seconds; a restart does not restore in-flight jobs.
- Back up nothing user-specific: there are no accounts, no database and no personal data beyond transient job metadata.
- Watch `GET /api/health` for liveness. `queue.active` and `queue.pending` tell you when workers are saturated.
- Set `RATE_LIMIT_PER_MINUTE` low if the API is reachable from the public internet. There is no authentication by design.

## CI workflows

| Workflow | Trigger | Job |
|---|---|---|
| `ci.yml` | push, PR | typecheck, Vitest, Playwright, production build |
| `deploy-pages.yml` | push to `main`, manual | build and publish the static site |
| `release.yml` | `v*` tags | create a GitHub release with notes |
| `codeql.yml` | push, PR, weekly | JavaScript/TypeScript static analysis |

GitHub Actions is used for CI/CD only. It is not a backend and does not serve downloads.
