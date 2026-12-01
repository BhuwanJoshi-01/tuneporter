import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("public demo profile", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("clamps limits when PUBLIC_DEMO is enabled", async () => {
    vi.stubEnv("PUBLIC_DEMO", "1");
    vi.stubEnv("MAX_PLAYLIST_SIZE", "1000");
    vi.stubEnv("RATE_LIMIT_PER_MINUTE", "90");
    vi.stubEnv("FILE_TTL_MS", "86400000");
    vi.stubEnv("TRACK_CONCURRENCY", "8");
    const { config } = await import("./config.js");
    expect(config.publicDemo).toBe(true);
    expect(config.maxPlaylistSize).toBe(20);
    expect(config.rateLimitPerMinute).toBe(10);
    expect(config.fileTtlMs).toBe(15 * 60 * 1000);
    expect(config.trackConcurrency).toBe(1);
    expect(config.maxConcurrentJobs).toBe(1);
  });

  it("keeps local limits by default", async () => {
    const { config } = await import("./config.js");
    expect(config.publicDemo).toBe(false);
    expect(config.maxPlaylistSize).toBe(1000);
    expect(config.rateLimitPerMinute).toBe(30);
  });
});
