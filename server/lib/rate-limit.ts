/**
 * Token buckets with the limits of Java's RateLimiterService (bucket4j "greedy" refill), counted in
 * PostgreSQL so every instance shares them and a restart does not forget them.
 */
import { createHash } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { db, rateLimitBucket } from "../db/index.ts";

interface Band {
  capacity: number;
  /** Tokens added per `periodMs`, continuously. */
  refill: number;
  periodMs: number;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const band = (capacity: number, periodMs: number, refill = capacity): Band => ({ capacity, refill, periodMs });

// Every period must stay within a day: the prune job drops buckets idle that long as full again.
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
  /** Sign-in attempts for one account from one address, and for one account from anywhere. */
  login: [band(5, 15 * MINUTE), band(20, 24 * HOUR)],
  loginAccount: [band(50, 15 * MINUTE), band(200, 24 * HOUR)],
  /** Reset mail for one account asked from one address, and from anywhere. */
  resetPassword: [band(3, 10 * MINUTE), band(10, 24 * HOUR)],
  resetPasswordAccount: [band(10, 10 * MINUTE), band(30, 24 * HOUR)],
} satisfies Record<string, Band[]>;

export type Limit = keyof typeof LIMITS;

/** Hashed: keys carry addresses and e-mails of any length. */
const bucketKey = (limit: Limit, key: string) => createHash("sha256").update(`${limit}:${key}`).digest("hex");

/** Takes one token. False when any of the limit's windows is used up (nothing is taken then). */
export async function tryConsume(limit: Limit, key: string): Promise<boolean> {
  if (limit === "publicRead") return tryConsumeLocal(limit, key);
  const bands = LIMITS[limit];
  const { tokens, at } = rateLimitBucket;
  const elapsed = sql`greatest(0, extract(epoch from clock_timestamp() - ${at}) * 1000)::float8`;
  // What each window holds now: what was left plus what trickled back since, never above capacity.
  const held = bands.map(
    (b, i) =>
      sql`least(${b.capacity}::float8, ${tokens}[${sql.raw(String(i + 1))}] + ${elapsed} * ${b.refill / b.periodMs}::float8)`,
  );
  // One statement, so two instances cannot both take the last token.
  const taken = await db
    .insert(rateLimitBucket)
    .values({ key: bucketKey(limit, key), tokens: bands.map((b) => b.capacity - 1), at: sql`clock_timestamp()` })
    .onConflictDoUpdate({
      target: rateLimitBucket.key,
      set: {
        tokens: sql`array[${sql.join(held.map((h) => sql`${h} - 1`), sql`, `)}]`,
        at: sql`clock_timestamp()`,
      },
      setWhere: sql.join(held.map((h) => sql`${h} >= 1`), sql` and `),
    })
    .returning({ key: rateLimitBucket.key });
  return taken.length > 0;
}

/** A sign-in attempt. Counted per address first, so a stranger at one address cannot lock the owner out. */
export async function tryLogin(account: string, address: string): Promise<boolean> {
  return (await tryConsume("login", `${account}|${address}`)) && (await tryConsume("loginAccount", account));
}

/** A request for reset mail, counted like a sign-in so a stranger cannot use up the owner's. */
export async function tryReset(account: string, address: string): Promise<boolean> {
  return (await tryConsume("resetPassword", `${account}|${address}`)) && (await tryConsume("resetPasswordAccount", account));
}

/** Forgets the attempts after a successful sign-in. */
export async function resetLogin(account: string, address: string): Promise<void> {
  await resetLimit("login", `${account}|${address}`);
  await resetLimit("loginAccount", account);
}

/** Forgets the attempts for a key, e.g. after a successful sign-in. */
export async function resetLimit(limit: Limit, key: string): Promise<void> {
  await db.delete(rateLimitBucket).where(eq(rateLimitBucket.key, bucketKey(limit, key)));
}

const local = new Map<string, { tokens: number[]; at: number }>();

/**
 * Health, images and sign-in configuration count in this process: they must answer while the database
 * is down, and a page asks for many at once.
 * shortcut: never evicted; sweep when the number of client addresses gets large.
 */
function tryConsumeLocal(limit: Limit, key: string): boolean {
  const now = Date.now();
  const bands = LIMITS[limit];
  const id = `${limit}:${key}`;
  const bucket = local.get(id) ?? { tokens: bands.map((b) => b.capacity), at: now };
  local.set(id, bucket);
  const elapsed = now - bucket.at;
  bucket.tokens = bands.map((b, i) => Math.min(b.capacity, bucket.tokens[i]! + (elapsed * b.refill) / b.periodMs));
  bucket.at = now;
  if (bucket.tokens.some((t) => t < 1)) return false;
  bucket.tokens = bucket.tokens.map((t) => t - 1);
  return true;
}
