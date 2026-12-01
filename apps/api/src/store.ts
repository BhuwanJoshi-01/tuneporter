import { randomUUID } from "node:crypto";
import type { Job, JobRequest } from "@tuneporter/shared";

export class JobStore {
  private readonly jobs = new Map<string, Job>();

  hydrate(jobs: readonly Job[]): void {
    for (const job of jobs) this.jobs.set(job.id, job);
  }

  snapshot(): Job[] {
    return Array.from(this.jobs.values());
  }

  create(request: JobRequest): Job {
    const now = new Date().toISOString();
    const job: Job = {
      id: randomUUID(),
      state: "queued",
      createdAt: now,
      updatedAt: now,
      request,
      result: null,
      error: null,
      progress: 0,
    };
    this.jobs.set(job.id, job);
    return job;
  }

  get(id: string): Job | undefined {
    return this.jobs.get(id);
  }

  update(id: string, patch: Partial<Omit<Job, "id" | "createdAt" | "request">>): Job | undefined {
    const current = this.jobs.get(id);
    if (!current) return undefined;
    const updated: Job = { ...current, ...patch, updatedAt: new Date().toISOString() };
    this.jobs.set(id, updated);
    return updated;
  }

  /** Drop finished jobs after their download token has expired. */
  sweep(isExpired: (job: Job) => boolean): number {
    let removed = 0;
    for (const [id, job] of this.jobs) {
      if ((job.state === "ready" || job.state === "error") && isExpired(job)) {
        this.jobs.delete(id);
        removed += 1;
      }
    }
    return removed;
  }
}
