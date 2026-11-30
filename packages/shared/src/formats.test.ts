import { describe, expect, it } from "vitest";
import { audioQualityFlag, defaultQuality, resolveFormats, videoFormatSelector } from "./formats.js";
import { formatBytes, formatDuration, formatLogTime, clampPercent } from "./format.js";
import { isQualityForFormat } from "./types.js";

describe("formats", () => {
  it("returns the right quality options per format", () => {
    expect(resolveFormats("mp3").map((o) => o.value)).toEqual(["128k", "192k", "320k"]);
    expect(resolveFormats("mp4").map((o) => o.value)).toEqual(["360p", "720p", "1080p"]);
  });

  it("picks balanced defaults", () => {
    expect(defaultQuality("mp3")).toBe("192k");
    expect(defaultQuality("mp4")).toBe("720p");
  });

  it("rejects qualities from the other format", () => {
    expect(isQualityForFormat("mp3", "192k")).toBe(true);
    expect(isQualityForFormat("mp3", "720p")).toBe(false);
    expect(isQualityForFormat("mp4", "720p")).toBe(true);
    expect(isQualityForFormat("mp4", "320k")).toBe(false);
  });

  it("builds yt-dlp flags", () => {
    expect(audioQualityFlag("320k")).toBe("320k");
    expect(videoFormatSelector("720p")).toContain("height<=720");
  });
});

describe("display helpers", () => {
  it("formats bytes", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(5 * 1024 * 1024)).toBe("5.0 MB");
  });

  it("formats durations", () => {
    expect(formatDuration(null)).toBe("--:--");
    expect(formatDuration(212)).toBe("3:32");
    expect(formatDuration(3725)).toBe("1:02:05");
  });

  it("formats a deterministic UTC log time", () => {
    expect(formatLogTime("2026-01-02T03:04:05.000Z")).toBe("03:04:05");
    expect(formatLogTime("not-a-date")).toBe("--:--:--");
  });

  it("clamps percentages", () => {
    expect(clampPercent(-4)).toBe(0);
    expect(clampPercent(140)).toBe(100);
    expect(clampPercent(12.34)).toBe(12.3);
  });
});
