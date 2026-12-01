import type { Format, ProbeResult, Quality } from "@tuneporter/shared";

const KEY = "tuneporter:session:v1";

export interface SavedSession {
  jobId: string | null;
  url: string;
  probe: ProbeResult | null;
  selected: string[];
  format: Format;
  quality: Quality;
}

export function saveSession(session: SavedSession): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(session));
  } catch {
    // Private browsing or disabled storage: the app still works without restore.
  }
}

export function loadSession(): SavedSession | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === null) return null;
    const parsed = JSON.parse(raw) as SavedSession;
    if (typeof parsed !== "object" || parsed === null) return null;
    if (parsed.jobId !== null && typeof parsed.jobId !== "string") return null;
    return {
      jobId: parsed.jobId ?? null,
      url: typeof parsed.url === "string" ? parsed.url : "",
      probe: parsed.probe ?? null,
      selected: Array.isArray(parsed.selected) ? parsed.selected : [],
      format: parsed.format === "mp4" ? "mp4" : "mp3",
      quality: typeof parsed.quality === "string" ? parsed.quality : "192k",
    };
  } catch {
    return null;
  }
}

export function clearSession(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
}
