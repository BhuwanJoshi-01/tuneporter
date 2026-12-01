/** Shared contracts between the web app and the API. No runtime dependencies. */

export type Format = "mp3" | "mp4";
export type Mp3Quality = "128k" | "192k" | "320k";
export type Mp4Quality = "360p" | "720p" | "1080p";
export type Quality = Mp3Quality | Mp4Quality;

export interface VideoEntry {
  /** 1-based position in the playlist, stable across selection. */
  index: number;
  /** YouTube video id (11 characters). */
  id: string;
  title: string;
  /** Seconds, or null when YouTube does not expose a duration. */
  duration: number | null;
  /** Direct watch URL of the entry. */
  url: string;
  /** Small thumbnail URL, or null. */
  thumbnail: string | null;
}

export interface ProbeResult {
  kind: "video" | "playlist";
  id: string;
  title: string;
  entries: VideoEntry[];
  sourceUrl: string;
  webpageUrl: string;
}

export interface JobRequest {
  sourceUrl: string;
  /** Entry ids to download; null means every entry in the source. */
  entryIds: string[] | null;
  format: Format;
  quality: Quality;
}

export type JobState = "queued" | "running" | "ready" | "error";

export interface SkippedTrack {
  id: string;
  title: string;
  reason: string;
}

export interface JobResult {
  /** Name of the file the browser downloads. */
  fileName: string;
  /** Size in bytes. */
  fileSize: number;
  format: Format;
  count: number;
  /** Opaque, expiring token used by the download route. */
  token: string;
  /** ISO timestamp after which the token and file are removed. */
  expiresAt: string;
  /** Tracks that could not be downloaded; safe to retry on a later resume. */
  skipped?: SkippedTrack[];
}

export interface Job {
  id: string;
  state: JobState;
  createdAt: string;
  updatedAt: string;
  request: JobRequest;
  result: JobResult | null;
  error: string | null;
  /** 0-100. */
  progress: number;
}

export type JobEventType =
  | "job.queued"
  | "source.resolved"
  | "selection.accepted"
  | "download.start"
  | "download.progress"
  | "download.done"
  | "convert.start"
  | "convert.done"
  | "archive.add"
  | "archive.done"
  | "job.ready"
  | "job.error"
  | "worker.note";

export type LogLevel = "info" | "success" | "warn" | "error" | "dim";

export interface JobEvent {
  type: JobEventType;
  level: LogLevel;
  message: string;
  ts: string;
  jobId: string;
  /** Optional machine-readable values; never interpreted by the UI as HTML. */
  data?: Record<string, string | number | boolean | null>;
}

export const isFormat = (value: unknown): value is Format =>
  value === "mp3" || value === "mp4";

export const MP3_QUALITIES: readonly Mp3Quality[] = ["128k", "192k", "320k"];
export const MP4_QUALITIES: readonly Mp4Quality[] = ["360p", "720p", "1080p"];

export const isQuality = (value: unknown): value is Quality =>
  typeof value === "string" &&
  (MP3_QUALITIES.some((q) => q === value) || MP4_QUALITIES.some((q) => q === value));

export const isMp3Quality = (value: Quality): value is Mp3Quality =>
  MP3_QUALITIES.some((q) => q === value);

export const isMp4Quality = (value: Quality): value is Mp4Quality =>
  MP4_QUALITIES.some((q) => q === value);

export const isQualityForFormat = (format: Format, quality: Quality): boolean =>
  format === "mp3"
    ? MP3_QUALITIES.some((q) => q === quality)
    : MP4_QUALITIES.some((q) => q === quality);

export const MAX_PLAYLIST_SIZE = 200;
