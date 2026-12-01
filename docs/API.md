# API reference

Base URL in development is the Vite proxy (`/api` → `http://localhost:3000`). In production it is whatever `VITE_API_URL` was set to at build time. All bodies are JSON unless noted.

## `GET /api/health`

```json
{ "ok": true, "ts": "2026-11-30T10:15:57.235Z", "queue": { "pending": 0, "active": 0 } }
```

## `POST /api/probe`

Request:

```json
{ "url": "https://www.youtube.com/playlist?list=PL1234567890" }
```

Success:

```json
{
  "ok": true,
  "result": {
    "kind": "playlist",
    "id": "PL1234567890",
    "title": "Late night mixes",
    "entries": [
      {
        "index": 1,
        "id": "dQw4w9WgXcQ",
        "title": "First track",
        "duration": 224,
        "url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        "thumbnail": "https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg"
      }
    ],
    "sourceUrl": "https://www.youtube.com/playlist?list=PL1234567890",
    "webpageUrl": "https://www.youtube.com/playlist?list=PL1234567890"
  }
}
```

Errors: `400` for an unsupported or malformed URL (`reason`: `empty-url`, `unsupported-host`, `no-media`, …), `502` when yt-dlp cannot read the source, `429` when rate limited.

The `thumbnail` field is part of the metadata contract but the web UI does not load thumbnails, so the browser makes no request to YouTube.

## `POST /api/jobs`

Request:

```json
{
  "sourceUrl": "https://www.youtube.com/playlist?list=PL1234567890",
  "entryIds": null,
  "format": "mp3",
  "quality": "192k"
}
```

`entryIds: null` means every track. Otherwise pass an array of video ids from the probe response.

Response:

```json
{ "ok": true, "id": "2a006d13-c36e-4a12-9b72-6fc94d6a9373" }
```

Errors: `400` for a bad URL, format/quality mismatch or invalid selection; `429` when rate limited.

## `GET /api/jobs/:id`

```json
{
  "ok": true,
  "job": {
    "id": "2a006d13-…",
    "state": "ready",
    "createdAt": "2026-11-30T10:16:20.170Z",
    "updatedAt": "2026-11-30T10:16:23.412Z",
    "request": { "sourceUrl": "…", "entryIds": null, "format": "mp3", "quality": "128k" },
    "result": {
      "token": "aiLH5cM_TUf6DkvbIeq0QCcO",
      "fileName": "01 - Me at the zoo.mp3",
      "fileSize": 304940,
      "format": "mp3",
      "count": 1,
      "expiresAt": "2026-11-30T11:16:23.412Z"
    },
    "error": null,
    "progress": 100
  }
}
```

States: `queued`, `running`, `ready`, `error`.

## `POST /api/jobs/:id/resume`

Re-queues a failed job. Any finished or raw files already in the job's work directory are imported into the download cache first, so completed tracks are skipped instead of downloaded again.

```json
{ "ok": true, "id": "2a006d13-…" }
```

The recovery count is published in the terminal as a `worker.note` once the worker starts.

Returns `409` if the job is already queued or running, and `404` if it does not exist.

## `GET /api/jobs/:id/events`

Server-Sent Events. `Content-Type: text/event-stream`. Replays stored events, then streams new ones. Every message uses the `message` event name with a JSON payload:

```text
event: message
data: {"type":"download.progress","level":"dim","message":"   63% · 2.9 MB / 4.6 MB · 1.8 MiB/s","ts":"2026-11-30T10:42:04.000Z","jobId":"…","data":{"index":7,"percent":63}}

: keepalive
```

```ts
const source = new EventSource(`${API}/api/jobs/${id}/events`);
source.addEventListener("message", (raw) => {
  const event = JSON.parse((raw as MessageEvent).data);
  console.log(event.type, event.message);
});
```

## `GET /api/files/:token`

Streams the output with `Content-Type: application/octet-stream` and `Content-Disposition: attachment; filename="…"`. Returns `404` with `{ ok: false, reason: "expired" }` after the TTL or a server restart.

## Error shape

All JSON errors are `{ "ok": false, "reason": string, "message": string }`. The `message` is safe to show to a user; it never contains a filesystem path or a credential.
