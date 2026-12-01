import { createReadStream, existsSync } from "node:fs";
import { mkdir, rm, stat } from "node:fs/promises";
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
  type JobEvent,
  type JobRequest,
} from "@tuneporter/shared";
import { TrackCache } from "./cache.js";
import { config } from "./config.js";
import { EventBus, makeEvent } from "./events.js";
import { FileRegistry } from "./files.js";
import { StatePersistence } from "./persistence.js";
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

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
  const cache = new TrackCache(path.join(config.dataDir, "cache"));

  const persistence = new StatePersistence(path.join(config.dataDir, "state.json"), () => ({
    version: 1 as const,
    jobs: store.snapshot(),
    events: bus.snapshot(),
    files: files.snapshot(),
  }));
  const saved = await persistence.load();
  store.hydrate(saved.jobs);
  bus.hydrate(saved.events);
  files.hydrate(saved.files);

  const pendingResume = new Set<string>();

  const publish = (event: JobEvent): void => {
    bus.publish(event);
    persistence.schedule();
  };

  const queue = new JobQueue(config.maxConcurrentJobs, async (job) => {
    const workDir = path.join(workRoot, job.id);
    if (pendingResume.delete(job.id) && existsSync(workDir)) {
      const recovered = cache.importFrom(workDir, job.request.format, job.request.quality);
      publish(
        makeEvent("worker.note", "info", `Recovered ${recovered} files from disk · those tracks will be skipped`, job.id),
      );
    }
    store.update(job.id, { state: "running", progress: 0 });
    publish(
      makeEvent("worker.note", "info", "Worker picked up the job · yt-dlp and ffmpeg are ready", job.id),
    );
    try {
      const result = await executeJob(job, {
        executor: realExecutor,
        emit: (event) => publish(event),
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
        cache,
        setProgress: (progress) => {
          store.update(job.id, { progress });
        },
        publishFile: (filePath, fileName, format, count, skipped) =>
          files.register(filePath, fileName, format, count, undefined, skipped),
      });
      store.update(job.id, { state: "ready", progress: 100, result });
      publish(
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
      publish(makeEvent("job.error", "error", message, job.id));
    }
  });

  // A restart cannot resume a killed yt-dlp process, but it can re-queue the job
  // with the same parameters. Keep the old events and append an explicit note.
  for (const job of store.snapshot()) {
    if (job.state !== "queued" && job.state !== "running") continue;
    await rm(path.join(workRoot, job.id), { recursive: true, force: true });
    publish(makeEvent("worker.note", "warn", "API restarted · resuming this job from the beginning", job.id));
    store.update(job.id, { state: "queued", progress: 0, error: null });
    queue.push(job);
  }
  await persistence.save();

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
    publish(makeEvent("job.queued", "info", "Job queued · waiting for a worker", job.id));
    queue.push(job);
    return { ok: true, id: job.id };
  });

  app.get("/api/jobs/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const job = store.get(id);
    if (!job) return reply.code(404).send({ ok: false, reason: "not-found", message: "Unknown job." });
    return { ok: true, job };
  });

  app.post("/api/jobs/:id/resume", async (request, reply) => {
    const { id } = request.params as { id: string };
    if (!UUID_PATTERN.test(id)) {
      return reply.code(400).send({ ok: false, reason: "bad-id", message: "Invalid job id." });
    }
    const limited = limiter.check(`resume:${request.ip}`);
    if (!limited.ok) {
      reply.header("Retry-After", String(limited.retryAfterSeconds));
      return reply.code(429).send({ ok: false, reason: "rate-limited", message: "Too many requests." });
    }
    const job = store.get(id);
    if (!job) return reply.code(404).send({ ok: false, reason: "not-found", message: "Unknown job." });
    if (job.state === "queued" || job.state === "running") {
      return reply.code(409).send({ ok: false, reason: "already-running", message: "This job is already active." });
    }
    const updated = store.update(id, { state: "queued", progress: 0, error: null });
    if (!updated) return reply.code(404).send({ ok: false, reason: "not-found", message: "Unknown job." });
    pendingResume.add(id);
    publish(makeEvent("worker.note", "info", "Resume requested · recovering files from disk", id));
    queue.push(updated);
    return { ok: true, id };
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
    persistence.schedule();
  }, 60_000);
  sweeper.unref();
  app.addHook("onClose", async () => {
    clearInterval(sweeper);
    await persistence.save();
  });

  return app;
}
