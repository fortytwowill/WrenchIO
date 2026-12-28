import type { NextFunction, Request, Response } from "express";
import { forbidden } from "./errors.ts";

/** Cuts from the end: a pattern like /\/+$/ starts over at each slash of a long run of them. */
function normalise(origin: string): string {
  const value = origin.trim();
  let end = value.length;
  while (value[end - 1] === "/") end--;
  return value.slice(0, end);
}

/**
 * Refuses writes that another site's page sends with the visitor's cookie: CORS only decides who may read
 * the reply. A request without `Origin` (curl, another server) passes, as in Better Auth.
 */
export function createOriginGuard(allowedOrigins: readonly string[]) {
  const allowed = new Set(allowedOrigins.map(normalise));

  return (req: Request, _res: Response, next: NextFunction): void => {
    if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return next();
    const origin = req.get("origin");
    if (!origin) return next();
    // The API's own origin covers an installation that sets no trusted origins. `req.protocol` honours
    // X-Forwarded-Proto when `trust proxy` is on.
    const ownOrigin = normalise(`${req.protocol}://${req.get("host")}`);
    const value = normalise(origin);
    if (!allowed.has(value) && value !== ownOrigin) throw forbidden("errors.originNotAllowed");
    next();
  };
}
