import { randomUUID } from "node:crypto";
import { statSync } from "node:fs";
import { copyFile, mkdtemp as mkdtempAsync, mkdir as mkdirAsync, rm as rmAsync } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  formatBytes,
  isFormat,
  isQuality,
  isQualityForFormat,
  parseYouTubeUrl,
  type Format,
  type JobResult,
  type Quality,
} from "@tuneporter/shared";
import { TrackCache } from "./cache.js";
import { config } from "./config.js";
import { executeJob } from "./worker/job.js";
import { probeSource } from "./worker/probe.js";
import { realExecutor } from "./worker/runner.js";

const [command, ...rest] = process.argv.slice(2);

const flag = (name: string, fallback: string | null = null): string | null => {
  const index = rest.indexOf(`--${name}`);
  return index >= 0 ? (rest[index + 1] ?? fallback) : fallback;
};

const usage = (): void => {
  console.log(`tuneporter cli

Usage:
  cli probe <url>                          Print playlist metadata as JSON
  cli download <url> [options]             Download straight to a folder
  cli health --api <url>                   Check a running API

Options for download:
  --format mp3|mp4        default: mp3
  --quality 192k|720p…    default: 192k for mp3, 720p for mp4
  --out <directory>       default: ./downloads
`);
};

async function probe(url: string): Promise<void> {
  const parsed = parseYouTubeUrl(url);
  if (!parsed.ok) throw new Error(parsed.message);
  const outcome = await probeSource(
    url,
    parsed.canonical,
    realExecutor,
    config.probeMaxEntries,
    config.cookiesFile,
    config.ytdlpBin,
    config.playerClient,
  );
  if (!outcome.ok) throw new Error(outcome.message);
  console.log(JSON.stringify(outcome.result, null, 2));
}

async function download(url: string): Promise<void> {
  const parsed = parseYouTubeUrl(url);
  if (!parsed.ok) throw new Error(parsed.message);

  const format = (flag("format", "mp3") ?? "mp3") as Format;
  const quality = (flag("quality", format === "mp3" ? "192k" : "720p") ?? "192k") as Quality;
  if (!isFormat(format) || !isQuality(quality) || !isQualityForFormat(format, quality)) {
    throw new Error("Invalid format or quality.");
  }

  const outDir = path.resolve(flag("out", "./downloads") ?? "./downloads");
  await mkdirAsync(outDir, { recursive: true });
  const workDir = await mkdtempAsync(path.join(tmpdir(), "tuneporter-cli-"));
  let publishedPath: string | null = null;

  try {
    const result = await executeJob(
      {
        id: randomUUID(),
        state: "running",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        request: { sourceUrl: url, entryIds: null, format, quality },
        result: null,
        error: null,
        progress: 0,
      },
      {
        executor: realExecutor,
        emit: (event) => console.log(`[${event.level.toUpperCase().padEnd(7)}] ${event.message}`),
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
        cache: new TrackCache(path.join(config.dataDir, "cache")),
        setProgress: () => {},
        publishFile: (filePath, fileName, fileFormat, count, skipped): JobResult => {
          publishedPath = filePath;
          return {
            token: "local",
            fileName,
            fileSize: statSync(filePath).size,
            format: fileFormat,
            count,
            expiresAt: new Date().toISOString(),
            skipped,
          };
        },
      },
    );
    if (!publishedPath) throw new Error("No output file was produced.");
    const target = path.join(outDir, result.fileName);
    await copyFile(publishedPath, target);
    console.log(`\nSaved ${target} (${formatBytes(statSync(target).size)})`);
  } finally {
    await rmAsync(workDir, { recursive: true, force: true });
  }
}

async function health(api: string): Promise<void> {
  const response = await fetch(`${api.replace(/\/$/, "")}/api/health`);
  console.log(await response.text());
}

try {
  if (!command || command === "--help" || command === "help") {
    usage();
  } else if (command === "probe") {
    const url = rest[0];
    if (!url) throw new Error("probe needs a URL");
    await probe(url);
  } else if (command === "download") {
    const url = rest[0];
    if (!url) throw new Error("download needs a URL");
    await download(url);
  } else if (command === "health") {
    await health(flag("api", "http://localhost:3000") ?? "http://localhost:3000");
  } else {
    usage();
    process.exitCode = 1;
  }
} catch (error) {
  console.error(`error: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
