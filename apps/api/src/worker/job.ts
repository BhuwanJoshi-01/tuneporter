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
} from "@tuneporter/shared";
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
  /** Preferred yt-dlp YouTube client (DASH, best quality). Null uses yt-dlp's default. */
  playerClient: string | null;
  /** Client tried when the preferred stream returns HTTP 403. Null disables retry. */
  fallbackClient: string | null;
  setProgress: (percent: number) => void;
  publishFile: (filePath: string, fileName: string, format: Format, count: number) => JobResult;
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

/** Runs one job end to end: resolve → download → convert → archive → publish. */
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
    throw new Error(`This source exceeds the ${ctx.maxEntries}-track limit.`);
  }

  emit(
    "selection.accepted",
    "info",
    `${selected.length} ${selected.length === 1 ? "track" : "tracks"} selected · ${job.request.format.toUpperCase()} ${job.request.quality}`,
    { count: selected.length },
  );

  await mkdir(ctx.workDir, { recursive: true });
  const files: ArchiveFile[] = [];
  const ffmpegLocation = path.isAbsolute(ctx.ffmpegBin) ? ctx.ffmpegBin : null;
  let retriedOnce = false;

  for (const [offset, entry] of selected.entries()) {
    const position = offset + 1;
    const overall = (offset / selected.length) * 100;
    ctx.setProgress(clampPercent(overall));
    emit(
      "download.start",
      "info",
      `[${String(position).padStart(2, "0")}/${String(selected.length).padStart(2, "0")}] ${entry.title}`,
      { index: position, total: selected.length },
    );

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
        args.push(
          "-f",
          "bestaudio/best",
          "--extract-audio",
          "--audio-format",
          "mp3",
          "--audio-quality",
          audioQualityFlag(isMp3Quality(job.request.quality) ? job.request.quality : "192k"),
        );
      } else {
        // The android client only exposes the progressive 360p stream; the fallback
        // must not ask for DASH formats that it cannot see.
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

        if (line.startsWith("[ExtractAudio]") || line.startsWith("[ffmpeg]")) {
          if (!convertStarted) {
            convertStarted = true;
            emit("convert.start", "info", "Converting audio to MP3…", { index: position });
          }
        }

        const progress = parseProgress(line);
        if (progress && progress.total > 0) {
          const percent = Math.floor(clampPercent((progress.downloaded / progress.total) * 100));
          if (percent > lastPercent && percent % 5 === 0) {
            lastPercent = percent;
            emit(
              "download.progress",
              "dim",
              `  ${String(percent).padStart(3)}% · ${formatBytes(progress.downloaded)} / ${formatBytes(progress.total)}${progress.speed ? ` · ${progress.speed}` : ""}`,
              { index: position, percent },
            );
            ctx.setProgress(clampPercent(overall + percent / selected.length));
          }
        }
      });
      return { result, tail };
    };

    let attempt = await runAttempt(ctx.playerClient, false);
    if (isForbidden(attempt.result, attempt.tail) && ctx.fallbackClient) {
      emit(
        "worker.note",
        "warn",
        "HTTP 403 from the preferred stream · retrying with a compatible YouTube client",
        { index: position },
      );
      await removePartialFiles(ctx.workDir, entry.id);
      attempt = await runAttempt(ctx.fallbackClient, true);
      if (attempt.result.code === 0) {
        emit(
          "worker.note",
          "warn",
          job.request.format === "mp4"
            ? "Compatible stream used · MP4 may be capped at 360p. Add a cookies file for higher resolutions."
            : "Compatible stream used · audio extracted successfully.",
          { index: position },
        );
        retriedOnce = true;
      }
    }

    if (attempt.result.code !== 0) {
      const errorLine = attempt.tail.filter((line) => /ERROR|error/i.test(line)).slice(-1)[0];
      throw new Error(errorLine?.slice(0, 300) ?? `Download failed for ${entry.title}.`);
    }

    const created = (await readdir(ctx.workDir)).find((name) =>
      new RegExp(`^${escapeRegExp(entry.id)}\\.${job.request.format}$`, "i").test(name),
    );
    if (!created) throw new Error(`No ${job.request.format.toUpperCase()} file was produced for ${entry.title}.`);

    const filePath = path.join(ctx.workDir, created);
    const info = await stat(filePath);
    emit(
      "download.done",
      "success",
      `  saved ${created} · ${formatBytes(info.size)}`,
      { index: position, bytes: info.size },
    );
    emit(
      "convert.done",
      "success",
      job.request.format === "mp3" ? "  MP3 ready" : "  MP4 muxed and ready",
      { index: position },
    );
    files.push({ path: filePath, name: safeName(entry.title, entry.index, job.request.format) });
    ctx.setProgress(clampPercent(((offset + 1) / selected.length) * 100));
  }

  if (retriedOnce) {
    emit("worker.note", "warn", "Some tracks used a compatible stream because the preferred one was blocked.");
  }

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
    for (const file of files) {
      emit("archive.add", "dim", `  + ${file.name}`);
    }
    await createZip(files, outputPath);
    emit("archive.done", "success", "  ZIP ready");
  }

  return ctx.publishFile(outputPath, outputName, job.request.format, files.length);
}
