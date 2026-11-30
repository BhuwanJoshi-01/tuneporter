import { describe, expect, it } from "vitest";
import { extractJson, probeArgs, probeSource } from "./probe.js";
import type { Executor } from "./runner.js";

describe("extractJson", () => {
  it("finds JSON surrounded by warnings", () => {
    expect(extractJson('WARNING: x\n{"id":"abc"}\n')).toEqual({ id: "abc" });
  });
  it("returns null for garbage", () => {
    expect(extractJson("no json here")).toBeNull();
  });
});

describe("probeArgs", () => {
  it("requests flat metadata and respects the entry limit", () => {
    const args = probeArgs("https://youtu.be/abcdefghijk", 50, null);
    expect(args).toContain("--flat-playlist");
    expect(args).toContain("--playlist-end");
    expect(args.at(-1)).toBe("https://youtu.be/abcdefghijk");
    expect(args).not.toContain("--cookies");
  });
});

describe("probeSource", () => {
  const stub: Executor = async () => ({
    code: 0,
    stdout: JSON.stringify({
      id: "PL1234567890",
      title: "My playlist",
      entries: [
        { id: "abcdefghijk", title: "One", duration: 100 },
        { id: "klmnopqrstu", title: "Two", duration: 200 },
      ],
    }),
    stderr: "",
  });

  it("maps a flat playlist into entries", async () => {
    const outcome = await probeSource("url", "canonical", stub, 200, null);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.result.kind).toBe("playlist");
    expect(outcome.result.entries).toHaveLength(2);
    expect(outcome.result.entries[0]?.title).toBe("One");
  });

  it("reports a failed probe", async () => {
    const failing: Executor = async () => ({ code: 1, stdout: "", stderr: "ERROR: video unavailable" });
    const outcome = await probeSource("url", "canonical", failing, 200, null);
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toBe("probe-failed");
    expect(outcome.message).toContain("unavailable");
  });
});
