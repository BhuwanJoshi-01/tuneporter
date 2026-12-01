import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import type { Format, Quality } from "@tuneporter/shared";

export type CachePhase = "raw" | "final";

const SAFE_ID = /^[A-Za-z0-9_-]{11}$/;
const SAFE_FORMAT = /^(mp3|mp4)$/;
const SAFE_QUALITY = /^(128k|192k|320k|360p|720p|1080p)$/;
const SAFE_EXTENSION = /^[A-Za-z0-9]{1,5}$/;

/**
 * Filesystem-backed download cache. The files are their own index, so the cache
 * needs no database and survives restarts. Keys include format and quality.
 */
export class TrackCache {
  constructor(private readonly root: string) {
    mkdirSync(root, { recursive: true });
  }

  private prefix(id: string, format: Format, quality: Quality, phase: CachePhase): string {
    if (
      !SAFE_ID.test(id) ||
      !SAFE_FORMAT.test(format) ||
      !SAFE_QUALITY.test(quality) ||
      (phase !== "raw" && phase !== "final")
    ) {
      throw new Error("Invalid cache key.");
    }
    return `${id}-${phase}-${quality}`;
  }

  get(id: string, format: Format, quality: Quality, phase: CachePhase): string | null {
    if (!SAFE_ID.test(id) || !SAFE_FORMAT.test(format) || !SAFE_QUALITY.test(quality)) return null;
    const prefix = `${this.prefix(id, format, quality, phase)}.`;
    const name = readdirSync(this.root).find((entry) => entry.startsWith(prefix));
    if (!name) return null;
    const filePath = path.join(this.root, name);
    return existsSync(filePath) ? filePath : null;
  }

  put(
    id: string,
    format: Format,
    quality: Quality,
    phase: CachePhase,
    sourcePath: string,
    extension: string,
  ): string {
    if (!SAFE_EXTENSION.test(extension)) throw new Error("Invalid cache file extension.");
    const target = path.join(this.root, `${this.prefix(id, format, quality, phase)}.${extension}`);
    if (!existsSync(target)) copyFileSync(sourcePath, target);
    return target;
  }

  /** Pull finished/partial files out of an old job directory after a crash. */
  importFrom(jobDir: string, format: Format, quality: Quality, minBytes = 20_000): number {
    let imported = 0;
    for (const name of readdirSync(jobDir)) {
      const match = /^([A-Za-z0-9_-]{11})\.([A-Za-z0-9]+)$/.exec(name);
      if (!match) continue;
      const id = match[1];
      const extension = match[2];
      if (!id || !extension) continue;
      const source = path.join(jobDir, name);
      if (!existsSync(source) || statSync(source).size < minBytes) continue;
      const phase: CachePhase = extension === format ? "final" : "raw";
      this.put(id, format, quality, phase, source, extension);
      imported += 1;
    }
    return imported;
  }
}
