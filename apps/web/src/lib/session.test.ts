import { beforeEach, describe, expect, it } from "vitest";
import { clearSession, loadSession, saveSession, type SavedSession } from "./session.js";

const store = new Map<string, string>();

beforeEach(() => {
  store.clear();
  Object.defineProperty(globalThis, "localStorage", {
    value: {
      getItem: (key: string): string | null => store.get(key) ?? null,
      setItem: (key: string, value: string): void => {
        store.set(key, value);
      },
      removeItem: (key: string): void => {
        store.delete(key);
      },
    },
    configurable: true,
    writable: true,
  });
});

const session: SavedSession = {
  jobId: "job-1",
  url: "https://youtu.be/dQw4w9WgXcQ",
  probe: null,
  selected: ["dQw4w9WgXcQ"],
  format: "mp3",
  quality: "192k",
};

describe("session storage", () => {
  it("returns null when nothing is saved", () => {
    expect(loadSession()).toBeNull();
  });

  it("restores a saved job", () => {
    saveSession(session);
    expect(loadSession()).toEqual(session);
  });

  it("clears the saved job", () => {
    saveSession(session);
    clearSession();
    expect(loadSession()).toBeNull();
  });

  it("survives corrupt data", () => {
    store.set("tuneporter:session:v1", "{not json");
    expect(loadSession()).toBeNull();
  });
});
