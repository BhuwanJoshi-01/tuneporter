import { describe, expect, it } from "vitest";
import { entryUrl, isPlaylistUrl, parseYouTubeUrl, toVideoEntries } from "./url.js";

describe("parseYouTubeUrl", () => {
  it("accepts a watch link", () => {
    const result = parseYouTubeUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    expect(result).toEqual({
      ok: true,
      kind: "video",
      videoId: "dQw4w9WgXcQ",
      playlistId: null,
      canonical: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    });
  });

  it("accepts youtu.be without a scheme", () => {
    const result = parseYouTubeUrl("youtu.be/dQw4w9WgXcQ");
    expect(result.ok && result.videoId).toBe("dQw4w9WgXcQ");
  });

  it("accepts shorts, embed and live links", () => {
    for (const path of ["shorts", "embed", "live"]) {
      const result = parseYouTubeUrl(`https://www.youtube.com/${path}/dQw4w9WgXcQ`);
      expect(result.ok && result.videoId, path).toBe("dQw4w9WgXcQ");
    }
  });

  it("accepts a playlist link", () => {
    const result = parseYouTubeUrl("https://www.youtube.com/playlist?list=PL1234567890");
    expect(result.ok && result.kind).toBe("playlist");
    expect(result.ok && result.playlistId).toBe("PL1234567890");
  });

  it("rejects non-YouTube hosts", () => {
    const result = parseYouTubeUrl("https://evil.example/watch?v=dQw4w9WgXcQ");
    expect(result.ok).toBe(false);
    expect(!result.ok && result.reason).toBe("unsupported-host");
  });

  it("rejects an empty string and malformed input", () => {
    expect(parseYouTubeUrl("   ").ok).toBe(false);
    expect(parseYouTubeUrl("not a url").ok).toBe(false);
  });

  it("rejects links with credentials", () => {
    expect(parseYouTubeUrl("https://user:pass@youtube.com/watch?v=dQw4w9WgXcQ").ok).toBe(false);
  });

  it("ignores auto-generated recommendation lists", () => {
    const result = parseYouTubeUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=RDdQw4w9WgXcQ");
    expect(result.ok && result.kind).toBe("video");
  });
});

describe("isPlaylistUrl", () => {
  it("distinguishes playlists from videos", () => {
    expect(isPlaylistUrl("https://www.youtube.com/playlist?list=PL1234567890")).toBe(true);
    expect(isPlaylistUrl("https://youtu.be/dQw4w9WgXcQ")).toBe(false);
  });
});

describe("toVideoEntries", () => {
  it("maps flat playlist items and drops invalid ids", () => {
    const entries = toVideoEntries([
      { id: "dQw4w9WgXcQ", title: "First", duration: 212 },
      { id: "bad", title: "Skipped" },
      { id: "abcdefghijk", title: "Second", duration: null },
    ]);
    expect(entries).toHaveLength(2);
    expect(entries[0]).toEqual({
      index: 1,
      id: "dQw4w9WgXcQ",
      title: "First",
      duration: 212,
      url: entryUrl("dQw4w9WgXcQ"),
      thumbnail: "https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg",
    });
    expect(entries[1]?.index).toBe(3);
  });
});
