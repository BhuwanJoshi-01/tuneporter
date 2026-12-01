import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Job } from "@tuneporter/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { StatePersistence, type PersistedState } from "./persistence.js";

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "tuneporter-state-"));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const job: Job = {
  id: "job-1",
  state: "running",
  createdAt: "2026-12-01T05:00:00.000Z",
  updatedAt: "2026-12-01T05:01:00.000Z",
  request: {
    sourceUrl: "https://youtu.be/dQw4w9WgXcQ",
    entryIds: null,
    format: "mp3",
    quality: "192k",
  },
  result: null,
  error: null,
  progress: 42,
};

const sample: PersistedState = {
  version: 1,
  jobs: [job],
  events: {
    "job-1": [
      {
        type: "download.start",
        level: "info",
        message: "[01/10] Track",
        ts: "2026-12-01T05:01:00.000Z",
        jobId: "job-1",
      },
    ],
  },
  files: [{ token: "tok", path: "/tmp/x.mp3", fileName: "x.mp3", expiresAt: 9_999_999_999_999 }],
};

describe("StatePersistence", () => {
  it("round-trips jobs, events and file tokens", async () => {
    const file = path.join(dir, "state.json");
    const writer = new StatePersistence(file, () => sample);
    await writer.save();

    const loaded = await new StatePersistence(file, () => sample).load();
    expect(loaded).toEqual(sample);
  });

  it("returns an empty state when nothing has been saved", async () => {
    const loaded = await new StatePersistence(path.join(dir, "missing.json"), () => sample).load();
    expect(loaded).toEqual({ version: 1, jobs: [], events: {}, files: [] });
  });
});
