import { createReadStream } from "node:fs";
import { mkdir, stat } from "node:fs/promises";
import path from "node:path";
import cors from "@fastify/cors";
import Fastify, { type FastifyInstance } from "fastify";
import {
  formatBytes,
  isFormat,
  isQuality,
  isQualityForFormat,
  MAX_PLAYLIST_SIZE,
  parseYouTubeUrl,
  type JobRequest,
} from "@tuneporter/shared";
import { config } from "./config.js";
import { EventBus, makeEvent } from "./events.js";
import { FileRegistry } from "./files.js";
import { JobQueue } from "./queue.js";
import { RateLimiter } from "./rateLimit.js";
import { JobStore } from "./store.js";
import { executeJob } from "./worker/job.js";
import { probeSource } from "./worker/probe.js";
import { realExecutor } from "./worker/runner.js";

const asRecord = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

function safeFileName(name: string): string {
  return name.replace(/[\\/:*?"<>|\r\n]/g, "_").slice(0, 180);
}

export async function createApp(): Promise<FastifyInstance> {
  const app = Fastify({ logger: false, bodyLimit: 1_048_576 });
  await app.register(cors, { origin: config.corsOrigin, methods: ["GET", "POST", "OPTIONS"] });

  const bus = new EventBus();
  const store = new JobStore();
  const files = new FileRegistry(config.fileTtlMs);
  const limiter = new RateLimiter(config.rateLimitPerMinute);
  const workRoot = path.join(config.dataDir, "jobs");
  await mkdir(workRoot, { recursive: true });

  const queue = new JobQueue(config.maxConcurrentJobs, async (job) => {
    store.update(job.id, { state: "running", progress: 0 });
    bus.publish(
      makeEvent("worker.note", "info", "Worker picked up the job · yt-dlp and ffmpeg are ready", job.id),
    );
    const workDir = path.join(workRoot, job.id);
    try {
      const result = await executeJob(job, {
        executor: realExecutor,
        emit: (event) => bus.publish(event),
        now: () => new Date().toISOString(),
        workDir,
        maxEntries: config.maxPlaylistSize,
        cookiesFile: config.cookiesFile,
        ytdlpBin: config.ytdlpBin,
        ffmpegBin: config.ffmpegBin,
        playerClient: config.playerClient,
        fallbackClient: config.fallbackClient,
        downloadConcurrency: config.trackConcurrency,
        convertConcurrency: config.convertConcurrency,
        setProgress: (progress) => {
          store.update(job.id, { progress });
        },
        publishFile: (filePath, fileName, format, count) =>
          files.register(filePath, fileName, format, count),
      });
      store.update(job.id, { state: "ready", progress: 100, result });
      bus.publish(
        makeEvent(
          "job.ready",
          "success",
          `Ready · ${result.fileName} · ${formatBytes(result.fileSize)}`,
          job.id,
        ),
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      store.update(job.id, { state: "error", error: message });
      bus.publish(makeEvent("job.error", "error", message, job.id));
    }
  });

  app.get("/api/health", async () => ({
    ok: true,
    ts: new Date().toISOString(),
    queue: { pending: queue.pendingCount, active: queue.activeCount },
  }));

  app.post("/api/probe", async (request, reply) => {
    const limited = limiter.check(`probe:${request.ip}`);
    if (!limited.ok) {
      reply.header("Retry-After", String(limited.retryAfterSeconds));
      return reply.code(429).send({ ok: false, reason: "rate-limited", message: "Too many requests." });
    }
    const body = asRecord(request.body);
    const url = typeof body?.url === "string" ? body.url.trim() : "";
    const parsed = parseYouTubeUrl(url);
    if (!parsed.ok) return reply.code(400).send({ ok: false, reason: parsed.reason, message: parsed.message });

    const outcome = await probeSource(
      url,
      parsed.canonical,
      realExecutor,
      config.probeMaxEntries,
      config.cookiesFile,
      config.ytdlpBin,
      config.playerClient,
    );
    if (!outcome.ok) {
      return reply.code(502).send({ ok: false, reason: outcome.reason, message: outcome.message });
    }
    return { ok: true, result: outcome.result };
  });

  app.post("/api/jobs", async (request, reply) => {
    const limited = limiter.check(`jobs:${request.ip}`);
    if (!limited.ok) {
      reply.header("Retry-After", String(limited.retryAfterSeconds));
      return reply.code(429).send({ ok: false, reason: "rate-limited", message: "Too many requests." });
    }
    const body = asRecord(request.body);
    const sourceUrl = typeof body?.sourceUrl === "string" ? body.sourceUrl.trim() : "";
    const parsed = parseYouTubeUrl(sourceUrl);
    if (!parsed.ok) return reply.code(400).send({ ok: false, reason: parsed.reason, message: parsed.message });

    const format = body?.format;
    const quality = body?.quality;
    if (!isFormat(format) || !isQuality(quality) || !isQualityForFormat(format, quality)) {
      return reply.code(400).send({ ok: false, reason: "bad-format", message: "Pick a valid format and quality." });
    }

    let entryIds: string[] | null = null;
    if (body?.entryIds !== null && body?.entryIds !== undefined) {
      if (!Array.isArray(body.entryIds) || body.entryIds.some((id) => typeof id !== "string")) {
        return reply.code(400).send({ ok: false, reason: "bad-selection", message: "Invalid track selection." });
      }
      entryIds = body.entryIds as string[];
      if (entryIds.length === 0 || entryIds.length > config.maxPlaylistSize) {
        return reply.code(400).send({ ok: false, reason: "bad-selection", message: "Select between 1 and " + config.maxPlaylistSize + " tracks." });
      }
    }

    const requestPayload: JobRequest = { sourceUrl, entryIds, format, quality };
    const job = store.create(requestPayload);
    bus.publish(makeEvent("job.queued", "info", "Job queued · waiting for a worker", job.id));
    queue.push(job);
    return { ok: true, id: job.id };
  });

  app.get("/api/jobs/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const job = store.get(id);
    if (!job) return reply.code(404).send({ ok: false, reason: "not-found", message: "Unknown job." });
    return { ok: true, job };
  });

  app.get("/api/jobs/:id/events", async (request, reply) => {
    const { id } = request.params as { id: string };
    if (!store.get(id)) return reply.code(404).send({ ok: false, reason: "not-found", message: "Unknown job." });

    reply.hijack();
    reply.raw.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    const send = (event: ReturnType<typeof makeEvent>): void => {
      reply.raw.write(`event: message\ndata: ${JSON.stringify(event)}\n\n`);
    };
    for (const event of bus.getHistory(id)) send(event);
    const unsubscribe = bus.subscribe(id, send);
    const keepalive = setInterval(() => reply.raw.write(": keepalive\n\n"), 15_000);
    keepalive.unref();
    request.raw.once("close", () => {
      clearInterval(keepalive);
      unsubscribe();
    });
  });

  app.get("/api/files/:token", async (request, reply) => {
    const { token } = request.params as { token: string };
    const file = files.get(token);
    if (!file) {
      return reply.code(404).send({ ok: false, reason: "expired", message: "This download has expired." });
    }
    const info = await stat(file.path);
    reply.header("Content-Type", "application/octet-stream");
    reply.header("Content-Length", String(info.size));
    reply.header("Content-Disposition", `attachment; filename="${safeFileName(file.fileName)}"`);
    reply.header("Cache-Control", "no-store");
    return reply.send(createReadStream(file.path));
  });

  const sweeper = setInterval(() => {
    files.sweep();
    store.sweep((job) => new Date(job.result?.expiresAt ?? job.createdAt).getTime() <= Date.now());
    limiter.sweep();
  }, 60_000);
  sweeper.unref();
  app.addHook("onClose", async () => {
    clearInterval(sweeper);
  });

  return app;
}
