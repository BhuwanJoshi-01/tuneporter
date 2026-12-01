import path from "node:path";

const number = (name: string, fallback: number): number => {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

const optional = (name: string): string | null => {
  const raw = process.env[name];
  return raw && raw.trim() !== "" ? raw.trim() : null;
};

/** Opt-in profile for someone who exposes their own instance to other people. */
export const publicDemo = /^(1|true|yes)$/i.test(process.env.PUBLIC_DEMO ?? "");

const cap = (value: number, maximum: number): number => Math.min(value, maximum);

export const config = {
  host: process.env.HOST ?? "0.0.0.0",
  port: number("PORT", 3000),
  corsOrigin: (process.env.CORS_ORIGIN ??
    "http://localhost:5173,http://localhost:4173,https://bhuwanjoshi-01.github.io")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  dataDir: path.resolve(process.env.DATA_DIR ?? path.join(process.cwd(), "data")),
  /** How long a finished file stays downloadable. */
  fileTtlMs: publicDemo
    ? cap(number("FILE_TTL_MS", 60 * 60 * 1000), 15 * 60 * 1000)
    : number("FILE_TTL_MS", 60 * 60 * 1000),
  /** Job cap. Strictly limited in the public demo profile. */
  maxPlaylistSize: publicDemo ? cap(number("MAX_PLAYLIST_SIZE", 1000), 20) : number("MAX_PLAYLIST_SIZE", 1000),
  /** Metadata entries requested from YouTube; deliberately larger than the job cap. */
  probeMaxEntries: publicDemo ? cap(number("PROBE_MAX_ENTRIES", 5000), 50) : number("PROBE_MAX_ENTRIES", 5000),
  maxConcurrentJobs: publicDemo ? cap(number("MAX_CONCURRENT_JOBS", 2), 1) : number("MAX_CONCURRENT_JOBS", 2),
  /** Parallel downloads inside one job. */
  trackConcurrency: publicDemo ? cap(number("TRACK_CONCURRENCY", 2), 1) : number("TRACK_CONCURRENCY", 2),
  /** Parallel ffmpeg conversions after all downloads finish. */
  convertConcurrency: publicDemo ? cap(number("CONVERT_CONCURRENCY", 2), 1) : number("CONVERT_CONCURRENCY", 2),
  rateLimitPerMinute: publicDemo ? cap(number("RATE_LIMIT_PER_MINUTE", 30), 10) : number("RATE_LIMIT_PER_MINUTE", 30),
  publicDemo,
  ytdlpBin: process.env.YTDLP_BIN ?? "yt-dlp",
  ffmpegBin: process.env.FFMPEG_BIN ?? "ffmpeg",
  cookiesFile: optional("YTDLP_COOKIES_FILE"),
  /** Preferred YouTube client for yt-dlp. Empty uses yt-dlp's default (best quality). */
  playerClient: optional("YTDLP_PLAYER_CLIENT"),
  /** Tried automatically when the preferred stream returns HTTP 403. */
  fallbackClient: optional("YTDLP_FALLBACK_CLIENT") ?? "android",
} as const;

export type Config = typeof config;
