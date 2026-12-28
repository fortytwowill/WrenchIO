/** Token buckets kept in this process, for limits that must work while the database is down. */
export interface Band {
  capacity: number;
  /** Tokens added per `periodMs`, continuously. */
  refill: number;
  periodMs: number;
}

interface Bucket {
  tokens: number[];
  at: number;
  /** When every window is full again, so forgetting the bucket changes nothing. */
  fullAt: number;
}

export class LocalBuckets {
  /** Least recently used first: every use moves its bucket to the end. */
  readonly #buckets = new Map<string, Bucket>();
  readonly #max: number;

  /** Holds at most `max` clients; beyond that the one seen longest ago is forgotten. */
  constructor(max: number) {
    this.#max = max;
  }

  get size(): number {
    return this.#buckets.size;
  }

  /** Takes one token, or with `cost` 0 only looks. False when any window is used up (nothing is taken then). */
  take(id: string, bands: readonly Band[], now = Date.now(), cost = 1): boolean {
    const known = this.#buckets.get(id);
    this.#buckets.delete(id);
    this.#sweep(now);
    const elapsed = known ? Math.max(0, now - known.at) : 0;
    const held = bands.map((b, i) => (known ? Math.min(b.capacity, known.tokens[i]! + (elapsed * b.refill) / b.periodMs) : b.capacity));
    const allowed = held.every((t) => t >= 1);
    const tokens = allowed ? held.map((t) => t - cost) : held;
    const fullAt = now + Math.max(...bands.map((b, i) => ((b.capacity - tokens[i]!) * b.periodMs) / b.refill));
    this.#buckets.set(id, { tokens, at: now, fullAt });
    return allowed;
  }

  /** Drops full buckets from the old end, then whatever is needed to make room for one more. */
  #sweep(now: number): void {
    for (const [id, bucket] of this.#buckets) {
      if (bucket.fullAt > now && this.#buckets.size < this.#max) return;
      this.#buckets.delete(id);
    }
  }
}
