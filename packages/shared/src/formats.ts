import {
  MP3_QUALITIES,
  MP4_QUALITIES,
  type Format,
  type Mp3Quality,
  type Mp4Quality,
  type Quality,
} from "./types.js";

export interface FormatOption {
  value: Quality;
  label: string;
  detail: string;
}

const MP3_OPTIONS: readonly FormatOption[] = [
  { value: "128k", label: "128 kbps", detail: "Smallest · spoken word" },
  { value: "192k", label: "192 kbps", detail: "Balanced · default" },
  { value: "320k", label: "320 kbps", detail: "Highest · closest to source" },
];

const MP4_OPTIONS: readonly FormatOption[] = [
  { value: "360p", label: "360p", detail: "Smallest · audio-first" },
  { value: "720p", label: "720p", detail: "Balanced · default" },
  { value: "1080p", label: "1080p", detail: "Highest available" },
];

export function resolveFormats(format: Format): readonly FormatOption[] {
  return format === "mp3" ? MP3_OPTIONS : MP4_OPTIONS;
}

export function defaultQuality(format: Format): Quality {
  return format === "mp3" ? "192k" : "720p";
}

/** yt-dlp postprocessor flag value for an MP3 quality. */
export function audioQualityFlag(quality: Mp3Quality): string {
  return quality;
}

/** yt-dlp format selector for an MP4 quality, with a height ceiling. */
export function videoFormatSelector(quality: Mp4Quality): string {
  const height = quality.replace("p", "");
  return `bestvideo[height<=${height}]+bestaudio/best[height<=${height}]/best`;
}
