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
  fileTtlMs: number("FILE_TTL_MS", 60 * 60 * 1000),
  maxPlaylistSize: number("MAX_PLAYLIST_SIZE", 1000),
  /** Metadata entries requested from YouTube; deliberately larger than the job cap. */
  probeMaxEntries: number("PROBE_MAX_ENTRIES", 5000),
  maxConcurrentJobs: number("MAX_CONCURRENT_JOBS", 2),
  /** Parallel downloads inside one job. */
  trackConcurrency: number("TRACK_CONCURRENCY", 2),
  /** Parallel ffmpeg conversions after all downloads finish. */
  convertConcurrency: number("CONVERT_CONCURRENCY", 2),
  rateLimitPerMinute: number("RATE_LIMIT_PER_MINUTE", 30),
  ytdlpBin: process.env.YTDLP_BIN ?? "yt-dlp",
  ffmpegBin: process.env.FFMPEG_BIN ?? "ffmpeg",
  cookiesFile: optional("YTDLP_COOKIES_FILE"),
  /** Preferred YouTube client for yt-dlp. Empty uses yt-dlp's default (best quality). */
  playerClient: optional("YTDLP_PLAYER_CLIENT"),
  /** Tried automatically when the preferred stream returns HTTP 403. */
  fallbackClient: optional("YTDLP_FALLBACK_CLIENT") ?? "android",
} as const;

export type Config = typeof config;
