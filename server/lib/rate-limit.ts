/**
 * In-memory token buckets with the limits of Java's RateLimiterService (bucket4j "greedy" refill).
 * shortcut: counters live in this process and are never evicted; move to PostgreSQL or add a sweep
 * when more than one instance runs or the key space gets large.
 */
interface Band {
  capacity: number;
  /** Tokens added per `periodMs`, continuously. */
  refill: number;
  periodMs: number;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const band = (capacity: number, periodMs: number, refill = capacity): Band => ({ capacity, refill, periodMs });

const LIMITS = {
  demo: [band(1, MINUTE), band(2, 5 * HOUR)],
  /** Anonymous uploads from a request portal, keyed by client address. */
  portalUpload: [band(4, MINUTE, 1), band(12, HOUR)],
  upload: [band(20, MINUTE), band(200, HOUR)],
  uploadBypass: [band(2, MINUTE), band(4, 24 * HOUR)],
  publicMini: [band(10, MINUTE), band(60, HOUR)],
  authenticated: [band(100, MINUTE), band(1000, HOUR)],
  unauthenticated: [band(20, MINUTE), band(80, HOUR)],
  /** Pages read before sign-in and images; generous, since a whole office can share one address. */
  publicRead: [band(300, MINUTE), band(6000, HOUR)],
  login: [band(5, 15 * MINUTE), band(20, 24 * HOUR)],
  resetPassword: [band(3, 10 * MINUTE), band(10, 24 * HOUR)],
} satisfies Record<string, Band[]>;

export type Limit = keyof typeof LIMITS;

interface Bucket {
  tokens: number[];
  at: number;
}

const buckets = new Map<string, Bucket>();

/** Takes one token. False when any of the limit's windows is used up (nothing is taken then). */
export function tryConsume(limit: Limit, key: string, now = Date.now()): boolean {
  const bands = LIMITS[limit];
  const id = `${limit}:${key}`;
  let bucket = buckets.get(id);
  if (!bucket) {
    bucket = { tokens: bands.map((b) => b.capacity), at: now };
    buckets.set(id, bucket);
  }
  const elapsed = now - bucket.at;
  bucket.tokens = bands.map((b, i) => Math.min(b.capacity, bucket.tokens[i]! + (elapsed * b.refill) / b.periodMs));
  bucket.at = now;
  if (bucket.tokens.some((t) => t < 1)) return false;
  bucket.tokens = bucket.tokens.map((t) => t - 1);
  return true;
}

/** Forgets the attempts for a key, e.g. after a successful sign-in. */
export function resetLimit(limit: Limit, key: string): void {
  buckets.delete(`${limit}:${key}`);
}
