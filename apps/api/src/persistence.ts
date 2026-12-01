import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Job, JobEvent } from "@tuneporter/shared";

export interface StoredFileEntry {
  token: string;
  path: string;
  fileName: string;
  expiresAt: number;
}

export interface PersistedState {
  version: 1;
  jobs: Job[];
  events: Record<string, JobEvent[]>;
  files: StoredFileEntry[];
}

const EMPTY: PersistedState = { version: 1, jobs: [], events: {}, files: [] };

/** Small atomic JSON snapshot. Enough to survive a restart without a database. */
export class StatePersistence {
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly filePath: string,
    private readonly snapshot: () => PersistedState,
  ) {}

  async load(): Promise<PersistedState> {
    try {
      const raw = await readFile(this.filePath, "utf8");
      const parsed = JSON.parse(raw) as PersistedState;
      if (parsed.version !== 1 || !Array.isArray(parsed.jobs)) return EMPTY;
      return {
        version: 1,
        jobs: parsed.jobs,
        events: parsed.events ?? {},
        files: Array.isArray(parsed.files) ? parsed.files : [],
      };
    } catch {
      return EMPTY;
    }
  }

  /** Debounced so an active job does not rewrite the file on every progress line. */
  schedule(): void {
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.save().catch(() => undefined);
    }, 400);
    this.timer.unref();
  }

  async save(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    const directory = path.dirname(this.filePath);
    await mkdir(directory, { recursive: true });
    const temporary = `${this.filePath}.${process.pid}.tmp`;
    await writeFile(temporary, JSON.stringify(this.snapshot()), "utf8");
    await rename(temporary, this.filePath);
  }
}
