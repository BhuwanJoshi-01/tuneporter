import { randomBytes } from "node:crypto";
import { existsSync, statSync, unlinkSync } from "node:fs";
import type { JobResult, SkippedTrack } from "@tuneporter/shared";

interface StoredFile {
  path: string;
  fileName: string;
  expiresAt: number;
}

/** Maps opaque download tokens to files on disk, with expiry and cleanup. */
export class FileRegistry {
  private readonly files = new Map<string, StoredFile>();

  constructor(private readonly ttlMs: number) {}

  hydrate(entries: ReadonlyArray<{ token: string; path: string; fileName: string; expiresAt: number }>): void {
    for (const entry of entries) {
      if (entry.expiresAt > Date.now() && existsSync(entry.path)) {
        this.files.set(entry.token, {
          path: entry.path,
          fileName: entry.fileName,
          expiresAt: entry.expiresAt,
        });
      }
    }
  }

  snapshot(): Array<{ token: string; path: string; fileName: string; expiresAt: number }> {
    return Array.from(this.files, ([token, file]) => ({ token, ...file }));
  }

  register(
    filePath: string,
    fileName: string,
    format: JobResult["format"],
    count: number,
    now: () => Date = () => new Date(),
    skipped: SkippedTrack[] = [],
  ): JobResult {
    const token = randomBytes(18).toString("base64url");
    const expiresAt = new Date(now().getTime() + this.ttlMs);
    this.files.set(token, { path: filePath, fileName, expiresAt: expiresAt.getTime() });
    return {
      token,
      fileName,
      fileSize: statSync(filePath).size,
      format,
      count,
      expiresAt: expiresAt.toISOString(),
      skipped,
    };
  }

  get(token: string, now: number = Date.now()): StoredFile | null {
    const file = this.files.get(token);
    if (!file) return null;
    if (file.expiresAt <= now) {
      this.files.delete(token);
      this.safeUnlink(file.path);
      return null;
    }
    return file;
  }

  sweep(now: number = Date.now()): number {
    let removed = 0;
    for (const [token, file] of this.files) {
      if (file.expiresAt <= now) {
        this.files.delete(token);
        this.safeUnlink(file.path);
        removed += 1;
      }
    }
    return removed;
  }

  private safeUnlink(filePath: string): void {
    try {
      unlinkSync(filePath);
    } catch {
      // Already gone, or a different process removed it. Nothing to do.
    }
  }
}
