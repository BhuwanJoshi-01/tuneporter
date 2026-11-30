import type { VideoEntry } from "./types.js";

export type ParsedUrl =
  | {
      ok: true;
      kind: "video" | "playlist";
      videoId: string | null;
      playlistId: string | null;
      canonical: string;
    }
  | { ok: false; reason: string; message: string };

const HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
  "youtu.be",
]);

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const PLAYLIST_ID = /^[A-Za-z0-9_-]{10,}$/;

const fail = (reason: string, message: string): ParsedUrl => ({ ok: false, reason, message });

/**
 * Parse a YouTube video or playlist URL. Pure: no network, no side effects.
 * Anything that is not an allowlisted YouTube host is rejected.
 */
export function parseYouTubeUrl(input: string): ParsedUrl {
  const trimmed = input.trim();
  if (trimmed.length === 0) return fail("empty-url", "Paste a YouTube link to get started.");
  if (trimmed.length > 2048) return fail("too-long", "That link is too long.");

  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    return fail("malformed-url", "That does not look like a valid URL.");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return fail("unsupported-protocol", "Only http and https links are supported.");
  }
  if (url.username || url.password) {
    return fail("credentials-in-url", "Links with credentials are not accepted.");
  }
  if (!HOSTS.has(url.hostname.toLowerCase())) {
    return fail(
      "unsupported-host",
      "Only youtube.com, music.youtube.com and youtu.be links are supported.",
    );
  }

  const host = url.hostname.toLowerCase();
  let videoId: string | null = null;
  let playlistId: string | null = null;

  if (host === "youtu.be") {
    const candidate = url.pathname.split("/").filter(Boolean)[0] ?? "";
    if (VIDEO_ID.test(candidate)) videoId = candidate;
  } else {
    const segments = url.pathname.split("/").filter(Boolean);
    const first = segments[0] ?? "";
    if (first === "watch") {
      const v = url.searchParams.get("v");
      if (v && VIDEO_ID.test(v)) videoId = v;
    } else if (first === "playlist") {
      // playlist id is read below
    } else if (first === "shorts" || first === "embed" || first === "live") {
      const candidate = segments[1] ?? "";
      if (VIDEO_ID.test(candidate)) videoId = candidate;
    }

    const list = url.searchParams.get("list");
    if (list && PLAYLIST_ID.test(list) && !/^OLAK5uy_/.test(list)) playlistId = list;
    // Auto-generated mixes and user "recommended" lists are not stable playlists.
    if (list && list.startsWith("OLAK")) playlistId = null;
    if (list && list.startsWith("RD")) playlistId = null;
    if (list && list.startsWith("UU")) playlistId = null;
  }

  if (!videoId && !playlistId) {
    return fail(
      "no-media",
      "No video or playlist found. Use a watch, shorts, youtu.be or playlist link.",
    );
  }

  const kind = playlistId ? "playlist" : "video";
  const canonical = playlistId
    ? `https://www.youtube.com/playlist?list=${playlistId}`
    : `https://www.youtube.com/watch?v=${videoId ?? ""}`;

  return { ok: true, kind, videoId, playlistId, canonical };
}

export function isPlaylistUrl(input: string): boolean {
  const parsed = parseYouTubeUrl(input);
  return parsed.ok && parsed.kind === "playlist";
}

/** Stable watch URL for a flat-playlist entry. */
export function entryUrl(id: string): string {
  return `https://www.youtube.com/watch?v=${id}`;
}

export function toVideoEntries(
  raw: ReadonlyArray<{ id?: unknown; title?: unknown; duration?: unknown }>,
): VideoEntry[] {
  return raw.flatMap((item, index) => {
    if (typeof item.id !== "string" || !VIDEO_ID.test(item.id)) return [];
    return [
      {
        index: index + 1,
        id: item.id,
        title: typeof item.title === "string" && item.title.length > 0 ? item.title : item.id,
        duration: typeof item.duration === "number" ? item.duration : null,
        url: entryUrl(item.id),
        thumbnail: `https://i.ytimg.com/vi/${item.id}/mqdefault.jpg`,
      },
    ];
  });
}
