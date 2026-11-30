import type { Job } from "@tuneporter/shared";

/** Tiny bounded-concurrency queue. No Redis needed for a single-instance deployment. */
export class JobQueue {
  private readonly pending: Job[] = [];
  private active = 0;

  constructor(
    private readonly concurrency: number,
    private readonly handler: (job: Job) => Promise<void>,
  ) {}

  push(job: Job): void {
    this.pending.push(job);
    this.pump();
  }

  get pendingCount(): number {
    return this.pending.length;
  }

  get activeCount(): number {
    return this.active;
  }

  private pump(): void {
    while (this.active < this.concurrency && this.pending.length > 0) {
      const job = this.pending.shift();
      if (!job) return;
      this.active += 1;
      void this.handler(job).finally(() => {
        this.active -= 1;
        this.pump();
      });
    }
  }
}
