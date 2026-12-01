import { existsSync } from "node:fs";
import { mkdir, readdir, stat, unlink } from "node:fs/promises";
import path from "node:path";
import {
  audioQualityFlag,
  clampPercent,
  formatBytes,
  isMp3Quality,
  isMp4Quality,
  videoFormatSelector,
  type Format,
  type Job,
  type JobEventType,
  type JobResult,
  type LogLevel,
  type SkippedTrack,
  type VideoEntry,
} from "@tuneporter/shared";
import { TrackCache } from "../cache.js";
import { makeEvent } from "../events.js";
import { createZip, type ArchiveFile } from "./archive.js";
import { probeSource } from "./probe.js";
import type { CommandResult, Executor } from "./runner.js";

export interface JobContext {
  executor: Executor;
  emit: (event: ReturnType<typeof makeEvent>) => void;
  now: () => string;
  workDir: string;
  maxEntries: number;
  cookiesFile: string | null;
  ytdlpBin: string;
  ffmpegBin: string;
  /** Preferred yt-dlp YouTube client. Null uses yt-dlp's default. */
  playerClient: string | null;
  /** Client tried when the preferred stream returns HTTP 403. Null disables retry. */
  fallbackClient: string | null;
  /** Parallel downloads inside this job. */
  downloadConcurrency: number;
  /** Parallel ffmpeg conversions after the download phase. */
  convertConcurrency: number;
  /** Reuses previously downloaded tracks across jobs and restarts. */
  cache: TrackCache;
  setProgress: (percent: number) => void;
  publishFile: (
    filePath: string,
    fileName: string,
    format: Format,
    count: number,
    skipped: SkippedTrack[],
  ) => JobResult;
}

const PROGRESS_PREFIX = "TP|";

function safeName(title: string, index: number, format: Format): string {
  const cleaned = title
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 110);
  return `${String(index).padStart(2, "0")} - ${cleaned || "track"}.${format}`;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Bounded worker pool: keeps memory flat no matter how long the playlist is. */
async function mapWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const poolSize = Math.max(1, Math.min(concurrency, items.length));
  const workers = Array.from({ length: poolSize }, async () => {
    while (true) {
      const index = cursor;
      cursor += 1;
      const item = items[index];
      if (item === undefined) return;
      results[index] = await worker(item, index);
    }
  });
  await Promise.all(workers);
  return results;
}

interface ParsedProgress {
  downloaded: number;
  total: number;
  speed: string;
}

function parseProgress(line: string): ParsedProgress | null {
  if (!line.startsWith(PROGRESS_PREFIX)) return null;
  const parts = line.split("|");
  const downloaded = Number(parts[2] ?? 0);
  const total = Number(parts[3] ?? 0);
  if (!Number.isFinite(downloaded) || !Number.isFinite(total)) return null;
  const rawSpeed = parts[4] ?? "";
  const numericSpeed = Number(rawSpeed);
  const speed =
    rawSpeed !== "" && Number.isFinite(numericSpeed) && numericSpeed > 0
      ? `${formatBytes(numericSpeed)}/s`
      : "";
  return { downloaded, total, speed };
}

const isForbidden = (result: CommandResult, tail: readonly string[]): boolean =>
  result.code !== 0 && /403|Forbidden/i.test(`${result.stderr} ${tail.join(" ")}`);

async function removePartialFiles(workDir: string, id: string): Promise<void> {
  for (const name of await readdir(workDir)) {
    if (name.startsWith(`${id}.`)) {
      await unlink(path.join(workDir, name)).catch(() => undefined);
    }
  }
}

interface Downloaded {
  entry: VideoEntry;
  rawPath: string;
}

interface Skipped {
  skipped: true;
  entry: VideoEntry;
  reason: string;
}

type DownloadOutcome = Downloaded | Skipped;

const isSkipped = (outcome: DownloadOutcome): outcome is Skipped => "skipped" in outcome;

/** One job: resolve → parallel downloads → parallel converts → archive → publish. */
export async function executeJob(job: Job, ctx: JobContext): Promise<JobResult> {
  const emit = (
    type: JobEventType,
    level: LogLevel,
    message: string,
    data?: Record<string, string | number | boolean | null>,
  ): void => ctx.emit(makeEvent(type, level, message, job.id, data, ctx.now));

  emit("source.resolved", "info", "Resolving source and reading track list…");
  const probe = await probeSource(
    job.request.sourceUrl,
    job.request.sourceUrl,
    ctx.executor,
    ctx.maxEntries,
    ctx.cookiesFile,
    ctx.ytdlpBin,
    ctx.playerClient,
  );
  if (!probe.ok) throw new Error(probe.message);

  const requested = job.request.entryIds;
  const selected = requested === null
    ? probe.result.entries
    : probe.result.entries.filter((entry) => requested.includes(entry.id));

  if (selected.length === 0) throw new Error("None of the selected tracks could be found.");
  if (selected.length > ctx.maxEntries) {
    throw new Error(`This selection has ${selected.length} tracks; the limit is ${ctx.maxEntries}. Narrow the selection or raise MAX_PLAYLIST_SIZE.`);
  }

  emit(
    "selection.accepted",
    "info",
    `${selected.length} ${selected.length === 1 ? "track" : "tracks"} selected · ${job.request.format.toUpperCase()} ${job.request.quality}`,
    { count: selected.length },
  );

  await mkdir(ctx.workDir, { recursive: true });
  const ffmpegLocation = path.isAbsolute(ctx.ffmpegBin) ? ctx.ffmpegBin : null;
  const progressByEntry = new Map<string, number>();
  const overallDownload = (): number =>
    clampPercent(
      0.7 *
        (Array.from(progressByEntry.values()).reduce((sum, value) => sum + value, 0) /
          Math.max(1, selected.length)),
    );
  let retriedOnce = false;
  // MP3 only needs an audio stream, which the progressive "android" client always
  // exposes. Starting with it avoids a guaranteed 403 from the DASH client.
  const preferredClient =
    job.request.format === "mp3" && ctx.playerClient === null ? ctx.fallbackClient : ctx.playerClient;

  emit(
    "worker.note",
    "info",
    `Download phase · up to ${ctx.downloadConcurrency} ${ctx.downloadConcurrency === 1 ? "worker" : "workers"} in parallel`,
  );

  // ---- Phase 1: download every selected stream ---------------------------------
  const downloadEntry = async (entry: VideoEntry, index: number): Promise<Downloaded> => {
      const position = index + 1;
      emit(
        "download.start",
        "info",
        `[${String(position).padStart(2, "0")}/${String(selected.length).padStart(2, "0")}] ${entry.title}`,
        { index: position, total: selected.length },
      );

      const cachedRaw = ctx.cache.get(entry.id, job.request.format, job.request.quality, "raw");
      if (cachedRaw && existsSync(cachedRaw)) {
        emit("worker.note", "info", `  cache hit · ${entry.id} already downloaded`);
        progressByEntry.set(entry.id, 100);
        const overall = overallDownload();
        ctx.setProgress(overall);
        emit("download.done", "success", `  cache hit · ${entry.id}`, { index: position, overall });
        return { entry, rawPath: cachedRaw };
      }

      let convertStarted = false;

      const runAttempt = async (
        client: string | null,
        progressiveFallback: boolean,
      ): Promise<{ result: CommandResult; tail: string[] }> => {
        const args = [
          "--no-playlist",
          "--no-warnings",
          "--no-part",
          "--newline",
          "--progress",
          "--progress-template",
          `${PROGRESS_PREFIX}%(progress.status)s|%(progress.downloaded_bytes)s|%(progress.total_bytes)s|%(progress.speed)s|%(progress.eta)s`,
          ...(ctx.cookiesFile ? ["--cookies", ctx.cookiesFile] : []),
          ...(ffmpegLocation ? ["--ffmpeg-location", ffmpegLocation] : []),
          "-o",
          path.join(ctx.workDir, "%(id)s.%(ext)s"),
        ];

        if (job.request.format === "mp3") {
          args.push("-f", "bestaudio/best");
        } else {
          const selector = progressiveFallback
            ? "best"
            : videoFormatSelector(isMp4Quality(job.request.quality) ? job.request.quality : "720p");
          args.push("-f", selector, "--merge-output-format", "mp4");
        }
        if (client) args.push("--extractor-args", `youtube:player_client=${client}`);
        args.push(entry.url);

        const tail: string[] = [];
        let lastPercent = -1;
        const result = await ctx.executor(ctx.ytdlpBin, args, (line: string) => {
          tail.push(line);
          if (tail.length > 40) tail.shift();

          if (job.request.format === "mp4" && (line.startsWith("[Merger]") || line.startsWith("[ffmpeg]"))) {
            if (!convertStarted) {
              convertStarted = true;
              emit("convert.start", "info", "Muxing video and audio into MP4…", { index: position });
            }
          }

          const progress = parseProgress(line);
          if (progress && progress.total > 0) {
            const percent = Math.floor(clampPercent((progress.downloaded / progress.total) * 100));
            if (percent > lastPercent && percent % 5 === 0) {
              lastPercent = percent;
              progressByEntry.set(entry.id, percent);
              const overall = overallDownload();
              ctx.setProgress(overall);
              emit(
                "download.progress",
                "dim",
                `  ${String(percent).padStart(3)}% · ${formatBytes(progress.downloaded)} / ${formatBytes(progress.total)}${progress.speed ? ` · ${progress.speed}` : ""} · ${entry.id}`,
                { index: position, percent, overall },
              );
            }
          }
        });
        return { result, tail };
      };

      let attempt = await runAttempt(preferredClient, false);
      if (isForbidden(attempt.result, attempt.tail) && ctx.fallbackClient) {
        emit(
          "worker.note",
          "warn",
          `HTTP 403 from the preferred stream · retrying ${entry.id} with a compatible client`,
          { index: position },
        );
        await removePartialFiles(ctx.workDir, entry.id);
        attempt = await runAttempt(ctx.fallbackClient, true);
        if (attempt.result.code === 0) {
          emit(
            "worker.note",
            "warn",
            job.request.format === "mp4"
              ? `Compatible stream used for ${entry.id} · MP4 may be capped at 360p. Add a cookies file for higher resolutions.`
              : `Compatible stream used for ${entry.id} · audio downloaded.`,
            { index: position },
          );
          retriedOnce = true;
        }
      }

      // YouTube occasionally returns an empty format list under load. Retry once
      // more with a different client after a short pause before giving up.
      const noFormats =
        attempt.result.code !== 0 &&
        /Requested format is not available|No formats found|no matching format/i.test(
          `${attempt.tail.join(" ")} ${attempt.result.stderr}`,
        );
      if (noFormats && ctx.fallbackClient) {
        emit(
          "worker.note",
          "warn",
          `No usable format from the first client for ${entry.id} · retrying with tv_embedded`,
          { index: position },
        );
        await removePartialFiles(ctx.workDir, entry.id);
        await new Promise((resolve) => setTimeout(resolve, 800));
        attempt = await runAttempt("tv_embedded", true);
        if (attempt.result.code === 0) retriedOnce = true;
      }

      if (attempt.result.code !== 0) {
        const errorLine = attempt.tail.filter((line) => /ERROR|error/i.test(line)).slice(-1)[0];
        throw new Error(errorLine?.slice(0, 300) ?? `Download failed for ${entry.title}.`);
      }

      const rawName = (await readdir(ctx.workDir)).find((name) =>
        new RegExp(`^${escapeRegExp(entry.id)}\\.[A-Za-z0-9]+$`, "i").test(name),
      );
      if (!rawName) throw new Error(`No source file was downloaded for ${entry.title}.`);

      progressByEntry.set(entry.id, 100);
      const rawPath = path.join(ctx.workDir, rawName);
      const rawExtension = rawName.slice(rawName.lastIndexOf(".") + 1);
      ctx.cache.put(entry.id, job.request.format, job.request.quality, "raw", rawPath, rawExtension);
      if (job.request.format === "mp4") {
        ctx.cache.put(entry.id, "mp4", job.request.quality, "final", rawPath, "mp4");
      }
      const info = await stat(rawPath);
      const overall = overallDownload();
      ctx.setProgress(overall);
      emit(
        "download.done",
        "success",
        `  downloaded ${rawName} · ${formatBytes(info.size)}`,
        { index: position, bytes: info.size, overall },
      );
      return { entry, rawPath };
  };

  // One unavailable track must not destroy a 475-track job. Skip it, report it,
  // and keep going; a later resume can retry only the skipped tracks.
  const outcomes = await mapWithConcurrency(
    selected,
    ctx.downloadConcurrency,
    async (entry, index): Promise<DownloadOutcome> => {
      try {
        return await downloadEntry(entry, index);
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        emit(
          "worker.note",
          "warn",
          `Skipping ${entry.id} · ${reason.slice(0, 160)}`,
          { index: index + 1 },
        );
        progressByEntry.set(entry.id, 100);
        const overall = overallDownload();
        ctx.setProgress(overall);
        return { skipped: true, entry, reason: reason.slice(0, 300) };
      }
    },
  );
  const skipped = outcomes.filter(isSkipped);
  const downloaded = outcomes.filter((outcome): outcome is Downloaded => !isSkipped(outcome));
  if (skipped.length > 0) {
    emit(
      "worker.note",
      "warn",
      `${skipped.length} ${skipped.length === 1 ? "track" : "tracks"} skipped · resume later to retry them`,
    );
  }
  if (downloaded.length === 0) {
    throw new Error("No tracks in this selection could be downloaded.");
  }

  ctx.setProgress(70);

  // ---- Phase 2: convert everything after all downloads finish -------------------
  let files: ArchiveFile[];
  if (job.request.format === "mp3") {
    const bitrate = audioQualityFlag(isMp3Quality(job.request.quality) ? job.request.quality : "192k");
    emit("worker.note", "info", `Convert phase · up to ${ctx.convertConcurrency} ffmpeg workers in parallel`);
    let converted = 0;
    files = await mapWithConcurrency(downloaded, ctx.convertConcurrency, async ({ entry, rawPath }, index) => {
      const position = index + 1;
      emit("convert.start", "info", `[${position}/${downloaded.length}] ${entry.title}`, { index: position });

      const cachedFinal = ctx.cache.get(entry.id, "mp3", job.request.quality, "final");
      if (cachedFinal && existsSync(cachedFinal)) {
        await unlink(rawPath).catch(() => undefined);
        converted += 1;
        const overall = clampPercent(70 + (25 * converted) / downloaded.length);
        ctx.setProgress(overall);
        emit("convert.done", "success", `  MP3 ready from cache · ${entry.title}`, { index: position, overall });
        return { path: cachedFinal, name: safeName(entry.title, entry.index, "mp3") };
      }

      const mp3Path = path.join(ctx.workDir, `${entry.id}.mp3`);
      const result = await ctx.executor(
        ctx.ffmpegBin,
        ["-y", "-hide_banner", "-loglevel", "error", "-i", rawPath, "-vn", "-c:a", "libmp3lame", "-b:a", bitrate, mp3Path],
        () => {},
      );
      if (result.code !== 0) throw new Error(`Could not convert ${entry.title} to MP3.`);
      ctx.cache.put(entry.id, "mp3", job.request.quality, "final", mp3Path, "mp3");
      await unlink(rawPath).catch(() => undefined);
      converted += 1;
      const overall = clampPercent(70 + (25 * converted) / downloaded.length);
      ctx.setProgress(overall);
      emit("convert.done", "success", `  MP3 ready · ${entry.title}`, { index: position, overall });
      return { path: mp3Path, name: safeName(entry.title, entry.index, "mp3") };
    });
  } else {
    emit("worker.note", "info", "MP4 files were muxed during download · no second conversion pass needed");
    files = downloaded.map(({ entry, rawPath }) => ({
      path: rawPath,
      name: safeName(entry.title, entry.index, "mp4"),
    }));
    downloaded.forEach(({ entry }, index) => {
      emit("convert.done", "success", `  MP4 ready · ${entry.title}`, { index: index + 1, overall: 95 });
    });
    ctx.setProgress(95);
  }

  if (retriedOnce) {
    emit("worker.note", "warn", "Some tracks used a compatible stream because the preferred one was blocked.");
  }

  // ---- Phase 3: archive ---------------------------------------------------------
  let outputPath: string;
  let outputName: string;
  if (files.length === 1) {
    const only = files[0];
    if (!only) throw new Error("No output file.");
    outputPath = only.path;
    outputName = only.name;
  } else {
    outputName = `tuneporter-${job.request.format}-${selected.length}-tracks.zip`;
    outputPath = path.join(ctx.workDir, outputName);
    emit("worker.note", "info", `Preparing ZIP with ${files.length} ${job.request.format.toUpperCase()} files…`);
    ctx.setProgress(96);
    for (const file of files) emit("archive.add", "dim", `  + ${file.name}`);
    await createZip(files, outputPath);
    ctx.setProgress(99);
    emit("archive.done", "success", "  ZIP ready", { overall: 99 });
  }

  ctx.setProgress(100);
  return ctx.publishFile(
    outputPath,
    outputName,
    job.request.format,
    files.length,
    skipped.map(({ entry, reason }): SkippedTrack => ({ id: entry.id, title: entry.title, reason })),
  );
}
