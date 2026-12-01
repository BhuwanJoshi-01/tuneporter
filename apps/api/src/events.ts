import type { JobEvent, JobEventType, LogLevel } from "@tuneporter/shared";

const HISTORY_LIMIT = 400;

export function makeEvent(
  type: JobEventType,
  level: LogLevel,
  message: string,
  jobId: string,
  data?: Record<string, string | number | boolean | null>,
  now: () => string = () => new Date().toISOString(),
): JobEvent {
  return { type, level, message, ts: now(), jobId, ...(data ? { data } : {}) };
}

/** In-memory fan-out with a bounded replay buffer, so a reconnecting browser sees the past. */
export class EventBus {
  private readonly history = new Map<string, JobEvent[]>();
  private readonly listeners = new Map<string, Set<(event: JobEvent) => void>>();

  publish(event: JobEvent): void {
    const list = this.history.get(event.jobId) ?? [];
    list.push(event);
    if (list.length > HISTORY_LIMIT) list.splice(0, list.length - HISTORY_LIMIT);
    this.history.set(event.jobId, list);
    for (const listener of this.listeners.get(event.jobId) ?? []) listener(event);
  }

  subscribe(jobId: string, listener: (event: JobEvent) => void): () => void {
    const set = this.listeners.get(jobId) ?? new Set();
    set.add(listener);
    this.listeners.set(jobId, set);
    return () => {
      set.delete(listener);
      if (set.size === 0) this.listeners.delete(jobId);
    };
  }

  hydrate(events: Readonly<Record<string, JobEvent[]>>): void {
    for (const [jobId, list] of Object.entries(events)) {
      if (Array.isArray(list)) this.history.set(jobId, list.slice(-HISTORY_LIMIT));
    }
  }

  snapshot(): Record<string, JobEvent[]> {
    return Object.fromEntries(this.history);
  }

  getHistory(jobId: string): JobEvent[] {
    return [...(this.history.get(jobId) ?? [])];
  }

  clear(jobId: string): void {
    this.history.delete(jobId);
    this.listeners.delete(jobId);
  }
}
