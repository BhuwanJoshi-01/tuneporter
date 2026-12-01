import { toVideoEntries, type ProbeResult } from "@tuneporter/shared";
import type { Executor } from "./runner.js";

export type ProbeOutcome =
  | { ok: true; result: ProbeResult }
  | { ok: false; reason: string; message: string };

interface RawInfo {
  id?: unknown;
  title?: unknown;
  duration?: unknown;
  entries?: unknown;
  webpage_url?: unknown;
}

const asRecord = (value: unknown): RawInfo | null =>
  typeof value === "object" && value !== null ? (value as RawInfo) : null;

/** Pull the JSON object out of a stdout stream that may contain warning lines. */
export function extractJson(stdout: string): unknown {
  const start = stdout.indexOf("{");
  const end = stdout.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(stdout.slice(start, end + 1)) as unknown;
  } catch {
    return null;
  }
}

export function probeArgs(
  url: string,
  maxEntries: number,
  cookiesFile: string | null,
  playerClient: string | null = null,
): string[] {
  return [
    "--dump-single-json",
    "--flat-playlist",
    "--skip-download",
    "--no-warnings",
    "--playlist-end",
    String(maxEntries),
    ...(cookiesFile ? ["--cookies", cookiesFile] : []),
    ...(playerClient ? ["--extractor-args", `youtube:player_client=${playerClient}`] : []),
    url,
  ];
}

export async function probeSource(
  url: string,
  canonical: string,
  executor: Executor,
  maxEntries: number,
  cookiesFile: string | null,
  ytdlpBin: string = "yt-dlp",
  playerClient: string | null = null,
): Promise<ProbeOutcome> {
  const result = await executor(ytdlpBin, probeArgs(url, maxEntries, cookiesFile, playerClient), () => {});
  if (result.code !== 0) {
    const last = result.stderr.split("\n").filter(Boolean).slice(-1)[0] ?? "yt-dlp failed";
    return { ok: false, reason: "probe-failed", message: last.slice(0, 400) };
  }
  const raw = asRecord(extractJson(result.stdout));
  if (!raw) return { ok: false, reason: "bad-metadata", message: "Could not read YouTube metadata." };

  const entries = Array.isArray(raw.entries)
    ? toVideoEntries(raw.entries.map((item) => asRecord(item) ?? {}))
    : [];

  if (entries.length > 0) {
    return {
      ok: true,
      result: {
        kind: "playlist",
        id: typeof raw.id === "string" ? raw.id : "playlist",
        title: typeof raw.title === "string" ? raw.title : "Playlist",
        entries,
        sourceUrl: url,
        webpageUrl: typeof raw.webpage_url === "string" ? raw.webpage_url : canonical,
      },
    };
  }

  if (typeof raw.id !== "string") {
    return { ok: false, reason: "empty-playlist", message: "This playlist has no downloadable videos." };
  }

  return {
    ok: true,
    result: {
      kind: "video",
      id: raw.id,
      title: typeof raw.title === "string" ? raw.title : raw.id,
      entries: toVideoEntries([raw]),
      sourceUrl: url,
      webpageUrl: typeof raw.webpage_url === "string" ? raw.webpage_url : canonical,
    },
  };
}
