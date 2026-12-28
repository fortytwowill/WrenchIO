import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { fromNodeHeaders } from "better-auth/node";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import { config } from "../config.ts";
import { apiKey, db, ownUser } from "../db/index.ts";
import { asSystem, systemScope, withScope } from "../db/scope.ts";
import { type Actor, loadActor, runAs } from "../lib/context.ts";
import { forbidden, HttpError } from "../lib/errors.ts";
import { addressKey } from "../lib/client-ip.ts";
import { type Limit, orTooManyRequests, tryConsume } from "../lib/rate-limit.ts";
import { localeFromTag } from "../i18n/locales.ts";
import { auth } from "./auth.ts";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      actor?: Actor;
      /** What signed this request in. */
      credential?: { sessionId: string } | { apiKeyId: number };
    }
  }
}

/** Keys are stored as base64(SHA-256), the form the Java app wrote, so existing keys keep working. */
export const hashApiKey = (raw: string): string => createHash("sha256").update(raw, "utf8").digest("base64");

const lastUsedWritten = new Map<number, number>();

async function actorFromApiKey(raw: string, req: Request): Promise<Actor> {
  const [key] = await db.select().from(apiKey).where(eq(apiKey.code, hashApiKey(raw)));
  if (!key) throw new HttpError(401, "errors.unauthorized");
  if (key.revokedAt) throw new HttpError(401, "errors.apiKeyRevoked");
  if (key.expiresAt && key.expiresAt < new Date()) throw new HttpError(401, "errors.apiKeyExpired");
  const who = await loadActor(key.userId!);
  if (!who?.enabled) throw new HttpError(401, "errors.accountDisabled");
  if (key.switchedFrom) {
    const [maker] = await db.select({ enabled: ownUser.enabled }).from(ownUser).where(eq(ownUser.authUserId, key.switchedFrom));
    if (!maker?.enabled) throw new HttpError(401, "errors.accountDisabled");
  }
  if (Date.now() - (lastUsedWritten.get(key.id) ?? 0) > 5 * 60_000) {
    lastUsedWritten.set(key.id, Date.now());
    await db.update(apiKey).set({ lastUsed: new Date() }).where(eq(apiKey.id, key.id));
  }
  req.credential = { apiKeyId: key.id };
  return who;
}

/** Stops looking keys up for an address that sent too many that did not work. */
async function limitFailures<T>(req: Request, lookUp: () => Promise<T>): Promise<T> {
  if (!config.RATE_LIMIT_ENABLED) return lookUp();
  const address = addressKey(req.ip);
  await orTooManyRequests(tryConsume("failedKey", address, 0));
  try {
    return await lookUp();
  } catch (error) {
    if (error instanceof HttpError) await tryConsume("failedKey", address);
    throw error;
  }
}

async function actorFromSession(req: Request): Promise<Actor | null> {
  const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
  if (!session) return null;
  const [person] = await db.select({ id: ownUser.id }).from(ownUser).where(eq(ownUser.authUserId, session.user.id));
  const who = person && (await loadActor(person.id));
  if (!who?.enabled) throw new HttpError(401, "errors.accountDisabled");
  req.credential = { sessionId: session.session.id };
  return who;
}

async function resolve(req: Request): Promise<Actor | null> {
  const key = req.get("x-api-key");
  const who = key ? await limitFailures(req, () => actorFromApiKey(key, req)) : await actorFromSession(req);
  const header = req.get("x-locale");
  if (who && header) who.locale = localeFromTag(header);
  return who;
}

/** A budget per address for one kind of anonymous request. */
export const limitBy = (limit: Limit) => async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
  if (config.RATE_LIMIT_ENABLED) await orTooManyRequests(tryConsume(limit, addressKey(req.ip)));
  next();
};

/** Java's RateLimitFilter for callers who are not signed in: a budget per address. */
export const limitAnonymous = limitBy("unauthenticated");
/** Configuration, health and images read before sign-in. */
export const limitPublicRead = limitBy("publicRead");

/** Signed-in people and API keys only. The rest of the request runs as that person. */
export async function requireActor(req: Request, _res: Response, next: NextFunction): Promise<void> {
  // Finding out who is asking happens before there is a company to scope to.
  const who = await asSystem(() => resolve(req));
  if (!who) throw new HttpError(401, "errors.unauthorized");
  // A change the web app kept while offline names its author; the cookie may be the next person's by now.
  const author = req.get("x-acting-user");
  if (author && author !== String(who.id)) throw new HttpError(409, "errors.otherAccount");
  req.actor = who;
  runAs(who, () => next());
}

/** For public routes that sign people in or look across companies. Put it just before the handler. */
export const inSystem: RequestHandler = (_req, _res, next) => withScope(systemScope, () => next());

/** Java's `hasRole('ROLE_CLIENT')`: everyone except the platform super admin. */
export function requireClient(req: Request, _res: Response, next: NextFunction): void {
  if (req.actor!.role.type !== "ROLE_CLIENT") throw forbidden();
  next();
}

/** For making keys and sessions of one's own accounts: an API key must not outlive its expiry or revocation as one. */
export function requireSession(req: Request, _res: Response, next: NextFunction): void {
  if (!("sessionId" in req.credential!)) throw forbidden();
  next();
}

export function requireSuperAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (!req.actor!.isSuperAdmin) throw forbidden();
  next();
}
