/**
 * Token buckets with the limits of Java's RateLimiterService (bucket4j "greedy" refill), counted in
 * PostgreSQL so every instance shares them and a restart does not forget them.
 */
import { createHash } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { rateLimitBucket, systemDb } from "../db/index.ts";
import { HttpError } from "./errors.ts";
import { type Band, LocalBuckets } from "./local-buckets.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const band = (capacity: number, periodMs: number, refill = capacity): Band => ({ capacity, refill, periodMs });

// Every period must stay within a day: the prune job drops buckets idle that long as full again.
const LIMITS = {
  /** Anonymous uploads from a request portal, keyed by client address. */
  portalUpload: [band(4, MINUTE, 1), band(12, HOUR)],
  /** Megabytes uploaded through one request portal, from all addresses together. */
  portalUploadTotal: [band(500, HOUR), band(2000, 24 * HOUR)],
  upload: [band(20, MINUTE), band(200, HOUR)],
  /** Assistant turns one person asks, and turns one company asks in all (each turn is several provider calls). */
  assistant: [band(10, MINUTE), band(100, HOUR)],
  assistantCompany: [band(60, MINUTE), band(600, HOUR)],
  uploadBypass: [band(2, MINUTE), band(4, 24 * HOUR)],
  publicMini: [band(10, MINUTE), band(60, HOUR)],
  authenticated: [band(100, MINUTE), band(1000, HOUR)],
  unauthenticated: [band(20, MINUTE), band(80, HOUR)],
  /** Pages read before sign-in and images; generous, since a whole office can share one address. */
  publicRead: [band(300, MINUTE), band(6000, HOUR)],
  /** Requests with an API key that did not work, per address. Generous: integrations can share one too. */
  failedKey: [band(300, MINUTE), band(6000, HOUR)],
  /** Sign-in attempts for one account from one address, and for one account from anywhere. */
  login: [band(5, 15 * MINUTE), band(20, 24 * HOUR)],
  loginAccount: [band(50, 15 * MINUTE), band(200, 24 * HOUR)],
  /** Tries at the current password by someone already signed in, or with a key, as that person. */
  oldPassword: [band(5, 15 * MINUTE), band(20, 24 * HOUR)],
  /** Reset mail for one account asked from one address, and from anywhere. */
  resetPassword: [band(3, 10 * MINUTE), band(10, 24 * HOUR)],
  resetPasswordAccount: [band(10, 10 * MINUTE), band(30, 24 * HOUR)],
  /** Mail to confirm deleting one's own account. */
  deleteAccount: [band(3, HOUR), band(10, 24 * HOUR)],
  /** Mail to the owner of an account whose address someone signs up with. */
  signupNotice: [band(1, HOUR), band(3, 24 * HOUR)],
  /** Invitation mail one company sends (a request names up to 100 people), to one address, and to one address from all companies. */
  invitation: [band(100, HOUR), band(500, 24 * HOUR)],
  invitationRecipient: [band(3, HOUR), band(6, 24 * HOUR)],
  /** Invitations of one company refused because the address has an account, which tells that it has one. */
  invitationTaken: [band(20, HOUR), band(50, 24 * HOUR)],
  invitationRecipientTotal: [band(10, HOUR), band(20, 24 * HOUR)],
  /** Work order reports one company mails to customers (a request names up to 50), and to one address. */
  report: [band(200, HOUR), band(1000, 24 * HOUR)],
  reportRecipient: [band(10, HOUR), band(30, 24 * HOUR)],
  /** Status mail of one company to one address left on its public request form, which nobody proved is theirs. */
  portalContact: [band(10, HOUR), band(30, 24 * HOUR)],
} satisfies Record<string, Band[]>;

export type Limit = keyof typeof LIMITS;

/** Hashed: keys carry addresses and e-mails of any length. */
const bucketKey = (limit: Limit, key: string) => createHash("sha256").update(`${limit}:${key}`).digest("hex");

/**
 * Takes `cost` tokens, at most the smallest window's capacity. False when any of the limit's windows holds
 * fewer (nothing is taken then).
 */
export async function tryConsume(limit: Limit, key: string, cost = 1): Promise<boolean> {
  if (limit === "publicRead" || limit === "failedKey") return local.take(`${limit}:${key}`, LIMITS[limit], undefined, cost);
  const bands = LIMITS[limit];
  const { tokens, at } = rateLimitBucket;
  const elapsed = sql`greatest(0, extract(epoch from clock_timestamp() - ${at}) * 1000)::float8`;
  // What each window holds now: what was left plus what trickled back since, never above capacity.
  const held = bands.map(
    (b, i) =>
      sql`least(${b.capacity}::float8, ${tokens}[${sql.raw(String(i + 1))}] + ${elapsed} * ${b.refill / b.periodMs}::float8)`,
  );
  // One statement, so two instances cannot both take the last token.
  const taken = await systemDb
    .insert(rateLimitBucket)
    .values({ key: bucketKey(limit, key), tokens: bands.map((b) => b.capacity - cost), at: sql`clock_timestamp()` })
    .onConflictDoUpdate({
      target: rateLimitBucket.key,
      set: {
        tokens: sql`array[${sql.join(held.map((h) => sql`${h} - ${cost}`), sql`, `)}]`,
        at: sql`clock_timestamp()`,
      },
      setWhere: sql.join(held.map((h) => sql`${h} >= ${cost}`), sql` and `),
    })
    .returning({ key: rateLimitBucket.key });
  return taken.length > 0;
}

/** Refuses the request when the limit it counted against is used up. */
export async function orTooManyRequests(allowed: Promise<boolean>): Promise<void> {
  if (!(await allowed)) throw new HttpError(429, "errors.tooManyRequests");
}

/** A sign-in attempt. Counted per address first, so a stranger at one address cannot lock the owner out. */
export async function tryLogin(account: string, address: string): Promise<boolean> {
  return (await tryConsume("login", `${account}|${address}`)) && (await tryConsume("loginAccount", account));
}

/** A request for reset mail, counted like a sign-in so a stranger cannot use up the owner's. */
export async function tryReset(account: string, address: string): Promise<boolean> {
  return (await tryConsume("resetPassword", `${account}|${address}`)) && (await tryConsume("resetPasswordAccount", account));
}

/** Gives back what `tryConsume` took. Reading a bucket never counts more than its capacity. */
export async function giveBack(limit: Limit, key: string, cost: number): Promise<void> {
  const { tokens } = rateLimitBucket;
  const restored = LIMITS[limit].map((_, i) => sql`${tokens}[${sql.raw(String(i + 1))}] + ${cost}::float8`);
  await systemDb
    .update(rateLimitBucket)
    .set({ tokens: sql`array[${sql.join(restored, sql`, `)}]` })
    .where(eq(rateLimitBucket.key, bucketKey(limit, key)));
}

/** Invitation mail from one company, counted for each address too. A refusal costs neither the company nor any address. */
export async function tryInvite(companyId: number, emails: string[]): Promise<boolean> {
  const wanted: [Limit, string, number][] = emails.flatMap((email): [Limit, string, number][] => {
    const to = email.toLowerCase();
    return [["invitationRecipient", `${companyId}|${to}`, 1], ["invitationRecipientTotal", to, 1]];
  });
  wanted.push(["invitation", `${companyId}`, emails.length]);
  return tryAll(wanted);
}

/** Reports mailed to customers, counted the same way. */
export async function tryReport(companyId: number, emails: string[]): Promise<boolean> {
  return tryAll([...emails.map((email): [Limit, string, number] => ["reportRecipient", `${companyId}|${email.toLowerCase()}`, 1]), ["report", `${companyId}`, emails.length]]);
}

/** One assistant turn: counted for the person and for the company. */
export async function tryAssistantTurn(userId: number, companyId: number): Promise<boolean> {
  return tryAll([
    ["assistant", `${userId}`, 1],
    ["assistantCompany", `${companyId}`, 1],
  ]);
}

/** Takes from every bucket, or from none. */
async function tryAll(wanted: [Limit, string, number][]): Promise<boolean> {
  for (const [at, take] of wanted.entries()) {
    if (await tryConsume(...take)) continue;
    for (const taken of wanted.slice(0, at)) await giveBack(...taken);
    return false;
  }
  return true;
}

/**
 * Runs a check whose refusal tells the company something about an address, so only that costs it. Taken
 * before the check: once used up, every address gets the same answer.
 */
export async function countRefusals<T>(limit: Limit, key: string, check: () => Promise<T>): Promise<T> {
  await orTooManyRequests(tryConsume(limit, key));
  const result = await check();
  await giveBack(limit, key, 1);
  return result;
}

/** Forgets the attempts after a successful sign-in. */
export async function resetLogin(account: string, address: string): Promise<void> {
  await resetLimit("login", `${account}|${address}`);
  await resetLimit("loginAccount", account);
}

/** Forgets the attempts for a key, e.g. after a successful sign-in. */
export async function resetLimit(limit: Limit, key: string): Promise<void> {
  await systemDb.delete(rateLimitBucket).where(eq(rateLimitBucket.key, bucketKey(limit, key)));
}

/**
 * Health, images and sign-in configuration count in this process: they must answer while the database
 * is down, and a page asks for many at once. Keys that fail count here to spare the database.
 */
const local = new LocalBuckets(50_000);
