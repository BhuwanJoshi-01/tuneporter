import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { existsSync, statSync as stat } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Job, JobEvent, JobRequest, JobResult } from "@tuneporter/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TrackCache } from "../cache.js";
import { executeJob, type JobContext } from "./job.js";
import type { Executor } from "./runner.js";

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "tuneporter-job-"));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const stubExecutor: Executor = async (command, args, onLine) => {
  if (args.includes("--dump-single-json")) {
    return {
      code: 0,
      stdout: JSON.stringify({
        id: "PL1234567890",
        title: "Test playlist",
        entries: [
          { id: "abcdefghijk", title: "First track", duration: 100 },
          { id: "klmnopqrstu", title: "Second track", duration: 200 },
        ],
      }),
      stderr: "",
    };
  }
  if (command === "ffmpeg") {
    const output = String(args.at(-1) ?? "out.mp3");
    await writeFile(output, "fake encoded audio");
    return { code: 0, stdout: "", stderr: "" };
  }
  const outIndex = args.indexOf("-o");
  const template = String(args[outIndex + 1] ?? "out.%(ext)s");
  const url = String(args.at(-1) ?? "");
  const id = new URL(url).searchParams.get("v") ?? "unknown";
  const ext = args.includes("--merge-output-format") ? "mp4" : "webm";
  const target = template.replace("%(id)s", id).replace("%(ext)s", ext);
  await writeFile(target, "fake audio data");
  onLine("TP|download|5|10|1MiB/s|2");
  onLine("TP|download|10|10|1MiB/s|0");
  return { code: 0, stdout: "", stderr: "" };
};

const makeJob = (request: Partial<JobRequest> = {}): Job => {
  const full: JobRequest = {
    sourceUrl: "https://www.youtube.com/playlist?list=PL1234567890",
    entryIds: null,
    format: "mp3",
    quality: "192k",
    ...request,
  };
  return {
    id: "job-1",
    state: "running",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    request: full,
    result: null,
    error: null,
    progress: 0,
  };
};

function makeCtx(overrides: Partial<JobContext> = {}): {
  ctx: JobContext;
  events: JobEvent[];
  progress: number[];
} {
  const events: JobEvent[] = [];
  const progress: number[] = [];
  const ctx: JobContext = {
    executor: stubExecutor,
    emit: (event) => events.push(event),
    now: () => "2026-01-01T00:00:00.000Z",
    workDir: dir,
    maxEntries: 200,
    cookiesFile: null,
    ytdlpBin: "yt-dlp",
    ffmpegBin: "ffmpeg",
    playerClient: null,
    fallbackClient: "android",
    downloadConcurrency: 2,
    convertConcurrency: 2,
    cache: new TrackCache(path.join(dir, "cache")),
    setProgress: (value) => progress.push(value),
    publishFile: (filePath, fileName, format, count, skipped): JobResult => ({
      token: "token",
      fileName,
      fileSize: stat(filePath).size,
      format,
      count,
      expiresAt: "2026-01-01T01:00:00.000Z",
      skipped,
    }),
    ...overrides,
  };
  return { ctx, events, progress };
}

describe("executeJob", () => {
  it("downloads, converts and zips a whole playlist", async () => {
    const { ctx, events } = makeCtx();
    const result = await executeJob(makeJob(), ctx);
    expect(result.count).toBe(2);
    expect(result.format).toBe("mp3");
    expect(result.fileName).toMatch(/\.zip$/);
    expect(existsSync(path.join(dir, result.fileName))).toBe(true);
    expect(events.filter((e) => e.type === "download.start")).toHaveLength(2);
    expect(events.some((e) => e.type === "download.progress")).toBe(true);
    expect(events.some((e) => e.type === "archive.done" && e.level === "success")).toBe(true);
  });

  it("downloads only the selected tracks as a single MP3 file", async () => {
    const { ctx } = makeCtx();
    const result = await executeJob(
      makeJob({ entryIds: ["abcdefghijk"] }),
      ctx,
    );
    expect(result.count).toBe(1);
    expect(result.fileName).toMatch(/^01 - First track\.mp3$/);
    expect(result.fileName).not.toMatch(/\.zip$/);
  });

  it("produces a single MP4 file when that format is chosen", async () => {
    const { ctx } = makeCtx();
    const result = await executeJob(
      makeJob({ format: "mp4", quality: "720p", entryIds: ["klmnopqrstu"] }),
      ctx,
    );
    expect(result.format).toBe("mp4");
    expect(result.fileName).toMatch(/\.mp4$/);
  });

  it("rejects when the downloader fails", async () => {
    const failing: Executor = async () => ({ code: 1, stdout: "", stderr: "ERROR: boom" });
    const { ctx } = makeCtx({ executor: failing });
    await expect(executeJob(makeJob(), ctx)).rejects.toThrow();
  });

  it("reports progress monotonically", async () => {
    const { ctx, progress } = makeCtx();
    await executeJob(makeJob(), ctx);
    expect(progress.length).toBeGreaterThan(0);
    expect(progress.at(-1)).toBe(100);
    for (let i = 1; i < progress.length; i += 1) {
      expect(progress[i] ?? 0).toBeGreaterThanOrEqual(progress[i - 1] ?? 0);
    }
  });

  it("retries with the fallback client when the preferred stream returns 403", async () => {
    let downloadCalls = 0;
    const flaky: Executor = async (command, args, onLine) => {
      if (args.includes("--dump-single-json")) {
        return {
          code: 0,
          stdout: JSON.stringify({
            id: "PL1234567890",
            title: "Test playlist",
            entries: [{ id: "abcdefghijk", title: "First track", duration: 100 }],
          }),
          stderr: "",
        };
      }
      if (command === "ffmpeg") {
        await writeFile(String(args.at(-1) ?? "out.mp3"), "audio");
        return { code: 0, stdout: "", stderr: "" };
      }
      downloadCalls += 1;
      if (downloadCalls === 1) {
        onLine("ERROR: unable to download video data: HTTP Error 403: Forbidden");
        return { code: 1, stdout: "", stderr: "HTTP Error 403: Forbidden" };
      }
      const outIndex = args.indexOf("-o");
      const template = String(args[outIndex + 1] ?? "out.%(ext)s");
      await writeFile(template.replace("%(id)s", "abcdefghijk").replace("%(ext)s", "webm"), "audio");
      return { code: 0, stdout: "", stderr: "" };
    };

    const { ctx, events } = makeCtx({ executor: flaky });
    const result = await executeJob(makeJob({ entryIds: ["abcdefghijk"] }), ctx);
    expect(result.count).toBe(1);
    expect(downloadCalls).toBe(2);
    expect(
      events.some((event) => event.type === "worker.note" && event.level === "warn" && /403/.test(event.message)),
    ).toBe(true);
    expect(
      events.some((event) => event.type === "worker.note" && /Compatible stream used/.test(event.message)),
    ).toBe(true);
  });

  it("retries with tv_embedded when no format is available under load", async () => {
    let calls = 0;
    const flaky: Executor = async (command, args, onLine) => {
      if (args.includes("--dump-single-json")) {
        return {
          code: 0,
          stdout: JSON.stringify({
            id: "PL1234567890",
            title: "Test playlist",
            entries: [{ id: "abcdefghijk", title: "First track", duration: 100 }],
          }),
          stderr: "",
        };
      }
      if (command === "ffmpeg") {
        await writeFile(String(args.at(-1) ?? "out.mp3"), "audio");
        return { code: 0, stdout: "", stderr: "" };
      }
      calls += 1;
      if (calls === 1) {
        onLine("ERROR: [youtube] abcdefghijk: Requested format is not available. Use --list-formats");
        return { code: 1, stdout: "", stderr: "Requested format is not available" };
      }
      const template = String(args[args.indexOf("-o") + 1] ?? "out.%(ext)s");
      await writeFile(template.replace("%(id)s", "abcdefghijk").replace("%(ext)s", "webm"), "audio");
      return { code: 0, stdout: "", stderr: "" };
    };

    const { ctx, events } = makeCtx({ executor: flaky });
    const result = await executeJob(makeJob({ entryIds: ["abcdefghijk"] }), ctx);
    expect(result.count).toBe(1);
    expect(calls).toBe(2);
    expect(events.some((event) => /tv_embedded/.test(event.message))).toBe(true);
  });

  it("skips an unavailable track and still finishes the rest", async () => {
    const stub: Executor = async (command, args, onLine) => {
      if (args.includes("--dump-single-json")) {
        return {
          code: 0,
          stdout: JSON.stringify({
            id: "PL1234567890",
            title: "Test playlist",
            entries: [
              { id: "abcdefghijk", title: "Good track", duration: 10 },
              { id: "klmnopqrstu", title: "Unavailable", duration: 10 },
            ],
          }),
          stderr: "",
        };
      }
      if (command === "ffmpeg") {
        await writeFile(String(args.at(-1) ?? "out.mp3"), "audio");
        return { code: 0, stdout: "", stderr: "" };
      }
      const url = String(args.at(-1) ?? "");
      if (url.includes("klmnopqrstu")) {
        onLine("ERROR: [youtube] klmnopqrstu: This video is not available");
        return { code: 1, stdout: "", stderr: "This video is not available" };
      }
      const template = String(args[args.indexOf("-o") + 1] ?? "out.%(ext)s");
      await writeFile(template.replace("%(id)s", "abcdefghijk").replace("%(ext)s", "webm"), "audio");
      return { code: 0, stdout: "", stderr: "" };
    };

    const { ctx, events } = makeCtx({ executor: stub });
    const result = await executeJob(makeJob({ entryIds: ["abcdefghijk", "klmnopqrstu"] }), ctx);
    expect(result.count).toBe(1);
    expect(result.skipped).toHaveLength(1);
    expect(result.skipped?.[0]?.id).toBe("klmnopqrstu");
    expect(events.some((event) => /Skipping klmnopqrstu/.test(event.message))).toBe(true);
  });

  it("skips tracks that are already in the download cache", async () => {
    const cache = new TrackCache(path.join(dir, "cache2"));
    await writeFile(path.join(dir, "seed.webm"), "audio");
    cache.put("abcdefghijk", "mp3", "192k", "raw", path.join(dir, "seed.webm"), "webm");

    let downloadCalls = 0;
    const stub: Executor = async (command, args, onLine) => {
      if (args.includes("--dump-single-json")) {
        return {
          code: 0,
          stdout: JSON.stringify({
            id: "PL1234567890",
            title: "Test playlist",
            entries: [
              { id: "abcdefghijk", title: "First", duration: 10 },
              { id: "klmnopqrstu", title: "Second", duration: 10 },
            ],
          }),
          stderr: "",
        };
      }
      if (command === "ffmpeg") {
        await writeFile(String(args.at(-1) ?? "out.mp3"), "audio");
        return { code: 0, stdout: "", stderr: "" };
      }
      downloadCalls += 1;
      const template = String(args[args.indexOf("-o") + 1] ?? "out.%(ext)s");
      const id = new URL(String(args.at(-1) ?? "https://x/?v=unknown")).searchParams.get("v") ?? "unknown";
      await writeFile(template.replace("%(id)s", id).replace("%(ext)s", "webm"), "audio");
      return { code: 0, stdout: "", stderr: "" };
    };

    const { ctx } = makeCtx({ executor: stub, cache });
    const result = await executeJob(makeJob({ entryIds: ["abcdefghijk", "klmnopqrstu"] }), ctx);
    expect(result.count).toBe(2);
    expect(downloadCalls).toBe(1);
  });

  it("caps parallel downloads at the configured concurrency", async () => {
    let active = 0;
    let peak = 0;
    const slow: Executor = async (command, args, onLine) => {
      if (args.includes("--dump-single-json")) {
        return {
          code: 0,
          stdout: JSON.stringify({
            id: "PL1234567890",
            title: "Test playlist",
            entries: [
              { id: "abcdefghijk", title: "First", duration: 10 },
              { id: "klmnopqrstu", title: "Second", duration: 10 },
              { id: "uvwxyz12345", title: "Third", duration: 10 },
            ],
          }),
          stderr: "",
        };
      }
      if (command === "ffmpeg") {
        await writeFile(String(args.at(-1) ?? "out.mp3"), "audio");
        return { code: 0, stdout: "", stderr: "" };
      }
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 25));
      active -= 1;
      const template = String(args[args.indexOf("-o") + 1] ?? "out.%(ext)s");
      const id = new URL(String(args.at(-1) ?? "https://x/?v=unknown")).searchParams.get("v") ?? "unknown";
      await writeFile(template.replace("%(id)s", id).replace("%(ext)s", "webm"), "audio");
      return { code: 0, stdout: "", stderr: "" };
    };

    const { ctx } = makeCtx({ executor: slow, downloadConcurrency: 2 });
    const result = await executeJob(makeJob(), ctx);
    expect(result.count).toBe(3);
    expect(peak).toBeLessThanOrEqual(2);
    expect(peak).toBeGreaterThan(1);
  });
});
