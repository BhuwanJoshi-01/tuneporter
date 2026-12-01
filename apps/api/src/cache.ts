import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import type { Format, Quality } from "@tuneporter/shared";

export type CachePhase = "raw" | "final";

const SAFE_EXTENSIONS = new Set(["webm", "m4a", "mp4", "mp3", "opus", "ogg", "mkv"]);

/**
 * Filesystem-backed download cache. Filenames are derived from a hash of the
 * key, never from user-controlled text, and extensions come from a fixed
 * allowlist. The files are their own index, so no database is needed.
 */
export class TrackCache {
  constructor(private readonly root: string) {
    mkdirSync(root, { recursive: true });
  }

  private keyHash(id: string, format: Format, quality: Quality, phase: CachePhase): string {
    return createHash("sha256")
      .update(`${id}|${phase}|${format}|${quality}`)
      .digest("hex")
      .slice(0, 28);
  }

  get(id: string, format: Format, quality: Quality, phase: CachePhase): string | null {
    const prefix = `${this.keyHash(id, format, quality, phase)}.`;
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
    const safeExtension = SAFE_EXTENSIONS.has(extension.toLowerCase()) ? extension.toLowerCase() : "bin";
    const fileName = `${this.keyHash(id, format, quality, phase)}.${safeExtension}`;
    const target = path.join(this.root, fileName);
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
