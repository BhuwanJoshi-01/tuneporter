import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FileRegistry } from "./files.js";

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "tuneporter-files-"));
  await writeFile(path.join(dir, "track.mp3"), "audio");
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe("FileRegistry", () => {
  it("registers a file and returns an expiring result", () => {
    const registry = new FileRegistry(1000);
    const now = new Date("2026-01-01T00:00:00.000Z");
    const result = registry.register(path.join(dir, "track.mp3"), "track.mp3", "mp3", 1, () => now);
    expect(result.token).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(result.fileSize).toBe(5);
    expect(result.expiresAt).toBe("2026-01-01T00:00:01.000Z");
    expect(registry.get(result.token, now.getTime())?.fileName).toBe("track.mp3");
  });

  it("expires tokens and unlinks the file", () => {
    const registry = new FileRegistry(1000);
    const now = new Date("2026-01-01T00:00:00.000Z");
    const result = registry.register(path.join(dir, "track.mp3"), "track.mp3", "mp3", 1, () => now);
    registry.sweep(now.getTime() + 1001);
    expect(registry.get(result.token)).toBeNull();
  });

  it("returns null for unknown tokens", () => {
    expect(new FileRegistry(1000).get("nope")).toBeNull();
  });
});
