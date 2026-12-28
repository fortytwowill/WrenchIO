import express, { type NextFunction, type Request, type Response } from "express";
import { badRequest } from "./errors.ts";

/**
 * Postgres cannot encode U+0000 in a text parameter, so without this guard a `%00` in an address or a
 * NUL in a JSON field would come back as a 500.
 */
function hasNul(body: unknown): boolean {
  // A list, not recursion: a body can nest deeper than the call stack.
  const left = [body];
  while (left.length) {
    const value = left.pop();
    if (typeof value === "string") {
      if (value.includes("\u0000")) return true;
    } else if (Array.isArray(value)) {
      for (const nested of value) left.push(nested);
    } else if (value && typeof value === "object") {
      for (const [key, nested] of Object.entries(value)) left.push(key, nested);
    }
  }
  return false;
}

export function rejectNulBytes(req: Request, _res: Response, next: NextFunction): void {
  // The raw URL keeps the percent-encoding, so both forms need checking.
  if (req.originalUrl.includes("%00") || (req.body && hasNul(req.body))) throw badRequest("errors.invalidCharacters");
  next();
}

/** The JSON body of a route open to everyone. Goes behind the route's limit, so a refused request is not read. */
export const publicJson = express.Router().use(express.json({ limit: "256kb" }), rejectNulBytes);
