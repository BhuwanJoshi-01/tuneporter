interface Hit {
  times: number[];
}

export class RateLimiter {
  private readonly hits = new Map<string, Hit>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number = 60_000,
  ) {}

  check(key: string): { ok: boolean; retryAfterSeconds: number } {
    const now = Date.now();
    const hit = this.hits.get(key) ?? { times: [] };
    hit.times = hit.times.filter((t) => now - t < this.windowMs);
    if (hit.times.length >= this.limit) {
      const oldest = hit.times[0] ?? now;
      return { ok: false, retryAfterSeconds: Math.ceil((oldest + this.windowMs - now) / 1000) };
    }
    hit.times.push(now);
    this.hits.set(key, hit);
    return { ok: true, retryAfterSeconds: 0 };
  }

  sweep(): void {
    const now = Date.now();
    for (const [key, hit] of this.hits) {
      hit.times = hit.times.filter((t) => now - t < this.windowMs);
      if (hit.times.length === 0) this.hits.delete(key);
    }
  }
}
